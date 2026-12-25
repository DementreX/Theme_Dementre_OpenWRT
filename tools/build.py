"""Сборка пакета opkg для всех архитектур OpenWrt 24.10."""
import gzip
import io
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "luci-theme-dementre"
VERSION = "0.7.54-1"


def archive(files):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        # Чтобы opkg создал новые каталоги, записи о них должны предшествовать файлам.
        parents = {d for name in files for d in Path(name).parents if d != Path(".")}
        for folder in sorted(parents):
            entry = tarfile.TarInfo("./" + folder.as_posix())
            entry.type = tarfile.DIRTYPE
            entry.mode = 0o755
            entry.uname = entry.gname = "root"
            tar.addfile(entry)
        for path, (content, mode) in sorted(files.items()):
            entry = tarfile.TarInfo("./" + path)
            entry.size = len(content)
            entry.mode = mode
            entry.uname = entry.gname = "root"
            tar.addfile(entry, io.BytesIO(content))
    return gzip.compress(stream.getvalue(), mtime=0)


def build():
    files = {}
    for folder, prefix in [("htdocs", "www/"), ("ucode", "usr/share/ucode/luci/"), ("root", "")]:
        base = ROOT / folder
        for path in base.rglob("*"):
            if path.is_file() and not path.is_symlink() and not path.name.startswith("."):
                target = prefix + path.relative_to(base).as_posix()
                executable = target.startswith(("usr/libexec/", "etc/uci-defaults/", "etc/init.d/"))
                files[target] = path.read_bytes(), 0o755 if executable else 0o644

    control = f"""Package: {PACKAGE}
Version: {VERSION}
Architecture: all
Depends: luci-base, luci-theme-bootstrap, luci-mod-status, ca-bundle, uclient-fetch, jsonfilter, opkg
Section: luci
Priority: optional
Installed-Size: {sum(len(content) for content, mode in files.values())}
Source: https://github.com/DementreX/Theme_Dementre_OpenWRT
License: Apache-2.0
Description: Тёмная тема Dementre для LuCI с мониторингом сети и установкой обновлений с GitHub для OpenWrt 24.10
"""
    postinst = b'''#!/bin/sh
[ -z "$IPKG_INSTROOT" ] || exit 0
. /lib/functions.sh
default_postinst "$0" "$@" || exit $?
/etc/init.d/dementre-stats enabled || /etc/init.d/dementre-stats enable || exit 1
/etc/init.d/rpcd reload
'''
    meta = {
        "control": (control.encode(), 0o644),
        "conffiles": (b"/etc/config/dementre\n", 0o644),
        "postinst": (postinst, 0o755),
        "prerm": ((ROOT / "tools/prerm").read_bytes(), 0o755),
    }
    output = ROOT / "dist" / f"{PACKAGE}_{VERSION}_all.ipk"
    output.parent.mkdir(exist_ok=True)
    output.write_bytes(archive({
        "debian-binary": (b"2.0\n", 0o644),
        "control.tar.gz": (archive(meta), 0o644),
        "data.tar.gz": (archive(files), 0o644),
    }))
    print(output)


if __name__ == "__main__":
    build()
