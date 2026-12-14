"""Проверка SSH-установщика без сети, прав root и изменений на роутере."""
import fcntl
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile

from build import VERSION

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = (ROOT / "install.sh").read_text()
APK = "-r" in VERSION
BRANCH = "openwrt-25" if APK else "openwrt-24"
RELEASE = "25.12.6" if APK else "24.10.8"
TAG = "v" + VERSION.split("-")[0]
FOLDER = "packages/apk" if APK else f"packages/{TAG}"
NAME = f"luci-theme-dementre-{VERSION}.apk" if APK else f"luci-theme-dementre_{VERSION}_all.ipk"
PACKAGE = ROOT / FOLDER / NAME
URL = f"https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/{BRANCH if APK else TAG}/{FOLDER}/{NAME}"
assert f"version={VERSION}\n" in SCRIPT
assert f"digest={hashlib.sha256(PACKAGE.read_bytes()).hexdigest()}\n" in SCRIPT
assert f"/{BRANCH}/install.sh" in (ROOT / "README.md").read_text()

with tempfile.TemporaryDirectory() as directory:
    tmp = Path(directory)
    source = SCRIPT.replace("/etc/openwrt_release", f"{tmp}/release").replace(
        "/var/lock/", f"{tmp}/").replace("/tmp/dementre-install.", f"{tmp}/work.")
    (tmp / "install.sh").write_text(source)

    def stub(name, text):
        f = tmp / name
        f.write_text("#!/bin/sh\nset -e\n" + text)
        f.chmod(0o755)

    stub("id", 'echo "${USER_ID:-0}"')
    stub("uclient-fetch", """
        test "$5" = "$URL"
        echo fetch >> log
        case "$SCENARIO" in
            offline) exit 1 ;;
            corrupt) echo bad > "$4" ;;
            *) cp "$PACKAGE" "$4" ;;
        esac
    """)
    stub("apk" if APK else "opkg", """
        case "$1" in
            query|status)
                if [ "$1" = status ] && [ "$2" != luci-theme-dementre ]; then
                    if [ "$SCENARIO" != missing ] || [ "$2" != luci-mod-status ]; then
                        echo 'Status: install ok installed'
                    fi
                elif [ -f version ]; then
                    echo "Version: $(cat version)"
                    echo 'Status: installed'
                fi ;;
            info) [ "$SCENARIO" != missing ] || [ "$3" != luci-mod-status ] ;;
            version) echo '>' ;;
            compare-versions) exit 1 ;;
            update) echo update >> log ;;
            add|install)
                if [ "$2" = luci-mod-status ]; then echo dependency >> log; exit 0; fi
                if [ "$1" = add ]; then
                    test "$2 $3 $4 $5" = '--no-network --repositories-file /dev/null --allow-untrusted'
                    shift 4
                fi
                cmp "$2" "$PACKAGE"
                echo install >> log
                [ "$SCENARIO" != failed ] || exit 1
                if [ "$SCENARIO" != unconfirmed ]; then echo "$VERSION" >version; fi ;;
            *) exit 1 ;;
        esac
    """)

    def run(scenario, events="", success=False, release=RELEASE):
        (tmp / "release").write_text(f"DISTRIB_ID=OpenWrt\nDISTRIB_RELEASE={release}\n")
        (tmp / "log").write_text("")
        env = dict(os.environ, PATH=f"{tmp}:{os.environ['PATH']}", PACKAGE=str(PACKAGE),
                   VERSION=VERSION, SCENARIO=scenario, URL=URL, USER_ID="1" if scenario == "user" else "0")
        result = subprocess.run(["sh", "install.sh"], cwd=tmp, env=env, capture_output=True, timeout=8)
        assert (result.returncode == 0) == success, (scenario, result.stderr)
        assert (tmp / "log").read_text().split() == events.split(), scenario
        assert not list(tmp.glob("work.*")), scenario

    run("user")
    run("other", release="24.10.8" if APK else "25.12.6")
    with (tmp / "dementre-update.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        run("busy")
    run("offline", "fetch")
    run("corrupt", "fetch")
    run("failed", "fetch install")
    run("unconfirmed", "fetch install")
    run("missing", "fetch update dependency install", True)
    run("current", success=True)
    (tmp / "version").write_text("9.0.0-r1" if APK else "9.0.0-1")
    run("newer")
    print(f"Проверки SSH-установщика для OpenWrt {RELEASE} пройдены")
