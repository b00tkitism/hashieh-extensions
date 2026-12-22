import hashlib
import json
import pathlib
import sys
import xml.etree.ElementTree as ET
import zipfile

app = pathlib.Path(sys.argv[1])
build = sys.argv[2]
apk = app / "build/outputs/apk/stable/debug/app-stable-debug.apk"
with zipfile.ZipFile(apk) as archive:
    assets = {
        entry.filename: entry
        for entry in archive.infolist()
        if entry.filename.startswith("assets/public/") and not entry.is_dir()
    }
    source_assets = {
        str(path.relative_to(app / "src/main"))
        for path in (app / "src/main/assets/public").rglob("*")
        if path.is_file()
    }
    omitted_build_files = source_assets & {"assets/public/.gitignore"}
    assert set(assets) == source_assets - omitted_build_files
    for name in assets:
        assert archive.read(name) == (app / "src/main" / name).read_bytes(), name
    for name in ["capacitor.config.json", "capacitor.plugins.json"]:
        assert archive.read("assets/" + name) == (app / "src/main/assets" / name).read_bytes(), name
    assert not any(
        name.endswith("manifest.json") and "/plugins/" in name for name in assets
    )
    assert build.encode() in archive.read("assets/public/index.html")
    tests = [
        ET.parse(path).getroot().attrib
        for path in (app / "build/test-results/testStableDebugUnitTest").glob("TEST-*.xml")
    ]
    assert sum(int(test["tests"]) for test in tests) == 8
    assert all(
        int(test[key]) == 0
        for test in tests
        for key in ["failures", "errors", "skipped"]
    )
    print(json.dumps({
        "matchingRendererAssets": len(assets),
        "exactAssetMembership": True,
        "omittedBuildFiles": sorted(omitted_build_files),
        "unitTests": 8,
        "renderer": build,
        "zeroBundledPluginManifests": True,
        "apkSha256": hashlib.sha256(apk.read_bytes()).hexdigest(),
        "nativeSha256": {
            name: hashlib.sha256(archive.read(name)).hexdigest()
            for name in archive.namelist()
            if name.endswith(".dex") or (name.startswith("lib/") and name.endswith(".so"))
        },
    }))
