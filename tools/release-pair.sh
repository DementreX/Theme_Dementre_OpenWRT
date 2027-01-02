#!/usr/bin/env bash
# Run from a clone on main, with gh authenticated and ImageBuilder host tools available.
set -euo pipefail
export LC_ALL=C.UTF-8
repo=DementreX/Theme_Dementre_OpenWRT
mode=$1
[[ "$mode" == --publish || "$mode" == --build-only ]] || exit 2
git fetch origin main openwrt-24 openwrt-25 --tags
work=$(mktemp -d)
cleanup() {
  for branch in openwrt-24 openwrt-25 main; do git worktree remove --force "$work/$branch" 2>/dev/null || true; done
  rm -rf "$work"
}
trap cleanup EXIT
for branch in openwrt-24 openwrt-25 main; do git worktree add --detach "$work/$branch" "origin/$branch"; done
export STAGING_DIR_HOST
test -x "$STAGING_DIR_HOST/bin/apk"
test -x "$STAGING_DIR_HOST/bin/fakeroot"
for tag in v0.7.63 v0.8.61; do
  if git rev-parse --verify "refs/tags/$tag" >/dev/null 2>&1; then echo "Tag $tag already exists; refusing to overwrite"; exit 1; fi
done
# Both builds and tests must finish before changing any public download link.
for branch in openwrt-24 openwrt-25; do
  (
    cd "$work/$branch"
    if [[ "$branch" == openwrt-24 ]]; then
      old=0.7.62-1; new=0.7.63-1; folder=packages/v0.7.63; file=luci-theme-dementre_0.7.63-1_all.ipk
    else
      old=0.8.60-r1; new=0.8.61-r1; folder=packages/apk; file=luci-theme-dementre-0.8.61-r1.apk
    fi
    export old new folder file
    python3 - <<'PY'
import os
from pathlib import Path
p=Path("tools/build.py")
old,new=os.environ["old"],os.environ["new"]
s=p.read_text()
assert f'VERSION = "{old}"' in s
p.write_text(s.replace(f'VERSION = "{old}"',f'VERSION = "{new}"'))
PY
    while IFS= read -r -d '' p; do node --check "$p"; done < <(find htdocs -type f -name '*.js' -print0)
    sh -n root/usr/libexec/rpcd/dementre.wallpaper
    sh -n root/usr/libexec/dementre-monitor
    sh root/usr/libexec/dementre-monitor traffic | python3 -c 'import sys,re; rows=sys.stdin.read().splitlines(); assert rows and re.fullmatch(r"time [0-9]+(?:\.[0-9]+)?",rows[0]); assert len(rows)>1 and all(re.fullmatch(r"net \S+ [0-9]+ [0-9]+",r) for r in rows[1:]); print("Network counter endpoint OK")'
    # Проверяем серверную часть и форму на программах из целевой версии OpenWrt.
    if [[ "$branch" == openwrt-24 ]]; then
      release=24.10.8
      hash=6c94190246a54088e3984fc0c4cbbb518972abb2b10a28e30a0c41554eea8b9d
    else
      release=25.12.6
      hash=55e52bb34de582a1ebe56bd50f94ff54ac7c77f5bca9cae807656d1930456da4
    fi
    archive="openwrt-$release-x86-64-rootfs.tar.gz"
    firmware="$work/root-$release"
    mkdir "$firmware"
    curl -fsSL --retry 3 "https://downloads.openwrt.org/releases/$release/targets/x86/64/$archive" -o "$work/$archive"
    echo "$hash  $work/$archive" | sha256sum -c -
    tar xzf "$work/$archive" -C "$firmware"
    python3 "$work/main/tools/check-wallpaper-transport.py" root/usr/libexec/rpcd/dementre.wallpaper "$firmware"
    python3 "$work/main/tools/check-terminal.py" "$firmware"
    python3 "$work/main/tools/check-stats.py" "$firmware"
    python3 "$work/main/tools/check-layout-store.py" "$firmware"
    python3 "$work/main/tools/check-auth.py" "$firmware"
    python3 "$work/main/tools/check-password-i18n.py" "$firmware"
    python3 tools/check-zapret.py "$firmware"
    python3 "$work/main/tools/check-processes.py" "$firmware"
    python3 tools/check-resources.py "$firmware/www"
    python3 tools/check-effects.py
    python3 tools/check-components.py "$firmware/www"
    python3 tools/check-snow.py
    python3 tools/check-glass.py "$firmware/www"
    python3 -m json.tool root/usr/share/rpcd/acl.d/luci-theme-dementre.json >/dev/null
    node tools/check.js
    node tools/check-login.js
    node tools/check-menu.js
    node tools/check-control-colors.js
    python3 "$work/main/tools/check-wallpaper-layout.py" htdocs/luci-static/dementre/cascade.css
    python3 "$work/main/tools/check-button-schemes.py" htdocs/luci-static/dementre/cascade.css
    python3 "$work/main/tools/check-global-palette.py" htdocs/luci-static/dementre/cascade.css
    python3 tools/build.py
    mkdir -p "$folder"
    cp "dist/$file" "$folder/$file"
    (cd "$folder"; sha256sum "$file" > SHA256SUMS)
    python3 - <<'PY'
import hashlib, json, os, re
from pathlib import Path
old,new,folder,file=(os.environ[k] for k in ("old","new","folder","file"))
p=Path(folder)
digest=hashlib.sha256((p/file).read_bytes()).hexdigest()
notes=["Блоки настроек, обновления и панель сохранения занимают всю доступную ширину с одинаковыми отступами.", "При переключении между верхним и боковым меню ширина страницы пересчитывается автоматически. На широких мониторах снят общий предел 1550 пикселей.", "Карточки значков располагаются в один, два, три, четыре или шесть столбцов в зависимости от доступного места."]
(p/f"changes-{new}.json").write_text(json.dumps({"version":new,"changes":notes},ensure_ascii=False,indent=2)+"\n")
s=Path("install.sh")
t=s.read_text()
assert f"version={old}\n" in t
t=t.replace(old,new)
if old=="0.7.62-1": t=t.replace("v0.7.62","v0.7.63")
t,n=re.subn(r"(?m)^digest=[0-9a-f]{64}$",f"digest={digest}",t)
assert n==1
s.write_text(t)
s=Path("README.md");t=s.read_text().replace(old,new).replace(old.replace("-","--"),new.replace("-","--"))
if old=="0.7.62-1": t=t.replace("v0.7.62","v0.7.63")
t=t.replace("## В разработке — три схемы цветов кнопок","## Три схемы цветов кнопок")
t=t.replace("Эти изменения пока доступны только в исходниках, не в опубликованных пакетах. ","").replace(" Изменения ещё не выпущены в пакетах.","").replace(" Изменения пока не опубликованы.","")
t=re.sub(r"Доступны пять тёмных фонов — [^.]+", "Доступны 15 встроенных фонов и собственное изображение.", t)
s.write_text(t)
PY
    python3 tools/check-install.py
    python3 tools/check-update.py
    if [[ "$branch" == openwrt-25 ]]; then python3 tools/check-package.py; fi
    git add tools/build.py install.sh README.md "$folder/$file" "$folder/SHA256SUMS" "$folder/changes-$new.json"
    git diff --cached --check
    git commit -m "Dementre $new — Блоки по ширине экрана в обеих раскладках меню"
    if [[ "$branch" == openwrt-24 ]]; then git tag v0.7.63 HEAD; else git tag v0.8.61 HEAD; fi
  )
done
(
  cd "$work/main"
  python3 - <<'PY'
from pathlib import Path
p=Path("README.md")
s=p.read_text().replace("0.7.62-1","0.7.63-1").replace("v0.7.62","v0.7.63").replace("0.8.60-r1","0.8.61-r1")
s=s.replace("Пять встроенных фонов","Пятнадцать встроенных фонов")
s=s.replace("Тёмные фоны |","Фоны и палитра |")
if "Независимые цвета элементов управления |" not in s:
    s=s.replace("| Фоны и палитра |","| Независимые цвета элементов управления | Цвета кнопок, тумблеров и переключателей с независимым автоматическим или ручным режимом. |\n| Фоны и палитра |")
if "Три схемы цветов кнопок |" not in s:
    s=s.replace("| Независимые цвета элементов управления |","| Три схемы цветов кнопок | Стандартная палитра Dementre, по фону или вручную. |\n| Независимые цвета элементов управления |")
if "Глобальная стандартная палитра |" not in s:
    s=s.replace("| Три схемы цветов кнопок |","| Глобальная стандартная палитра | Оригинальная схема Dementre независимо от фонового рисунка. |\n| Три схемы цветов кнопок |")
if "Частота обновления мониторинга |" not in s:
    s=s.replace("| Глобальная стандартная палитра |","| Частота обновления мониторинга | 0,5 / 1 / 2 / 3 секунды, сохранение выбора в браузере. |\n| Глобальная стандартная палитра |")
if "Сеть в реальном времени |" not in s:
    s=s.replace("| Частота обновления мониторинга |","| Сеть в реальном времени | RX/TX каждые 250 мс, накопленный трафик MB/GB, единицы Mbps/Kbps и MiB/GiB. |\n| Частота обновления мониторинга |")
if "Вкладка «Графика» |" not in s:
    s=s.replace("| Сеть в реальном времени |","| Вкладка «Графика» | Фоны, цветовая гамма, кнопки, тумблеры и переключатели вариантов в отдельной вкладке настроек темы. |\n| Сеть в реальном времени |")
if "Два набора виджетов |" not in s:
    s=s.replace("| Вкладка «Графика» |","| Два набора виджетов | 17 карточек мониторинга: графики и компактные индикаторы, общая раскладка на роутере для всех устройств. |\n| Вкладка «Графика» |")
if "Идентификация температурных датчиков |" not in s:
    s=s.replace("| Два набора виджетов |","| Идентификация температурных датчиков | Стабильные строки CPU/SoC, исключение подтверждённых дублей и интерактивные графики и поиск процессов по частоте. |\n| Два набора виджетов |")
s=s.replace("интерактивные графики и поиск процессов по частоте. |","интерактивные графики и поиск процессов по рабочей частоте или возможностям PHY (включая дробный формат MHz). |")
p.write_text(s)
PY
  git add README.md
  git diff --cached --check
  git commit -m "Обновить ссылки на Dementre 0.7.63 и 0.8.61"
)
if [[ "$mode" == --build-only ]]; then
  mkdir -p "$PWD/dist"
  cp "$work/openwrt-24/dist/"*.ipk "$work/openwrt-25/dist/"*.apk "$PWD/dist/"
  git tag -d v0.7.63 v0.8.61
  echo "Packages built; nothing published."
  exit 0
fi
# Retry a temporary Releases API failure without replacing tags or assets.
publish_release() {
  local tag=$1 latest=$2 title=$3 changes=$4 package=$5 delay
  for delay in 0 5 15; do
    sleep "$delay"
    if gh release create "$tag" --repo "$repo" --verify-tag --latest="$latest" --title "$title" --notes "$changes" "$package"; then
      return 0
    fi
    # The server may have completed the upload before returning an error.
    if gh release download "$tag" --repo "$repo" --pattern "${package##*/}" -O - | cmp -s "$package" -; then
      return 0
    fi
  done
  return 1
}
# The previous job pushed the verified tags, but GitHub returned 500 for the IPK release.
# Use the exact tagged file and notes, with the new IPK remaining the latest update.
if ! gh release view v0.7.62 --repo "$repo" --json tagName >/dev/null 2>&1; then
  previous=luci-theme-dementre_0.7.62-1_all.ipk
  git show "v0.7.62:packages/v0.7.62/$previous" > "$work/$previous"
  echo "761eb8370a155e4f8bfffc4e48a346225580c368693ecada56975639f1c30c87  $work/$previous" | sha256sum -c -
  changes=$(git show v0.7.62:packages/v0.7.62/changes-0.7.62-1.json | jq -r '.changes[] | "- " + .')
  publish_release v0.7.62 false 'Dementre 0.7.62-1 — OpenWrt 24.10' "$changes" "$work/$previous"
fi
# No force: reject concurrent changes. Publish branches and tags together.
git push --atomic origin "$(git -C "$work/openwrt-24" rev-parse HEAD):refs/heads/openwrt-24" "$(git -C "$work/openwrt-25" rev-parse HEAD):refs/heads/openwrt-25" "$(git -C "$work/main" rev-parse HEAD):refs/heads/main" refs/tags/v0.7.63 refs/tags/v0.8.61
notes='- Блоки настроек, обновления и панель сохранения занимают всю доступную ширину с одинаковыми отступами.
- При переключении между верхним и боковым меню ширина страницы пересчитывается автоматически. На широких мониторах снят общий предел 1550 пикселей.
- Карточки значков располагаются в один, два, три, четыре или шесть столбцов в зависимости от доступного места.'
# Important: releases/latest is used by OpenWrt 24; APK must not become latest.
publish_release v0.8.61 false 'Dementre 0.8.61-r1 — OpenWrt 25.12' "$notes" "$work/openwrt-25/packages/apk/luci-theme-dementre-0.8.61-r1.apk"
publish_release v0.7.63 true 'Dementre 0.7.63-1 — OpenWrt 24.10' "$notes" "$work/openwrt-24/packages/v0.7.63/luci-theme-dementre_0.7.63-1_all.ipk"
