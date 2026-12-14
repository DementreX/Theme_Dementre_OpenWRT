'use strict';
'require baseclass';
'require fs';
'require ui';

const helper = '/usr/libexec/dementre-zapret';
const errors = {
	network: 'Не удалось скачать установщик. Проверьте доступ роутера к raw.githubusercontent.com, DNS и системное время.',
	checksum: 'Контрольная сумма SHA-256 не совпала. Установщик не запущен.',
	space: 'Не удалось разместить файлы. Для установки нужно не менее 10 МиБ в /tmp и 7 МиБ на разделе системы.',
	busy: 'Сейчас обновляется тема. Дождитесь окончания обновления.',
	conflict: 'Обнаружены настройки отдельного Web UI. Установка остановлена, чтобы сохранить их.',
	existing: 'Найдены файлы Zapret Manager. Повторная установка заблокирована. Войдите в LuCI заново и проверьте панель.',
	incomplete: 'Установщик завершился, но LuCI пока не видит все компоненты панели. Войдите в LuCI заново и проверьте меню.',
	unsupported: 'Для фоновой установки на роутере нужна утилита setsid.',
	failed: 'Не удалось завершить установку. Проверьте свободное место и наличие файлов Zapret Manager.'
};

function invoke(action) {
	return L.resolveDefault(fs.exec_direct(helper, [action], 'json'), null);
}

function open() {
	const message = E('p', { role: 'status', 'aria-live': 'polite' }, ['Проверяем наличие панели…']);
	const close = E('button', { type: 'button', class: 'btn' }, ['Закрыть']);
	const action = E('button', { type: 'button', class: 'btn cbi-button-apply', disabled: true }, ['Установить']);
	const dialog = ui.showModal('Установка Zapret Manager', [
		E('p', {}, ['Роутер скачает ',
			E('a', { href: 'https://github.com/StressOzz/Zapret-Manager', target: '_blank', rel: 'noreferrer' }, ['Zapret Manager 5.115']),
			' с GitHub, проверит SHA-256 и запустит сторонний установщик с правами root.']),
		E('p', {}, ['Панель установится в LuCI. Отдельный Web UI останется выключенным. Установщик может добавить пакеты, обновить задания cron и перезапустить службы LuCI. Связь может прерваться. После установки панель может отправлять статистику автору.']),
		message, E('div', { class: 'dm-zm-actions' }, [close, action])
	], 'dm-zm-modal');
	let timer;
	close.addEventListener('click', () => {
		clearTimeout(timer);
		ui.hideModal();
	});

	async function check(request, deadline) {
		action.disabled = true;
		if (request === 'install') {
			message.textContent = 'Запускаем установку…';
			ui.menu.flushCache();
		}
		const result = await invoke(request);
		if (!dialog.contains(message)) return;
		const state = result?.status;
		if (state === 'installed') {
			ui.menu.flushCache();
			message.textContent = 'Zapret Manager установлен. Обновите страницу. При необходимости войдите в LuCI заново.';
			action.textContent = 'Обновить страницу';
			action.onclick = () => window.location.reload();
		} else if (state === 'running' || (!state && deadline)) {
			deadline = deadline || Date.now() + 300000;
			if (Date.now() < deadline) {
				message.textContent = state ? 'Идёт установка. Не выключайте роутер. Это окно можно закрыть.' :
					'Ожидаем восстановления связи с LuCI…';
				timer = setTimeout(() => check('status', deadline), 3000);
				return;
			}
			message.textContent = 'Статус пока не подтверждён. Войдите в LuCI заново или проверьте ещё раз.';
			action.textContent = 'Проверить';
			action.onclick = () => check('status');
		} else if (!state || ['existing', 'incomplete', 'conflict', 'unsupported'].includes(state)) {
			message.textContent = errors[state] || 'Нет доступа к установщику. Войдите в LuCI заново и проверьте права.';
			action.style.display = 'none';
			return;
		} else {
			message.textContent = state === 'absent' ? 'Установить панель на роутер?' : (errors[state] || errors.failed);
			action.textContent = 'Установить';
			action.onclick = () => check('install', Date.now() + 300000);
		}
		action.disabled = false;
	}
	check('status');
}

return baseclass.extend({ open });
