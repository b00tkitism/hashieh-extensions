import hashlib
import json
from pathlib import Path
import shutil
import sys
import urllib.request
import xml.etree.ElementTree as ET
from zipfile import ZipFile

home = Path(sys.argv[1]).resolve()
assert home.parent.name.startswith('ba-ai-android-build.') and home.name == 'home'
downloads = home / 'downloads'
downloads.mkdir(exist_ok=True)
metadata = downloads / 'repository2-3.xml'
base = 'https://dl.google.com/android/repository/'
with urllib.request.urlopen(base + metadata.name, timeout=60) as response:
    metadata.write_bytes(response.read())
root = ET.fromstring(metadata.read_bytes())
package = next(item for item in root if item.tag.endswith('remotePackage') and item.get('path') == 'cmdline-tools;latest')
archive = next(item for item in package.find('archives') if item.findtext('host-os') == 'linux')
complete = archive.find('complete')
filename = complete.findtext('url')
assert filename and '/' not in filename and filename.endswith('.zip')
checksum = complete.find('checksum')
algorithm = checksum.get('type', 'sha1')
expected = checksum.text.strip()
target = downloads / filename
with urllib.request.urlopen(base + filename, timeout=120) as response, target.open('xb') as output:
    shutil.copyfileobj(response, output)
assert hashlib.new(algorithm, target.read_bytes()).hexdigest() == expected
assert target.stat().st_size == int(complete.findtext('size'))
sdk = home / 'sdk'
tools = sdk / 'cmdline-tools'
tools.mkdir(parents=True, exist_ok=True)
with ZipFile(target) as source:
    for member in source.infolist():
        assert member.filename.startswith('cmdline-tools/')
        assert (tools / member.filename).resolve().is_relative_to(tools)
        assert not ((member.external_attr >> 16) & 0o170000) == 0o120000
    source.extractall(tools)
(tools / 'cmdline-tools').rename(tools / 'latest')
for executable in (tools / 'latest/bin').iterdir():
    executable.chmod(0o755)
print(json.dumps({
    'metadataSha256': hashlib.sha256(metadata.read_bytes()).hexdigest(),
    'url': base + filename,
    'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
    'repositoryChecksum': {algorithm: expected},
    'bytes': target.stat().st_size,
}), flush=True)
