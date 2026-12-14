'use strict';
'require baseclass';
'require fs';
'require rpc';
'require session';

const helper = '/usr/libexec/dementre-update';
const access = rpc.declare({
	object: 'session', method: 'access',
	params: ['scope', 'object', 'function'], expect: { access: false }
});

function allowed(action) {
	return L.resolveDefault(access('file', helper + ' ' + action, 'exec'), false);
}

async function invoke(action) {
	const result = await L.resolveDefault(fs.exec_direct(helper, [action], 'json'), {}) || {};
	// LuCI хранит отметку в текущем сеансе вкладки. После нового входа ключ меняется.
	if (action === 'check' || result.status === 'updated')
		session.setLocalData('dm-checked', true);
	return result;
}

function changes(result) {
	const items = Array.isArray(result.changes) ? result.changes.filter(s =>
		typeof s === 'string' && s.trim()).slice(0, 20) : [];
	const box = E('div', { class: 'dm-changes' });
	box.append(E('h4', {}, ['Что нового в версии ' + result.latest]));
	if (items.length) {
		const list = E('ul');
		for (const text of items) {
			// Текст с GitHub нельзя интерпретировать как HTML.
			const item = E('li');
			item.textContent = text;
			list.append(item);
		}
		box.append(list);
	} else {
		box.append(E('p', {}, ['Не удалось получить список изменений для этой версии.']));
	}
	return box;
}

function complete(message, result) {
	message.dataset.state = 'updated';
	message.textContent = 'Dementre обновлена до версии ' + result.installed +
		'. Установочный файл удалён. Страница обновится через 3 секунды.';
	window.setTimeout(() => window.location.reload(), 3000);
}

async function login() {
	if (session.getLocalData('dm-checked')) return;
	const result = await invoke('check');
	if (result.status !== 'available' || !result.latest) return;

	const [download, install] = await Promise.all([allowed('download'), allowed('update')]);
	const notice = E('section', { class: 'cbi-section dm-update dm-offer', 'aria-label': 'Обновление Dementre' });
	const message = E('p', { class: 'dm-feedback', role: 'status' });
	const actions = E('div', { class: 'dm-update-actions' });
	const later = E('button', { type: 'button', class: 'btn' }, ['Позже']);
	later.addEventListener('click', () => notice.remove());

	notice.append(E('h3', {}, ['Доступно обновление Dementre']),
		E('div', { class: 'dm-version-step' }, [result.installed + ' → ' + result.latest]),
		changes(result), message, actions);
	if (download && install) {
		const update = E('button', { type: 'button', class: 'btn cbi-button-apply' }, ['Обновить']);
		update.addEventListener('click', async () => {
			update.disabled = later.disabled = true;
			message.dataset.state = 'pending';
			message.textContent = 'Проверяем пакет и устанавливаем обновление. Не выключайте роутер…';
			const response = await invoke('update');
			if (response.status === 'updated') {
				actions.replaceChildren();
				complete(message, response);
			} else if (response.status === 'current') {
				notice.remove();
			} else {
				message.dataset.state = response.status || 'failed';
				const errors = {
					cleanup_error: 'Тема обновлена, но удалить установочный файл не удалось.',
					checksum: 'Контрольная сумма пакета не совпала. Установка отменена.',
					busy: 'Другая загрузка или установка ещё выполняется.',
					network: 'Не удалось загрузить обновление с GitHub.',
					install_error: 'Ошибка установки. Файл пакета сохранён.'
				};
				message.textContent = errors[response.status] ||
					'Обновление не подтверждено. Повторите проверку на странице обновления темы.';
				update.replaceWith(E('a', { class: 'btn', href: L.url('admin/dementre/update') }, ['Обновление темы']));
				later.disabled = false;
			}
		});
		actions.append(update);
	} else {
		message.dataset.state = 'pending';
		message.textContent = 'Для установки обновления нужны права администратора.';
	}
	actions.append(later);
	document.getElementById('maincontent').prepend(notice);
}

return baseclass.extend({ login, invoke, allowed, changes, complete });
