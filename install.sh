#!/bin/sh
# Установка с GitHub. Адрес и контрольная сумма относятся к одной сборке.
set -e
umask 022
export LC_ALL=C
package=luci-theme-dementre
version=0.8.26-r1
file=luci-theme-dementre-0.8.26-r1.apk
digest=37f53826305572544f54eb3f4c8bc9625a5f029c7d6bb5cfc2df5c57ca4b399d
base=https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/openwrt-25/packages/apk

fail() {
	printf 'Ошибка: %s\n' "$*" >&2
	exit 1
}

[ "$(id -u)" = 0 ] || fail "Войдите на роутер по SSH от имени root."
[ -r /etc/openwrt_release ] || fail "Не удалось определить версию OpenWrt."
. /etc/openwrt_release
[ "$DISTRIB_ID" = OpenWrt ] || fail "Требуется прошивка OpenWrt."

case "$DISTRIB_RELEASE" in
	25.12|25.12.*|25.12-*|2[6-9].*|[3-9][0-9].*) ;;
	*) fail "Этот APK предназначен для OpenWrt 25.12 и новее. Для версии 24.10 откройте ветку openwrt-24." ;;
esac

for tool in apk uclient-fetch sha256sum mktemp flock awk; do
	command -v "$tool" >/dev/null || fail "Не найдена утилита $tool."
done

# Та же блокировка используется при обновлении темы из LuCI.
exec 9>>/var/lock/dementre-update.lock
flock -n 9 || fail "Установка или обновление уже выполняется."

installed_version() {
	metadata=$(apk query --from installed --fields version,status "$package") || fail "Не удалось прочитать базу пакетов apk."
	printf '%s\n' "$metadata" | awk '
		$1 == "Version:" { version = $2 }
		$1 == "Status:" && $NF == "installed" { installed = 1 }
		END { if (installed) print version }
	'
}

current=$(installed_version)
if [ "$current" = "$version" ]; then
	echo "Dementre $version уже установлена."
elif [ -n "$current" ] && [ "$(apk version -t "$current" "$version")" != '<' ]; then
	fail "Установлена версия $current. Автоматическое понижение версии отключено."
else
	work=$(mktemp -d /tmp/dementre-install.XXXXXX) || fail "Проверьте свободное место в /tmp."
	trap 'rm -rf "$work"' EXIT
	trap 'exit 1' HUP INT TERM
	echo "Скачиваем Dementre $version для OpenWrt $DISTRIB_RELEASE…"
	(ulimit -f 2048 && uclient-fetch -T 30 -O "$work/$file" "$base/$file") ||
		fail "Проверьте доступ к GitHub, DNS, системное время и сертификаты."
	sum=$(sha256sum "$work/$file") || fail "Не удалось прочитать скачанный файл."
	[ "${sum%% *}" = "$digest" ] || fail "SHA-256 не совпадает. Установка отменена."

	# Списки пакетов обновляем только при отсутствии зависимостей.
	missing=
	for dep in luci-base luci-mod-status luci-theme-bootstrap ca-bundle uclient-fetch jsonfilter; do
		apk info -e "$dep" >/dev/null || missing="$missing $dep"
	done
	if [ -n "$missing" ]; then
		echo "Устанавливаем недостающие зависимости:$missing"
		apk update || fail "Не удалось обновить списки пакетов."
		# В список попадают только имена из цикла выше.
		apk add $missing || fail "Не удалось установить зависимости."
	fi

	# Разрешение для неподписанного APK ограничено проверенным локальным файлом.
	apk add --no-network --repositories-file /dev/null --allow-untrusted "$work/$file" ||
		fail "Не удалось установить APK."

	[ "$(installed_version)" = "$version" ] || fail "Не удалось подтвердить установку Dementre $version."
	echo "Dementre $version установлена."
fi

echo "Войдите в LuCI заново. Для включения темы выберите «Система → Система → Язык и стиль → Dementre»."
