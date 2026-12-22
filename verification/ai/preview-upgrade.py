"""Preview the three fork stages using isolated indexes, without creating commits."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("stage", type=Path)
parser.add_argument("target")
parser.add_argument("label")
parser.add_argument("--from-preview", type=Path)
args = parser.parse_args()
stage = args.stage.resolve()
fork = Path("/dev/shm/ba-ai/affine")
assert re.fullmatch(r"ba-ai-upgrade\.[A-Za-z0-9]{8}", stage.name)
assert stage.parent == Path("/dev/shm")
assert re.fullmatch(r"[a-f0-9]{40}", args.target)
assert re.fullmatch(r"[a-z0-9-]+", args.label)
ownership = dict(line.split("=", 1) for line in (stage / "ownership.txt").read_text().splitlines())
assert ownership["project"] == "betteraffine-ai-upgrade"
repository = stage / "repository.git"
output = stage / args.label
output.mkdir(mode=0o700)
environment = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
environment["GIT_INDEX_FILE"] = str(output / "index")


def source(*arguments):
    return subprocess.check_output(["git", *arguments], cwd=fork)


def isolated(*arguments, input_data=None):
    return subprocess.check_output(
        ["git", f"--git-dir={repository}", f"--work-tree={fork}", *arguments],
        env=environment,
        input=input_data,
    )


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


published = source("rev-parse", "HEAD").decode().strip()
assert published == ownership["candidate"]
base = source("rev-parse", "HEAD~3").decode().strip()
commits = source("rev-list", "--reverse", "--first-parent", f"{base}..{published}").decode().splitlines()
assert len(commits) == 3
active_index = Path(source("rev-parse", "--path-format=absolute", "--git-path", "index").decode().strip())
index_digest = digest(active_index)
dirty = sorted(set(source("ls-files", "--modified", "--others", "--exclude-standard", "-z").decode().split("\0")) - {""})
assert dirty
shared_file_picker_seams = {
    "blocksuite/affine/shared/src/utils/file/filesys.ts",
    "blocksuite/affine/shared/src/__tests__/utils/file.native-image-picker.unit.spec.ts",
}
draft_recovery_localization_seams = {
    "packages/frontend/i18n/src/resources/en.json",
    "packages/frontend/i18n/src/i18n.gen.ts",
}
assert all(name.startswith(("packages/frontend/core/", "packages/backend/")) or name in shared_file_picker_seams | draft_recovery_localization_seams for name in dirty), "Review new stage ownership before previewing other dirty paths"
source_digests = {name: digest(fork / name) for name in dirty}
assert isolated("rev-parse", f"{args.target}^{{commit}}").decode().strip() == args.target
isolated("read-tree", published)
isolated("add", "--", *dirty)
candidate_tree = isolated("write-tree").decode().strip()
overlay = isolated("diff", "--binary", "--full-index", "--cached", published)
isolated("read-tree", args.target)
report = {
    "candidate": published,
    "candidateTree": candidate_tree,
    "base": base,
    "target": args.target,
    "sourceDigests": source_digests,
    "stages": [],
    "noCommitsCreated": True,
    "buildAndRuntimeQualified": False,
}
forward = None
if args.from_preview:
    reference = args.from_preview.resolve()
    assert reference.parent.parent == stage
    forward = json.loads(reference.read_text())
    assert forward["previewPassed"]
    assert forward["candidate"] == published
    assert forward["candidateTree"] == candidate_tree
    assert forward["sourceDigests"] == source_digests
    assert [entry["name"] for entry in forward["stages"]] == ["host", "seams", "distribution"]
    commits = [entry["tree"] for entry in forward["stages"]]
    report["fromPreview"] = str(reference)
previous = forward["target"] if forward else base
failure = False
for name, commit in zip(("host", "seams", "distribution"), commits, strict=True):
    if not forward:
        parents = source("show", "-s", "--format=%P", commit).decode().strip()
        assert parents == previous
    read_patch = isolated if forward else source
    patches = [(name, read_patch("diff", "--binary", "--full-index", previous, commit))]
    if name == "seams" and not forward:
        patches.append(("local-core", overlay))
    result = {"name": name, "sourceTree" if forward else "sourceCommit": commit, "patches": []}
    for patch_name, patch in patches:
        patch_path = output / f"{patch_name}.patch"
        patch_path.write_bytes(patch)
        applied = subprocess.run(
            ["git", f"--git-dir={repository}", f"--work-tree={fork}", "apply", "--cached", "--3way", "--whitespace=nowarn", str(patch_path)],
            env=environment,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        (output / f"{patch_name}.log").write_bytes(applied.stdout)
        result["patches"].append({"name": patch_name, "exit": applied.returncode})
        if applied.returncode:
            failure = True
            result["unmergedIndex"] = isolated("ls-files", "--unmerged").decode().splitlines()
            break
    if not failure:
        result["tree"] = isolated("write-tree").decode().strip()
    report["stages"].append(result)
    if failure:
        break
    previous = commit
assert digest(active_index) == index_digest, "The active checkout index changed during preview"
assert source_digests == {name: digest(fork / name) for name in dirty}, "Source changed during preview"
if not failure and args.target == base:
    assert report["stages"][-1]["tree"] == candidate_tree, "Original-base replay changed the candidate tree"
report["previewPassed"] = not failure
report["activeIndexUnchanged"] = True
(output / "report.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps({key: value for key, value in report.items() if key != "sourceDigests"}, indent=2))
raise SystemExit(1 if failure else 0)
