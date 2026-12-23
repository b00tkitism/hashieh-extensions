import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  watch,
} from "node:fs";
import { basename, dirname, join, sep } from "node:path";

export const isInside = (path, folder) => path.startsWith(folder + sep);

// On Linux, Node's recursive watcher loses a folder that is deleted and made
// again. The other systems have one of their own.
const hasRecursive = ["darwin", "win32"].includes(process.platform);

/** Whether a name was moved or deleted while it was looked at. */
const isGone = ({ code }) => code === "ENOENT" || code === "ENOTDIR";

function isFolder(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Differs when a name stands for another folder or link. A new one can get the
 * inode number of one that was deleted, but not its time. Undefined if the
 * name is free or the file system does not know the time.
 */
function identify(path) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  return info?.birthtimeMs ? `${info.ino} ${info.birthtimeMs}` : undefined;
}

/** Also the files that an import of this path means if it is a folder. */
function candidates(path, seen = new Set()) {
  if (seen.has(path) || !isFolder(path)) {
    return [path];
  }
  seen.add(path);
  const manifest = join(path, "package.json");
  let main = [];
  try {
    const { browser, module, main: file } = JSON.parse(readFileSync(manifest));
    main = [browser, module, file].filter((name) => typeof name === "string");
  } catch {
    // It is missing or incomplete, and a change to it counts.
  }
  return [
    path,
    manifest,
    join(path, "index"),
    ...main.flatMap((name) => candidates(join(path, name), seen)),
  ];
}

/**
 * Call `change` when something changes in the folders `trees`, except paths
 * that `ignore` accepts, or in a file named with the returned function.
 *
 * A watcher belongs to a folder on the disk and not to its path. So this also
 * watches the names of all folders above, and starts again below a name that
 * is created, deleted or moved.
 */
export function watchSources(trees, { ignore, change, signal }) {
  const watched = new Map();
  const inTree = (path) =>
    trees.some((tree) => path === tree || isInside(path, tree));

  function report(folder, error) {
    console.error(`Cannot watch ${folder}: ${error.message}`);
  }

  function listen(folder, recursive = false) {
    let entry = watched.get(folder);
    if (entry?.recursive === false && recursive) {
      entry.watcher.close();
      entry.watcher = undefined;
    }
    if (!entry?.watcher) {
      // Names of files, also without their extension, and what the names of
      // folders stand for.
      entry = { files: new Set(), folders: new Map(), ...entry, recursive };
      const { files, folders } = entry;
      entry.watcher = watch(folder, { recursive, signal }, (type, name) =>
        notice(folder, files, folders, type, name),
      ).on("error", (error) => report(folder, error));
      watched.set(folder, entry);
    }
    return entry;
  }

  function notice(folder, files, folders, type, name) {
    if (!name) {
      change();
      return;
    }
    const path = join(folder, name);
    const renamed = type === "rename";
    const above = renamed && folders.has(name) && isReplaced(folders, path);
    if (!(above || inTree(path) || matches(files, name)) || ignore(path)) {
      return;
    }
    if (renamed) {
      for (const [other, { watcher }] of watched) {
        if (other === path || isInside(other, path)) {
          watcher.close();
          watched.delete(other);
        }
      }
      if (above) {
        watchTrees();
      } else if (inTree(path)) {
        watchTree(path);
      }
    }
    // The next build names the files outside the trees again.
    change();
  }

  // An event for new permissions of a folder looks the same.
  function isReplaced(folders, path) {
    const name = basename(path);
    const before = folders.get(name);
    folders.set(name, identify(path));
    return !before || folders.get(name) !== before;
  }

  function matches(files, name) {
    return [...files].some(
      (file) => name === file || name.startsWith(file + "."),
    );
  }

  /** Watch a folder and those in it, if it is one and still exists. */
  function watchTree(path) {
    try {
      // Links lead to files that the build names.
      if (!lstatSync(path).isDirectory()) {
        return;
      }
      listen(path, hasRecursive);
      if (hasRecursive) {
        return;
      }
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory() && !ignore(child)) {
          watchTree(child);
        }
      }
    } catch (error) {
      if (!isGone(error)) {
        report(path, error);
      }
    }
  }

  function watchAbove(path, seen) {
    for (let folder = dirname(path); !seen.has(folder); ) {
      seen.add(folder);
      const parent = dirname(folder);
      if (parent === folder) {
        return;
      }
      try {
        const real = realpathSync(parent);
        const { folders } = listen(real);
        const name = basename(folder);
        // Its event can still be on the way, so keep what is known.
        if (!folders.has(name)) {
          folders.set(name, identify(join(real, name)));
        }
      } catch {
        // Not every folder above may be read.
      }
      folder = parent;
    }
  }

  function watchTrees() {
    const seen = new Set();
    for (const tree of trees) {
      watchAbove(join(tree, "file"), seen);
      watchTree(tree);
    }
  }

  /** Watch one file, and return its folder if that is new. */
  function watchFile(file, seen) {
    // The first part that exists or could be created next.
    let path = file;
    while (!isFolder(dirname(path))) {
      path = dirname(path);
    }
    // A watcher does not look behind links.
    const folder = realpathSync(dirname(path));
    watchAbove(path, seen);
    watchAbove(join(folder, "file"), seen);
    if (inTree(folder)) {
      return undefined;
    }
    // TypeScript lets "./a.js" stand for a.ts.
    const name = existsSync(path)
      ? basename(path)
      : basename(path).replace(/\.[cm]?jsx?$/, "");
    const { files } = listen(folder);
    if (files.has(name)) {
      return undefined;
    }
    files.add(name);
    return folder;
  }

  /** Whether a file changed before its watcher started. */
  function isMissed(folder, started) {
    try {
      const { files } = watched.get(folder);
      return readdirSync(folder).some((name) => {
        const path = matches(files, name) && join(folder, name);
        const info = path && statSync(path, { throwIfNoEntry: false });
        return info?.ctimeMs >= started && !ignore(path);
      });
    } catch {
      return true;
    }
  }

  watchTrees();

  /**
   * Also watch these files, which a build that began at `started` has read or
   * looked for. They can be missing, have any extension or be folders.
   */
  return function follow(paths, started) {
    if (signal.aborted) {
      return;
    }
    const seen = new Set();
    const added = new Set();
    const files = new Set(
      [...paths]
        .filter((path) => !path.includes(`${sep}node_modules${sep}`))
        .flatMap((path) => candidates(path)),
    );
    for (const file of files) {
      try {
        const folder = watchFile(file, seen);
        if (folder) {
          added.add(folder);
        }
      } catch (error) {
        if (isGone(error)) {
          // The next build looks for it again.
          change();
        } else {
          report(file, error);
        }
      }
    }
    if ([...added].some((folder) => isMissed(folder, started))) {
      change();
    }
  };
}
