'use strict';
'require view';
'require fs';

const messages = {
	network: 'Не удалось скачать данные с GitHub. Проверьте подключение роутера, DNS и системное время. При превышении лимита GitHub повторите проверку позже.',
	manifest: 'Не удалось получить контрольную сумму выпуска. Повторите проверку позже.',
	metadata: 'Неверный формат версии или контрольной суммы. Загрузка отменена.',
	local_error: 'Не удалось определить установленную версию. Проверьте состояние opkg.',
	checksum: 'Контрольная сумма SHA-256 не совпала. Загруженный файл удалён.',
	storage: 'Не удалось записать файл. Проверьте свободное место в /tmp.',
	failed: 'Не удалось выполнить команду. Войдите в LuCI заново и проверьте права доступа.'
};

function invoke(action) {
	return fs.exec_direct('/usr/libexec/dementre-update', [action], 'json');
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	load() {
		return L.resolveDefault(invoke('status'), {});
	},

	render(data) {
		const writable = L.hasViewPermission();
		const installed = E('strong', {}, [data.installed || '—']);
		const latest = E('strong', {}, ['—']);
		const message = E('p', { class: 'dm-feedback', role: 'status', 'aria-live': 'polite' });
		const details = E('div');
		const check = E('button', { type: 'button', class: 'btn cbi-button-action' }, ['Проверить обновления']);
		const download = E('button', { type: 'button', class: 'btn cbi-button-apply' }, ['Скачать на роутер']);
		download.style.display = 'none';
		download.disabled = true;

		async function run(action) {
			check.disabled = download.disabled = true;
			details.replaceChildren();
			message.dataset.state = 'pending';
			message.textContent = action === 'check' ? 'Проверяем последний выпуск на GitHub…' :
				'Скачиваем пакет и сверяем SHA-256…';
			const result = await L.resolveDefault(invoke(action), {});
			check.disabled = false;
			download.disabled = !(writable && result.status === 'available');
			download.style.display = download.disabled ? 'none' : '';
			latest.textContent = result.latest || '—';
			if (result.installed) installed.textContent = result.installed;

			message.dataset.state = result.status || 'failed';
			if (result.status === 'current') {
				message.textContent = 'Более новых стабильных версий нет.';
			} else if (result.status === 'available') {
				message.textContent = writable ? 'Доступна новая версия.' :
					'Доступна новая версия. Для скачивания нужны права на запись.';
			} else if (result.status === 'downloaded') {
				message.textContent = 'Пакет сохранён на роутере. Контрольная сумма SHA-256 совпала.';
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
					'Для установки скопируйте путь в поле «Скачать и установить пакет» в разделе ',
					E('a', { href: L.url('admin/system/package-manager') }, ['«Программное обеспечение»']),
					' или выполните по SSH следующую команду.'
				]), E('code', { style: 'overflow-wrap:anywhere;white-space:normal' }, ['opkg install ' + result.path]));
			} else {
				message.textContent = messages[result.status] || messages.failed;
			}
		}

		check.addEventListener('click', () => run('check'));
		download.addEventListener('click', () => run('download'));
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
					' только по вашему запросу. Пакет сохраняется в /tmp до перезагрузки. Установка выполняется отдельно.']),
				E('div', { class: 'dm-update-actions' }, [check, download]),
				message, details
			])
		]);
	}
});
