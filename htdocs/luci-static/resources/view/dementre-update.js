'use strict';
'require view';
'require session';

const messages = {
	network: 'Не удалось скачать данные с GitHub. Проверьте подключение роутера, DNS и системное время. При превышении лимита GitHub повторите проверку позже.',
	manifest: 'Не удалось получить контрольную сумму выпуска. Повторите проверку позже.',
	metadata: 'Неверный формат версии или контрольной суммы. Загрузка отменена.',
	local_error: 'Не удалось определить установленную версию. Проверьте состояние opkg.',
	checksum: 'Контрольная сумма SHA-256 не совпала. Установка отменена. Скачайте пакет заново.',
	busy: 'Другая загрузка или установка ещё выполняется. Повторите проверку позже.',
	install_error: 'Установка завершилась ошибкой. Установочный файл сохранён.',
	unconfirmed: 'Не удалось подтвердить установку нужной версии. Установочный файл сохранён.',
	cleanup_error: 'Тема обновлена, но удалить установочный файл не удалось.',
	storage: 'Не удалось записать файл. Проверьте свободное место в /tmp.',
	failed: 'Не удалось выполнить команду. Войдите в LuCI заново и проверьте права доступа.'
};

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	async load() {
		const release = await L.require('dementre-release');
		return Promise.all([release, release.invoke('status'), release.allowed('update')]);
	},

	render([release, data, mayInstall]) {
		const writable = L.hasViewPermission();
		const installed = E('strong', {}, [data.installed || '—']);
		const latest = E('strong', {}, ['—']);
		const message = E('p', { class: 'dm-feedback', role: 'status', 'aria-live': 'polite' });
		const details = E('div');
		const notes = E('div');
		const check = E('button', { type: 'button', class: 'btn cbi-button-action' }, ['Проверить обновления']);
		const download = E('button', { type: 'button', class: 'btn cbi-button-action' }, ['Скачать на роутер']);
		const update = E('button', { type: 'button', class: 'btn cbi-button-apply' }, ['Обновить']);

		function toggle(button, visible) {
			button.disabled = !visible;
			button.style.display = visible ? '' : 'none';
		}
		toggle(download, false);
		toggle(update, false);

		async function run(action) {
			check.disabled = download.disabled = update.disabled = true;
			details.replaceChildren();
			if (action === 'check') notes.replaceChildren();
			message.dataset.state = 'pending';
			message.textContent = {
				check: 'Проверяем последний выпуск на GitHub…',
				download: 'Скачиваем пакет и сверяем SHA-256…',
				update: 'Проверяем пакет и устанавливаем обновление. Не выключайте роутер…'
			}[action];
			const result = await release.invoke(action);
			check.disabled = result.status === 'updated';
			if (result.status === 'available') {
				notes.dataset.version = result.latest;
				notes.replaceChildren(release.changes(result));
			} else if (result.status === 'current' || (result.latest && result.latest !== notes.dataset.version)) {
				notes.replaceChildren();
			}
			toggle(download, writable && result.status === 'available');
			toggle(update, writable && mayInstall && ['available', 'downloaded'].includes(result.status));
			latest.textContent = result.latest || '—';
			if (result.installed) installed.textContent = result.installed;

			message.dataset.state = result.status || 'failed';
			if (result.status === 'updated') {
				release.complete(message, result);
				details.append(E('a', { href: window.location.href }, ['Перезагрузить страницу']));
			} else if (result.status === 'current') {
				message.textContent = 'Более новых стабильных версий нет.';
			} else if (result.status === 'available') {
				message.textContent = writable ? 'Доступна новая версия.' :
					'Доступна новая версия. Для скачивания нужны права на запись.';
			} else if (result.status === 'downloaded') {
				message.textContent = 'Пакет сохранён на роутере. Контрольная сумма SHA-256 совпала.' +
					(mayInstall ? ' Чтобы установить пакет и удалить его после установки, нажмите «Обновить».' : '');
				const path = E('input', {
					type: 'text', readonly: 'readonly', 'aria-label': 'Путь к пакету',
					style: 'width:100%;max-width:36em;box-sizing:border-box', value: result.path
				});
				path.addEventListener('click', () => path.select());
				const copy = E('button', { type: 'button', class: 'btn' }, ['Копировать путь']);
				copy.addEventListener('click', async () => {
					path.focus();
					path.select();
					try {
						if (navigator.clipboard) await navigator.clipboard.writeText(path.value);
						else if (!document.execCommand('copy')) throw new Error();
						copy.textContent = 'Скопировано';
					} catch {
						copy.textContent = 'Скопируйте выделенный путь';
					}
				});
				details.append(E('div', { class: 'dm-update-actions' }, [path, copy]), E('p', {}, [
					'Для ручной установки скопируйте путь в поле «Скачать и установить пакет» в разделе ',
					E('a', { href: L.url('admin/system/package-manager') }, ['«Программное обеспечение»']),
					' или выполните по SSH следующую команду.'
				]), E('code', { style: 'overflow-wrap:anywhere;white-space:normal' }, ['opkg install ' + result.path]));
			} else {
				message.textContent = messages[result.status] || messages.failed;
				if (result.path) details.append(E('code', { style: 'overflow-wrap:anywhere;white-space:normal' }, [result.path]));
			}
		}

		check.addEventListener('click', () => run('check'));
		download.addEventListener('click', () => run('download'));
		update.addEventListener('click', () => run('update'));
		if (!session.getLocalData('dm-checked')) run('check');
		return E('div', { class: 'cbi-map' }, [
			E('h2', {}, ['Обновление Dementre']),
			E('div', { class: 'cbi-section dm-update' }, [
				E('div', { class: 'dm-versions' }, [
					E('div', {}, [E('span', {}, ['На роутере']), ' ', installed]),
					E('div', {}, [E('span', {}, ['На GitHub']), ' ', latest])
				]),
				E('p', {}, ['Роутер проверяет ',
					E('a', { href: 'https://github.com/DementreX/Theme_Dementre_OpenWRT/releases/latest',
						target: '_blank', rel: 'noreferrer' }, ['стабильные выпуски на GitHub']),
					' при входе в LuCI и по кнопке проверки. ',
					mayInstall && writable
						? 'Кнопка «Обновить» установит последнюю стабильную версию. После успешной установки роутер удалит файл .ipk.'
						: 'Для установки через эту страницу требуется отдельное разрешение.']),
				notes,
				E('div', { class: 'dm-update-actions' }, [check, download, update]),
				message, details
			])
		]);
	}
});
