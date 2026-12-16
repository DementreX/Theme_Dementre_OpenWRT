"""Проверка загрузки, установки и удаления файла на локальном выпуске."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "root/usr/libexec/dementre-update"
NAME = "luci-theme-dementre_0.7.35-1_all.ipk"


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
    script = SCRIPT.read_text().replace("/tmp/", f"{temp}/").replace("/var/lock/", f"{temp}/")
    (temp / "update").write_text(script)
    stub("opkg", """
case "$1" in
    status)
        if [ -e installing ]; then
            [ -s luci-theme-dementre_0.7.35-1_all.ipk ] || exit 1
            case "${RESULT:-}" in
                unknown) exit 1 ;;
                previous) echo 'Version: 0.2.0-1' ;;
                *) echo 'Version: 0.7.35-1' ;;
            esac
            echo "Status: install user ${STATE:-installed}"
        else
            echo "Version: ${VERSION:-0.2.0-1}"
        fi ;;
    install)
        test "$#" -eq 2
        test "$2" -ef luci-theme-dementre_0.7.35-1_all.ipk
        touch installing
        case "${RESULT:-}" in
            error) exit 1 ;;
            replaced)
                echo other > other
                mv other luci-theme-dementre_0.7.35-1_all.ipk ;;
        esac ;;
    compare-versions) [ "$3" = '<<' ] && [ "$2" = 0.2.0-1 ] && [ "$4" = 0.7.35-1 ] ;;
    *) exit 1 ;;
esac
""")
    stub("jsonfilter", """
if [ "$1" = -i ] && [ "${2##*/}" = notes ]; then
    case "$3 $4" in
        "-e @.version") echo "${NOTES_VERSION:-0.7.35-1}" ;;
        "-t @.changes") echo "${NOTES_TYPE:-array}" ;;
        "-e @.changes") cat "$2" ;;
        *) exit 1 ;;
    esac
    exit 0
fi
[ "$4" = '@.tag_name' ] && cat "$2"\n""")
    stub("uclient-fetch", """
[ "$6" = -O ] && [ -z "${OFFLINE:-}" ] || exit 1
case "$8" in
    https://api.github.com/repos/DementreX/Theme_Dementre_OpenWRT/releases/latest)
        echo "${TAG:-v0.7.35}" > "$7" ;;
    https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.7.35/packages/v0.7.35/SHA256SUMS)
        cp sums "$7" ;;
    */changes-0.7.35-1.json)
        [ -z "${NO_NOTES:-}" ] || exit 1
        echo '["Описание"]' > "$7" ;;
    https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.7.35/packages/v0.7.35/luci-theme-dementre_0.7.35-1_all.ipk)
        cp package "$7" ;;
    *) exit 1 ;;
esac
""")
    data = (ROOT / "packages/v0.7.35" / NAME).read_bytes()
    notes = json.loads((ROOT / "packages/v0.7.35/changes-0.7.35-1.json").read_text())
    assert notes["version"] == "0.7.35-1" and isinstance(notes["changes"], list)
    assert notes["changes"] and all(isinstance(s, str) and s.strip() for s in notes["changes"])
    (temp / "package").write_bytes(data)
    digest = hashlib.sha256(data).hexdigest()
    (temp / "sums").write_text(f"{digest}  {NAME}\n")
    check("status", "installed", OFFLINE="1")
    check("install", "invalid")
    check("check", "network", OFFLINE="1")
    check("check", "metadata", TAG="../v0.7.35")
    check("check", "metadata", TAG="v0.7.35-rc1")
    assert check("check", "available")["changes"] == ["Описание"]
    assert check("check", "available", NO_NOTES="1")["changes"] == []
    assert check("check", "available", NOTES_VERSION="other")["changes"] == []
    assert check("check", "available", NOTES_TYPE="string")["changes"] == []
    check("download", "current", VERSION="0.7.35-1")
    check("download", "current", VERSION="0.10.0-1")
    assert not (temp / NAME).exists()
    assert check("download", "downloaded")["path"] == str(temp / NAME)
    (temp / "package").write_bytes(b"")
    check("download", "checksum")
    (temp / "sums").write_text(f"{digest}  luci-theme-dementre_0.7.35-../other-1_all.ipk\n")
    check("download", "metadata")
    assert (temp / NAME).read_bytes() == data
    (temp / "sums").write_text(f"{digest}  {NAME}\n")
    cached = temp / NAME
    unrelated = temp / "other.ipk"
    unrelated.write_bytes(b"other")
    with (temp / "dementre-update.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        check("update", "busy")
    check("update", "current", VERSION="0.7.35-1")
    assert cached.read_bytes() == data
    cached.write_bytes(b"damaged")
    check("update", "checksum")
    assert not (temp / "installing").exists()
    cached.write_bytes(data)
    for result, state, expected in [
        ("error", "installed", "install_error"),
        ("previous", "installed", "unconfirmed"),
        ("unknown", "installed", "unconfirmed"),
        ("ok", "unpacked", "unconfirmed"),
        ("ok", "half-installed", "unconfirmed"),
        ("replaced", "installed", "cleanup_error"),
    ]:
        response = check("update", expected, RESULT=result, STATE=state)
        assert response["path"] == str(cached)
        assert cached.read_bytes() == (b"other\n" if result == "replaced" else data)
        (temp / "installing").unlink()
    cached.write_bytes(data)
    # Повторно используем скачанный файл при пустом сетевом ответе.
    for direct in (False, True):
        if direct:
            (temp / "package").write_bytes(data)
        response = check("update", "updated")
        assert response["installed"] == "0.7.35-1" and not response["path"]
        assert not cached.exists()
        assert unrelated.read_bytes() == b"other"
        (temp / "installing").unlink()
    print("Проверки загрузки, установки и удаления пакета пройдены")
