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
for tag in v0.7.26 v0.8.24; do
  if git rev-parse --verify "refs/tags/$tag" >/dev/null 2>&1; then echo "Tag $tag already exists; refusing to overwrite"; exit 1; fi
done
# Both builds and tests must finish before changing any public download link.
for branch in openwrt-24 openwrt-25; do
  (
    cd "$work/$branch"
    if [[ "$branch" == openwrt-24 ]]; then
      old=0.7.25-1; new=0.7.26-1; folder=packages/v0.7.26; file=luci-theme-dementre_0.7.26-1_all.ipk
    else
      old=0.8.23-r1; new=0.8.24-r1; folder=packages/apk; file=luci-theme-dementre-0.8.24-r1.apk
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
    python3 "$work/main/tools/check-wallpaper-transport.py" root/usr/libexec/rpcd/dementre.wallpaper
    python3 -m json.tool root/usr/share/rpcd/acl.d/luci-theme-dementre.json >/dev/null
    node tools/check.js
    node tools/check-login.js
    node tools/check-menu.js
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
notes=[
 "Добавлены 10 новых встроенных фонов (15 всего).",
 "Автоматическая адаптация цветов интерфейса к выбранному фону и проверка контраста.",
 "Ручной выбор оттенков кнопок, карточек, бокового меню и шапки.",
 "Собственный фон сохраняется на роутере для всех устройств; предыдущий JPEG атомарно заменяется.",
 "Загрузка изображения частями через HTTP ubus с ограничением размера и правами LuCI."
]
(p/f"changes-{new}.json").write_text(json.dumps({"version":new,"changes":notes},ensure_ascii=False,indent=2)+"\n")
s=Path("install.sh")
t=s.read_text()
assert f"version={old}\n" in t
t=t.replace(old,new)
if old=="0.7.25-1": t=t.replace("v0.7.25","v0.7.26")
t,n=re.subn(r"(?m)^digest=[0-9a-f]{64}$",f"digest={digest}",t)
assert n==1
s.write_text(t)
s=Path("README.md");t=s.read_text().replace(old,new).replace(old.replace("-","--"),new.replace("-","--"))
if old=="0.7.25-1": t=t.replace("v0.7.25","v0.7.26")
t=t.replace("## В разработке — фоны и адаптивная палитра","## Фоны и адаптивная палитра")
t=t.replace("Эти изменения пока доступны только в исходниках, не в опубликованных пакетах. ","")
t=re.sub(r"Доступны пять тёмных фонов — [^.]+", "Доступны 15 встроенных фонов и собственное изображение.", t)
s.write_text(t)
PY
    python3 tools/check-install.py
    if [[ "$branch" == openwrt-25 ]]; then python3 tools/check-package.py; fi
    git add tools/build.py install.sh README.md "$folder/$file" "$folder/SHA256SUMS" "$folder/changes-$new.json"
    git diff --cached --check
    git commit -m "Dementre $new — фоны и адаптивная палитра"
    if [[ "$branch" == openwrt-24 ]]; then git tag v0.7.26 HEAD; else git tag v0.8.24 HEAD; fi
  )
done
(
  cd "$work/main"
  python3 - <<'PY'
from pathlib import Path
p=Path("README.md")
s=p.read_text().replace("0.7.25-1","0.7.26-1").replace("v0.7.25","v0.7.26").replace("0.8.23-r1","0.8.24-r1")
s=s.replace("Пять встроенных фонов","Пятнадцать встроенных фонов")
s=s.replace("Тёмные фоны |","Фоны и палитра |")
p.write_text(s)
PY
  git add README.md
  git diff --cached --check
  git commit -m "Обновить ссылки на Dementre 0.7.26 и 0.8.24"
)
if [[ "$mode" == --build-only ]]; then
  mkdir -p "$PWD/dist"
  cp "$work/openwrt-24/dist/"*.ipk "$work/openwrt-25/dist/"*.apk "$PWD/dist/"
  git tag -d v0.7.26 v0.8.24
  echo "Packages built; nothing published."
  exit 0
fi
# No force: reject concurrent changes. Publish branches and tags together.
git push --atomic origin "$(git -C "$work/openwrt-24" rev-parse HEAD):refs/heads/openwrt-24" "$(git -C "$work/openwrt-25" rev-parse HEAD):refs/heads/openwrt-25" "$(git -C "$work/main" rev-parse HEAD):refs/heads/main" refs/tags/v0.7.26 refs/tags/v0.8.24
notes='10 новых фонов, автоматическая и ручная палитра, собственный фон на роутере с заменой предыдущего изображения.'
# Important: releases/latest is used by OpenWrt 24; APK must not become latest.
gh release create v0.8.24 --repo "$repo" --verify-tag --latest=false --title 'Dementre 0.8.24-r1 — OpenWrt 25.12' --notes "$notes" "$work/openwrt-25/packages/apk/luci-theme-dementre-0.8.24-r1.apk"
gh release create v0.7.26 --repo "$repo" --verify-tag --latest --title 'Dementre 0.7.26-1 — OpenWrt 24.10' --notes "$notes" "$work/openwrt-24/packages/v0.7.26/luci-theme-dementre_0.7.26-1_all.ipk"
