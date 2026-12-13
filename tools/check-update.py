"""Проверка загрузчика с локальным выпуском вместо сетевых запросов."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "root/usr/libexec/dementre-update"
NAME = "luci-theme-dementre_0.2.0-1_all.ipk"


def stub(name, text):
    path = temp / name
    path.write_text("#!/bin/sh\nset -eu\n" + text)
    path.chmod(0o755)


def check(action, expected, **settings):
    env = dict(os.environ, PATH=f"{temp}:{os.environ['PATH']}", **settings)
    result = subprocess.check_output(["sh", "update", action], env=env, cwd=temp)
    response = json.loads(result)
    assert response["status"] == expected, response
    assert not list(temp.glob("dementre.*")), "Остались временные файлы"
    return response


with tempfile.TemporaryDirectory() as directory:
    temp = Path(directory)
    # Изолируем все пути /tmp, включая итоговый файл.
    (temp / "update").write_text(SCRIPT.read_text().replace("/tmp/", f"{temp}/"))
    stub("opkg", """
case "$1" in
    status) echo "Version: ${VERSION:-0.1.0-1}" ;;
    compare-versions) [ "$3" = '<<' ] && [ "$2" = 0.1.0-1 ] && [ "$4" = 0.2.0-1 ] ;;
    *) exit 1 ;;
esac
""")
    stub("jsonfilter", """[ "$4" = '@.tag_name' ] && cat "$2"\n""")
    stub("uclient-fetch", """
[ "$6" = -O ] && [ -z "${OFFLINE:-}" ] || exit 1
case "$8" in
    https://api.github.com/repos/DementreX/Theme_Dementre_OpenWRT/releases/latest)
        echo "${TAG:-v0.2.0}" > "$7" ;;
    https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.2.0/packages/v0.2.0/SHA256SUMS)
        cp sums "$7" ;;
    https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.2.0/packages/v0.2.0/luci-theme-dementre_0.2.0-1_all.ipk)
        cp package "$7" ;;
    *) exit 1 ;;
esac
""")
    data = (ROOT / "packages/v0.2.0" / NAME).read_bytes()
    (temp / "package").write_bytes(data)
    digest = hashlib.sha256(data).hexdigest()
    (temp / "sums").write_text(f"{digest}  {NAME}\n")
    check("status", "installed", OFFLINE="1")
    check("install", "invalid")
    check("check", "network", OFFLINE="1")
    check("check", "metadata", TAG="../v0.2.0")
    check("check", "metadata", TAG="v0.2.0-rc1")
    check("check", "available")
    check("download", "current", VERSION="0.2.0-1")
    check("download", "current", VERSION="0.10.0-1")
    assert not (temp / NAME).exists()
    assert check("download", "downloaded")["path"] == str(temp / NAME)
    (temp / "package").write_bytes(b"")
    check("download", "checksum")
    (temp / "sums").write_text(f"{digest}  luci-theme-dementre_0.2.0-../other-1_all.ipk\n")
    check("download", "metadata")
    assert (temp / NAME).read_bytes() == data
    print("Проверки загрузчика пройдены")
