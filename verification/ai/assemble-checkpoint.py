import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


root = Path('/dev/shm/ba-ai')
evidence = Path(__file__).resolve().parent
base = '168c75c38729bb73abfbfbdeee5a1148ff34b978'
previous = 'c876798d237996cc684e1793fcab291252f21fdc'
branch = 'ext-sdk-ai-candidate'
sdk = sys.argv[1]
environment = dict(os.environ, GIT_TERMINAL_PROMPT='0')
for role in ('AUTHOR', 'COMMITTER'):
    environment[f'GIT_{role}_NAME'] = 'b00tkitism'
    environment[f'GIT_{role}_EMAIL'] = 'alom4hdi@gmail.com'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def git(*arguments, repository='affine', message=None):
    return subprocess.check_output(
        ['git', *arguments], cwd=root / repository, env=environment,
        input=message, text=True,
    ).strip()


def paths(*arguments):
    return set(filter(None, git(*arguments, '-z').split('\0')))


require(git('rev-parse', 'HEAD') == previous, 'Unexpected fork base')
require(git('branch', '--show-current') == branch, 'Unexpected fork branch')
require(git('rev-parse', 'HEAD~3') == base, 'Unexpected upstream base')
require(not git('diff', '--cached', '--name-only'), 'Index already contains changes')
require(not git('ls-remote', '--heads', 'hashieh', f'refs/heads/{branch}'),
        'Fork branch already exists remotely; never rewrite a published branch')
require(git('rev-parse', 'HEAD', repository='extensions') == sdk,
        'SDK revision mismatch')
require(not git('status', '--porcelain', repository='extensions'), 'SDK is dirty')
require(git('ls-remote', '--heads', 'origin', 'refs/heads/sdk-ai-candidate',
            repository='extensions') == f'{sdk}\trefs/heads/sdk-ai-candidate',
        'SDK must be pushed first')
workflow = root / 'affine/.github/workflows/extensions.yml'
require(sdk in workflow.read_text(), 'Workflow does not pin the pushed SDK')

changed = paths('ls-files', '--modified', '--others', '--exclude-standard')
require(changed, 'No fork changes to assemble')
require((root / 'affine/HANDOFF.md').is_file(), 'Prepared handoff is missing')
changed.add('HANDOFF.md')
require(not any('/dist-ai/' in path for path in changed), 'Generated server output included')
git('diff', '--check')
git('add', '--force', '--', 'HANDOFF.md')
git('add', '--', *sorted(changed))
require(paths('diff', '--cached', '--name-only') == changed, 'Staged path set changed')
final_tree = git('write-tree')
host_prefix = 'packages/frontend/plugin-host/'
seam_test = host_prefix + 'test/seams.test.mjs'
distribution_test = host_prefix + 'test/shift.test.mjs'
host_files = set(git('ls-tree', '-r', '--name-only', final_tree, host_prefix).splitlines())
registration = {'tools/utils/src/workspace.gen.ts', 'yarn.lock'}
host_paths = host_files - {seam_test, distribution_test} | registration
distribution_paths = paths('diff', '--name-only', previous + '^', previous)
distribution_paths.add('packages/backend/server/.gitignore')
distribution_paths.add('HANDOFF.md')
core_changes = changed - host_files - distribution_paths - registration

stages = [
    ('host', previous + '~2', host_paths,
     'feat(core): add the BetterAFFiNE SDK 1.0 extension host\n\n'
     'Include permission-scoped AI generation, bounded tools and reviewed proposals.\n'
     'Candidate checkpoint; live-provider and release qualification remain open.\n'),
    ('seams', previous + '~1', host_paths | {seam_test} | core_changes,
     'feat(core): connect the extension host and scoped AI runtime\n\n'
     'Integrate delegated AI tools, mobile chat, native input and reviewed draft recovery.\n'
     'Guard asynchronous context against stale account, document and runtime ownership.\n'),
    ('distribution', final_tree, set(),
     'build(tools): prepare BetterAFFiNE with external plugin installation\n\n'
     f'Pin external SDK {sdk}.\n'
     'Preserve the three-stage upgrade boundary; exclude generated server output.\n'
     'This development checkpoint is not a production release acceptance.\n'),
]
parent = base
result = []
with tempfile.TemporaryDirectory(prefix='ba-ai-checkpoint-', dir='/tmp/opencode') as directory:
    environment['GIT_INDEX_FILE'] = str(Path(directory) / 'index')
    for name, source, overlay, message in stages:
        git('read-tree', source)
        if overlay:
            git('reset', '-q', final_tree, '--', *sorted(overlay))
        tree = git('write-tree')
        git('diff', '--check', parent, tree)
        changes = paths('diff', '--name-only', parent, tree)
        affected_host = {path for path in changes if path.startswith(host_prefix)}
        if name == 'host':
            require(host_prefix + 'package.json' in changes and
                    changes - affected_host <= registration, 'Invalid host boundary')
        else:
            expected = seam_test if name == 'seams' else distribution_test
            require(affected_host == {expected}, f'Invalid {name} boundary')
        parent = git('commit-tree', tree, '-p', parent, message=message)
        result.append({'stage': name, 'commit': parent, 'tree': tree, 'paths': sorted(changes)})
    del environment['GIT_INDEX_FILE']

require(git('rev-parse', parent + '^{tree}') == final_tree, 'Final tree changed')
require(git('rev-parse', parent + '~3') == base, 'Series is not three linear commits')
require(not git('diff', '--name-only'), 'Working files changed during assembly')
git('update-ref', f'refs/heads/{branch}', parent, previous)
require(not git('status', '--porcelain'), 'Assembled worktree is dirty')
report = evidence / 'push-checkpoint-series-02.json'
with report.open('x') as output:
    json.dump({'base': base, 'previous': previous, 'sdk': sdk,
               'branch': branch, 'tree': final_tree, 'stages': result,
               'releaseAccepted': False}, output, indent=2)
    output.write('\n')
print(git('log', '-3', '--format=%H %an <%ae> %cn <%ce> %s'))
print('Tree', final_tree, 'SDK', sdk)
