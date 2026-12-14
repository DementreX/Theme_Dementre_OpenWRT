"""Сверка зависимостей APK с локальной копией метаданных выпуска OpenWrt."""
import argparse
import csv
import json
import os
import subprocess
from pathlib import Path
from urllib.parse import urlencode


def dependencies(package):
    tool = Path(os.environ["STAGING_DIR_HOST"]) / "bin/apk" if "STAGING_DIR_HOST" in os.environ else "apk"
    dump = subprocess.check_output([tool, "adbdump", "--allow-untrusted", "--format", "json", package])
    info = json.loads(dump)["info"]
    if info["name"] != "luci-theme-dementre" or info["arch"] != "noarch":
        raise ValueError("Требуется пакет luci-theme-dementre для всех архитектур")
    return set(info["depends"])


def check(directory, required):
    overview = json.loads((directory / '.overview.json').read_text())
    version = overview['release']
    targets = {}
    for entry in overview['profiles']:
        targets.setdefault(entry['target'], {})[entry['id']] = entry['titles']

    rows = []
    architectures = set()
    for target, profiles in targets.items():
        folder = directory / 'targets' / target
        data = json.loads((folder / 'profiles.json').read_text())
        if (data['version_number'] != version or data['target'] != target or
                data['profiles'].keys() != profiles.keys()):
            raise ValueError(f'Каталоги профилей расходятся для {target}')
        arch = data['arch_packages']
        architectures.add(arch)
        path = folder / f"openwrt-{version}-{target.replace('/', '-')}.manifest"
        packages = {line.split(' - ')[0] for line in path.read_text().splitlines()}
        for name, titles in profiles.items():
            changes = set(data['profiles'][name].get('device_packages', []))
            removed = {p[1:] for p in changes if p.startswith('-')}
            installed = (packages | changes) - removed
            # Оба варианта менеджера объявляют виртуальный пакет apk.
            if installed & {"apk-mbedtls", "apk-openssl"}:
                installed.add("apk")
            missing = required - installed
            if missing:
                raise ValueError(f'{target}/{name} — отсутствуют пакеты {sorted(missing)}')
            params = urlencode(dict(version=version, target=target, id=name))
            for title in titles:
                rows.append([title.get('vendor', ''), title.get('model') or title.get('title', ''),
                             title.get('variant', ''), target, arch, name,
                             'https://firmware-selector.openwrt.org/?' + params])

    print(f"OpenWrt {version} — {len(overview['profiles'])} профилей, {len(targets)} платформ, "
          f"{len(architectures)} архитектур пакетов, {len(rows)} записей с названиями")
    return sorted(rows, key=lambda row: tuple(v.casefold() for v in row))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='каталог выпуска с .overview.json и targets/')
    parser.add_argument('package', type=Path, help='пакет Dementre для проверки')
    parser.add_argument('--csv', type=Path, help='сохранить список названий и ревизий')
    args = parser.parse_args()
    rows = check(args.directory, dependencies(args.package))
    if args.csv:
        with args.csv.open('w', encoding='utf-8', newline='') as file:
            writer = csv.writer(file, lineterminator='\n')
            writer.writerow(['Производитель', 'Модель', 'Вариант', 'Платформа', 'Архитектура пакетов',
                             'Профиль', 'Ссылка на OpenWrt'])
            writer.writerows(rows)
