import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const [previous, next] = process.argv.slice(2, 4).map(value => resolve(value));
assert(previous && next && previous !== next);
assert(existsSync(join(next, '.git')));
const source = join(previous, 'node_modules');
const target = join(next, 'node_modules');
mkdirSync(target, { recursive: true });
assert(!lstatSync(target).isSymbolicLink());
const packages = execFileSync('git', ['ls-files', '**/package.json'], { cwd: next, encoding: 'utf8' }).trim().split('\n');
const workspaces = new Map(packages.map(file => [JSON.parse(readFileSync(join(next, file), 'utf8')).name, join(next, dirname(file))]));

function link(from, to) {
  const workspace = workspaces.get(relative(source, from));
  if (workspace) {
    if (existsSync(to) && realpathSync(to) === workspace) return;
    if (existsSync(to)) {
      assert(lstatSync(to).isSymbolicLink(), 'Refusing to replace non-link dependency: ' + to);
      unlinkSync(to);
    }
    symlinkSync(workspace, to);
    return;
  }
  if (existsSync(to)) return;
  const resolved = realpathSync(from);
  const within = relative(previous, resolved);
  const replacement = join(next, within);
  const local = !within.startsWith('..') && !within.startsWith('node_modules/');
  symlinkSync(local && existsSync(replacement) ? replacement : resolved, to);
}

for (const name of readdirSync(source)) {
  if (name.startsWith('@') && statSync(join(source, name)).isDirectory()) {
    if (existsSync(join(target, name)) && lstatSync(join(target, name)).isSymbolicLink()) {
      unlinkSync(join(target, name));
    }
    mkdirSync(join(target, name), { recursive: true });
    for (const child of readdirSync(join(source, name))) {
      link(join(source, name, child), join(target, name, child));
    }
  } else {
    link(join(source, name), join(target, name));
  }
}
console.log('Dependencies linked with local workspace package identities:', next);

let declarations = 0;
function copyDeclarations(from, to) {
  if (!existsSync(from)) return;
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      copyDeclarations(join(from, entry.name), target);
    } else if (entry.name.endsWith('.d.ts') || entry.name.endsWith('.json')) {
      mkdirSync(dirname(target), { recursive: true });
      assert(!existsSync(target), 'Refusing to overwrite generated output: ' + target);
      copyFileSync(join(from, entry.name), target);
      declarations++;
    }
  }
}
for (const file of process.argv.includes('--dependencies-only') ? [] : packages) {
  const folder = join(dirname(file), 'dist');
  copyDeclarations(join(previous, folder), join(next, folder));
}
console.log('Copied existing declarations/data for unchanged dependency packages:', declarations);
