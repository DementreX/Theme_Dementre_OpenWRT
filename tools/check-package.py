"""Сверка опубликованного APK с исходниками, разрешениями и сценариями OpenWrt."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

from build import DEPENDS, OUTPUT, PACKAGE, ROOT, VERSION, stage

folder = ROOT / "packages/apk"
package = folder / OUTPUT.name
digest = hashlib.sha256(package.read_bytes()).hexdigest()
assert (folder / "SHA256SUMS").read_text() == f"{digest}  {package.name}\n"
tool = Path(os.environ["STAGING_DIR_HOST"]) / "bin/apk" if "STAGING_DIR_HOST" in os.environ else "apk"
subprocess.run([tool, "verify", "--allow-untrusted", package], check=True)
data = json.loads(subprocess.check_output([tool, "adbdump", "--allow-untrusted", "--format", "json", package]))
info = data["info"]
assert (info["name"], info["version"], info["arch"]) == (PACKAGE, VERSION, "noarch")
assert set(info["depends"]) == set(DEPENDS.split())
for event, script in [("post-install", "postinst"), ("post-upgrade", "postinst"),
                      ("pre-deinstall", "prerm"), ("post-deinstall", "postrm")]:
    assert data["scripts"][event] == (ROOT / "tools" / script).read_text(), event

with tempfile.TemporaryDirectory() as work:
    directory = Path(work)
    stage(directory)
    expected = {p.relative_to(directory).as_posix() for p in directory.rglob("*") if p.is_file()}
    for entry in data["paths"]:
        assert entry["acl"] == {"mode": 0o755, "user": "root", "group": "root"}
        for item in entry.get("files", []):
            path = entry["name"] + "/" + item["name"]
            expected.remove(path)
            mode = 0o755 if path.startswith(("etc/uci-defaults/", "etc/init.d/", "usr/libexec/")) else 0o644
            assert item["acl"] == {"mode": mode, "user": "root", "group": "root"}, path
            assert item["hash"] == hashlib.sha256((directory / path).read_bytes()).hexdigest(), path
    assert not expected, expected
print("Содержимое APK, права и установочные сценарии проверены")
