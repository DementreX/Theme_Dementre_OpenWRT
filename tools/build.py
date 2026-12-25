"""Сборка универсального APK инструментами OpenWrt ImageBuilder 25.12."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "luci-theme-dementre"
VERSION = "0.8.43-r1"
EPOCH = int(os.environ.get("SOURCE_DATE_EPOCH", "1797206400"))
DEPENDS = "luci-base luci-theme-bootstrap luci-mod-status ca-bundle uclient-fetch jsonfilter apk"
OUTPUT = ROOT / "dist" / f"{PACKAGE}-{VERSION}.apk"


def stage(directory):
    paths = []
    for folder, prefix in [("htdocs", "www"), ("ucode", "usr/share/ucode/luci"), ("root", "")]:
        base = ROOT / folder
        for path in base.rglob("*"):
            if not path.is_file() or path.is_symlink() or path.name.startswith("."):
                continue
            relative = Path(prefix) / path.relative_to(base)
            target = directory / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(path.read_bytes())
            executable = relative.as_posix().startswith(("usr/libexec/", "etc/uci-defaults/", "etc/init.d/"))
            target.chmod(0o755 if executable else 0o644)
            paths.append("/" + relative.as_posix())

    # Манифесты OpenWrt используются default_postinst и резервным копированием.
    info = directory / "lib/apk/packages"
    info.mkdir(parents=True, exist_ok=True)
    config = "etc/config/dementre"
    digest = hashlib.sha256((directory / config).read_bytes()).hexdigest()
    (info / f"{PACKAGE}.list").write_text("\n".join(sorted(paths)) + "\n")
    (info / f"{PACKAGE}.conffiles").write_text(f"/{config}\n")
    (info / f"{PACKAGE}.conffiles_static").write_text(f"/{config} {digest}\n")
    for path in [directory, *directory.rglob("*")]:
        if path.is_dir():
            path.chmod(0o755)
        elif path.parent == info:
            path.chmod(0o644)
        os.utime(path, (EPOCH, EPOCH))


def build():
    if not os.getenv("STAGING_DIR_HOST"):
        raise SystemExit("Укажите в STAGING_DIR_HOST каталог staging_dir/host из OpenWrt ImageBuilder.")
    host = Path(os.environ["STAGING_DIR_HOST"]).resolve()
    tools = host / "bin"
    if not all((tools / name).is_file() for name in ("apk", "fakeroot")):
        raise SystemExit("В каталоге инструментов не найдены apk и fakeroot.")
    info = {
        "name": PACKAGE, "version": VERSION, "arch": "noarch", "license": "Apache-2.0",
        "description": "Тёмная тема Dementre с мониторингом сети для LuCI на OpenWrt 25.12 и новее",
        "origin": PACKAGE, "url": "https://github.com/DementreX/Theme_Dementre_OpenWRT",
        "depends": DEPENDS,
    }
    with tempfile.TemporaryDirectory() as work:
        directory = Path(work) / "root"
        stage(directory)
        command = [tools / "fakeroot", tools / "apk", "mkpkg"]
        for key, value in info.items():
            command.extend(["--info", f"{key}:{value}"])
        for event, script in [("post-install", "postinst"), ("post-upgrade", "postinst"),
                              ("pre-deinstall", "prerm"), ("post-deinstall", "postrm")]:
            command.extend(["--script", f"{event}:{ROOT / 'tools' / script}"])
        OUTPUT.parent.mkdir(exist_ok=True)
        subprocess.run([*command, "--files", directory, "--output", OUTPUT], check=True,
                       env=dict(os.environ, STAGING_DIR_HOST=str(host), SOURCE_DATE_EPOCH=str(EPOCH)))
    print(OUTPUT)


if __name__ == "__main__":
    build()
