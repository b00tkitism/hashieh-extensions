import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile

evidence = Path(__file__).resolve().parent
fork = Path('/dev/shm/ba-ai/affine')
archive = evidence / 'source-20261222T082847Z.tar.gz'
source_sha = '0a965c3301cc47f4d06e4dc52055c1b7521941811c8bd30393a10c019d292650'
renderer_sha = 'dd83ab96f3a89704063c38aba9c52cab9a4041b5a9d8044bd03d73e78f45724a'


def passed_log(name):
    text = (evidence / f'{name}.log').read_text()
    if not text.rstrip().endswith('exit 0'):
        raise RuntimeError(f'No terminal success: {name}')
    return text


def reports(name):
    return [json.loads(line) for line in passed_log(name).splitlines()
            if line.startswith('{"engine":')]


source = json.loads(subprocess.check_output([
    sys.executable, '-B', str(evidence / 'verify-source.py'), str(archive), source_sha,
], text=True))
previous_archive = evidence / 'source-20261222T080332Z.tar.gz'
if hashlib.sha256(previous_archive.read_bytes()).hexdigest() != '0073363348cdc971fbd60efe5b7dd11fa5a3987d9d3258a97b30aeb3dae6ddd1':
    raise RuntimeError('Original mobile-tested source archive changed')
with tarfile.open(previous_archive) as previous, tarfile.open(archive) as current:
    names = set(previous.getnames())
    if names != set(current.getnames()):
        raise RuntimeError('Unexpected source membership change since mobile tests')
    changed = [name for name in sorted(names)
               if previous.extractfile(name).read() != current.extractfile(name).read()]
    if changed != [
        'affine/packages/frontend/apps/android/App/app/src/androidTest/java/app/affine/pro/NativeTextCompositionTest.kt',
        'affine/packages/frontend/core/src/blocksuite/ai/components/ai-chat-messages/ai-chat-messages.ts',
    ]:
        raise RuntimeError(f'Unexpected changes since the owner/recovery checkpoint: {changed}')
if source['currentSourceFiles'] != {'affine': 138, 'extensions': 33}:
    raise RuntimeError('Unexpected source membership')

frontend = passed_log('recovery-layout-regressions-01')
if not re.search(r'Test Files\s+29 passed \(29\)', frontend):
    raise RuntimeError('Frontend test files do not match')
if not re.search(r'Tests\s+444 passed \(444\)', frontend):
    raise RuntimeError('Frontend test count does not match')
for name, count in [('host', 263), ('sdk', 162)]:
    text = passed_log(f'recovery-layout-{name}-01')
    for expected in [f'# tests {count}', f'# pass {count}', '# fail 0', '# cancelled 0', '# skipped 0']:
        if expected not in text.splitlines():
            raise RuntimeError(f'Missing {name} evidence: {expected}')
for name in ['recovery-layout-types-01', 'recovery-layout-style-01', 'draft-recovery-style-05',
             'draft-recovery-i18n-05', 'draft-recovery-i18n-types-01', 'build-mobile-20']:
    passed_log(name)

owner = reports('draft-recovery-browser-04')
mobile = reports('recovery-layout-mobile-browser-01')
for engine in ['chromium', 'webkit']:
    owner_result = next(row for row in owner if row['engine'] == engine and row.get('actualIndexedDB'))
    for field in ['sameOriginTwoViews', 'conflictingWriteRejected', 'ownerBoundaries',
                  'deletedDatabaseReopened', 'staleWriteAfterResetRejected',
                  'reviewedBackupRestoresBytes', 'newerSchemaFailsClosed']:
        if owner_result.get(field) is not True:
            raise RuntimeError(f'Missing {engine} database check: {field}')
    mobile_result = next(row for row in mobile if row['engine'] == engine and row.get('fullMobileClient'))
    if mobile_result['build'] != 'aiwork022' or mobile_result['realProvider'] is not False:
        raise RuntimeError(f'Unexpected {engine} mobile identity')
    if mobile_result['pageErrors'] != 0 or owner_result['pageErrors'] != 0:
        raise RuntimeError(f'Unexpected {engine} browser errors')
    for rows in [owner, mobile]:
        recovery = next(row for row in rows if row['engine'] == engine and row.get('reviewedRecoveryImport'))
        for field in ['filePickerCancellation', 'reviewEscapePreservesDraft',
                      'untrustedTextInert', 'exactTextAndImageExport',
                      'missingMetadataPreserved', 'rejectedInvalidImport', 'originalDraftRestored']:
            if recovery.get(field) is not True:
                raise RuntimeError(f'Missing {engine} recovery check: {field}')
        if rows is mobile and recovery['actualImagePreview'] is not True:
            raise RuntimeError(f'Missing {engine} decoded image check')
    for directory in ['draft-recovery-browser-04', 'recovery-layout-mobile-browser-01']:
        restored = json.loads((evidence / directory / f'{engine}-recovered.json').read_text())
        if restored['owner'] is not None or restored['draft']['input'] != '  recovered پرسش\r\nnext line  \r\n':
            raise RuntimeError(f'Changed owner or text in {directory}/{engine}')
        image, missing = restored['attachments']
        payload = base64.b64decode(image['data'], validate=True)
        if len(payload) != image['size'] or not payload.startswith(b'\x89PNG\r\n\x1a\n'):
            raise RuntimeError(f'Invalid image backup in {directory}/{engine}')
        if missing['data'] is not None or missing['missing'] is not True:
            raise RuntimeError(f'Lost missing-image metadata in {directory}/{engine}')
    removed = json.loads((evidence / 'recovery-layout-mobile-browser-01' / f'{engine}-removed-image.json').read_text())
    if len(removed['attachments']) != 1 or removed['attachments'][0]['missing'] is not True:
        raise RuntimeError(f'Image removal lost unavailable attachment metadata: {engine}')
    if not (evidence / 'recovery-layout-mobile-browser-01' / f'{engine}-crowded-history.png').is_file():
        raise RuntimeError(f'Missing crowded-history layout checkpoint: {engine}')

distribution = fork / 'packages/frontend/apps/mobile/dist'
files = sorted(path for path in distribution.rglob('*') if path.is_file())
digest = hashlib.sha256()
for path in files:
    digest.update(path.relative_to(distribution).as_posix().encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
if len(files) != 1379 or digest.hexdigest() != renderer_sha:
    raise RuntimeError('Renderer does not match the tested artifact')
if any(path.name == 'affine-plugin.json' or path.name.endswith('.d.ts') for path in files):
    raise RuntimeError('Bundled plugin or generated type leak')
if 'data-version="aiwork022"' not in (distribution / 'index.html').read_text():
    raise RuntimeError('Unexpected renderer version')

print(json.dumps({
    'source': source, 'frontendTests': 444, 'hostTests': 263, 'sdkTests': 162,
    'browsers': ['chromium', 'webkit'], 'mobileBuild': 'aiwork022',
    'mobileFiles': len(files), 'mobileTreeSha256': digest.hexdigest(),
    'fullReleaseAccepted': False, 'liveProviderVerified': False,
    'androidChecksIncluded': False,
}))
