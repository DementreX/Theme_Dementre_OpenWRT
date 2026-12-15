#!/bin/sh
# Установка с GitHub. Адрес и контрольная сумма относятся к одной сборке.
set -e
umask 022
export LC_ALL=C
package=luci-theme-dementre
version=0.7.27-1
file=luci-theme-dementre_0.7.27-1_all.ipk
digest=b702142b5684f7c0ece8b25556512f183151a006643ac02042f5270ebf23e02f
base=https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.7.27/packages/v0.7.27

fail() {
	printf 'Ошибка: %s\n' "$*" >&2
	exit 1
}

[ "$(id -u)" = 0 ] || fail "Войдите на роутер по SSH от имени root."
[ -r /etc/openwrt_release ] || fail "Не удалось определить версию OpenWrt."
. /etc/openwrt_release
[ "$DISTRIB_ID" = OpenWrt ] || fail "Требуется прошивка OpenWrt."

case "$DISTRIB_RELEASE" in
	24.10|24.10.*|24.10-*) ;;
	*) fail "Этот IPK предназначен для OpenWrt 24.10. Для версии 25.12 откройте ветку openwrt-25." ;;
esac

for tool in opkg uclient-fetch sha256sum mktemp flock awk grep; do
	command -v "$tool" >/dev/null || fail "Не найдена утилита $tool."
done

# Та же блокировка используется при обновлении темы из LuCI.
exec 9>>/var/lock/dementre-update.lock
flock -n 9 || fail "Установка или обновление уже выполняется."

installed_version() {
	metadata=$(opkg status "$package") || fail "Не удалось прочитать базу пакетов opkg."
	printf '%s\n' "$metadata" | awk '
		$1 == "Version:" { version = $2 }
		$1 == "Status:" && $NF == "installed" { installed = 1 }
		END { if (installed) print version }
	'
}

current=$(installed_version)
if [ "$current" = "$version" ]; then
	echo "Dementre $version уже установлена."
elif [ -n "$current" ] && ! opkg compare-versions "$current" '<<' "$version"; then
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
		opkg status "$dep" | grep -q '^Status: .* installed$' || missing="$missing $dep"
	done
	if [ -n "$missing" ]; then
		echo "Устанавливаем недостающие зависимости:$missing"
		opkg update || fail "Не удалось обновить списки пакетов."
		# В список попадают только имена из цикла выше.
		opkg install $missing || fail "Не удалось установить зависимости."
	fi

	opkg install "$work/$file" || fail "Не удалось установить IPK."

	[ "$(installed_version)" = "$version" ] || fail "Не удалось подтвердить установку Dementre $version."
	echo "Dementre $version установлена."
fi

echo "Войдите в LuCI заново. Для включения темы выберите «Система → Система → Язык и стиль → Dementre»."
