'use strict';
'require view';
'require rpc';
'require fs';
'require ui';
'require poll';
'require dementre as dm';
'require dementre-counters as counters';

const list = rpc.declare({ object:'luci', method:'getProcessList', expect:{ result:[] }, reject:true });
const info = rpc.declare({ object:'system', method:'info', expect:{ '':{} } });
const ru = /^ru\b/i.test(document.documentElement.lang);
const t = (a,b) => ru ? a : b;
const number = new Intl.NumberFormat(ru ? 'ru' : 'en', { maximumFractionDigits:1 });
const percent = n => Number.isFinite(n) ? number.format(n) + '%' : '—';
const states = {
	R:t('Выполняется','Running'), S:t('Ожидание','Sleeping'), D:t('Ввод-вывод','I/O wait'),
	T:t('Остановлен','Stopped'), Z:t('Зомби','Zombie'), W:t('Подкачка','Paging'), I:t('Простой','Idle')
};
const columns = [
	['name',t('Имя','Name')], ['pid','PID'], ['owner',t('Владелец','Owner')],
	['state',t('Состояние','Status')], ['cpu',t('ЦП','CPU')], ['ram',t('Память','Memory')]
];

async function sample(previous) {
	const [items, raw, system] = await Promise.all([
		list(), dm.telemetry('resources'), L.resolveDefault(info(), {})
	]);
	const data = counters.snapshot(raw);
	const tasks = new Map(counters.processes(data, previous).map(task => [task.pid, task]));
	const memory = system.memory || {};
	const rows = [];
	for (const item of items) {
		const pid = Number(item.PID);
		if (!Number.isSafeInteger(pid) || pid <= 0) continue;
		const task = tasks.get(pid), cmd = String(item.COMMAND || ''), owner = String(item.USER || '');
		const name = cmd.startsWith('[') ? cmd : cmd.split(/\s+/)[0].split('/').pop() || task?.name || '—';
		const state = states[item.STAT?.[0]] || item.STAT || '—';
		const cpu = task?.cpu ?? parseFloat(item['%CPU']);
		// В BusyBox %MEM — доля виртуальной памяти. Не смешиваем её с RSS.
		const ram = tasks.size ? task?.rss : parseFloat(item['%MEM']);
		const id = JSON.stringify([pid,task?.id,cmd,owner]);
		rows.push({ id, pid, owner, cmd, name, state, cpu, ram, kernel:task?.kernel ?? cmd.startsWith('['),
			keywords:[name,pid,owner,cmd,state,task?.label].join(' ').toLowerCase() });
	}
	return { data, rows, rss:!!tasks.size, total:memory.total,
		cpu:counters.usage(previous?.cpu.cpu, data.cpu.cpu), ram:dm.memoryUsage(memory) };
}

function button(label, fn, cls='btn') {
	return E('button', { type:'button', class:cls, click:fn }, [label]);
}

return view.extend({
	load() { return sample(); },
	render(initial) {
		let current = initial, selected = null, sort = 'cpu', order = -1;
		let paused = false, busy = false, confirming = false;
		const root = E('div', { id:'dm-processes', class:'cbi-section' });
		const count = E('span', { class:'dp-count' });
		const search = E('input', { type:'search', autocomplete:'off',
			placeholder:t('Имя, PID или команда','Name, PID or command'),
			'aria-label':t('Поиск процессов','Search processes') });
		const pause = button(t('Пауза','Pause'), () => {
			paused = !paused;
			pause.textContent = paused ? t('Продолжить','Resume') : t('Пауза','Pause');
			if (!paused) refresh();
		});
		const update = button(t('Обновить','Refresh'), () => refresh());
		const message = E('div', { role:'status', class:'dp-message' });
		const body = E('tbody'), summary = E('div', { class:'dp-summary' });
		const actions = E('div', { class:'dp-actions' });
		const headers = columns.map(([id,label]) => {
			const sortButton = button(label, () => {
				order = sort === id ? -order : (id === 'cpu' || id === 'ram' ? -1 : 1);
				sort = id;
				draw();
				scroll.scrollTop = 0;
			}, 'dp-sort');
			if (id === 'cpu' || id === 'ram') sortButton.prepend(E('strong'));
			return E('th', { scope:'col', class:'dp-'+id }, [sortButton]);
		});
		const scroll = E('div', { class:'dp-scroll' }, [
			E('table', { 'aria-label':t('Процессы','Processes') }, [
				E('thead', {}, [E('tr', {}, headers)]), body
			])
		]);
		root.append(E('div', { class:'dp-tools' }, [
			E('h2', {}, [t('Процессы','Processes'), count]), search, pause, update
		]), message, scroll, E('div', { class:'dp-detail' }, [summary, actions]));

		const signals = [[1,t('Перезапустить','Hang up')], [15,t('Завершить','Terminate')],
			[9,t('Завершить принудительно','Force quit')]];
		function confirmSignal(row, signal, label) {
			const send = button(label, async () => {
				if (confirming) return;
				confirming = true;
				send.disabled = true;
				try {
					// После паузы или долгого подтверждения PID мог перейти к другому процессу.
					const check = await sample();
					if (!check.rows.some(item => item.id === row.id))
						throw new Error(t('Процесс изменился или завершился.','Process changed or exited.'));
					const result = await fs.exec('/bin/kill', ['-'+signal, String(row.pid)]);
					if (result.code !== 0) throw new Error(result.stderr || t('Ошибка отправки сигнала','Signal failed'));
					selected = null;
				} catch (err) {
					ui.addNotification(null, E('p', {}, [String(err.message)]), 'error');
				} finally {
					confirming = false;
					ui.hideModal();
					refresh();
				}
			}, 'btn cbi-button-negative');
			ui.showModal(label + '?', [
				E('p', {}, [row.name + ' · PID ' + row.pid + ' · ' + ({1:'SIGHUP',15:'SIGTERM',9:'SIGKILL'})[signal]]),
				E('p', {}, [t('Это может прервать работу сети или доступ к роутеру.','This may interrupt network or router access.')]),
				E('div', { class:'right' }, [button(t('Отмена','Cancel'), () => ui.hideModal()), ' ', send])
			]);
		}
		function details(row) {
			actions.replaceChildren();
			if (!row) {
				summary.textContent = t('Выберите процесс, чтобы увидеть команду и действия.','Select a process for its command and actions.');
				return;
			}
			summary.replaceChildren(E('strong', {}, [row.name+' · PID '+row.pid+' · '+row.owner+' · '+row.state]),
				E('div', {}, [row.cmd]));
			if (L.hasViewPermission() && row.pid > 1 && !row.kernel)
				for (const [signal,label] of signals)
					actions.append(button(label, () => confirmSignal(row, signal, label), signal === 1 ? 'btn' : 'btn cbi-button-negative'));
		}
		function metric(value, heat) {
			const cell = E('td', { class:'dp-metric' }, [value]);
			if (Number.isFinite(heat)) cell.style.setProperty('--heat', (5 + Math.min(34, 4*Math.sqrt(Math.max(0,heat)))) + '%');
			return cell;
		}
		function draw() {
			const query = search.value.trim().toLowerCase();
			const rows = current.rows.filter(row => row.keywords.includes(query));
			rows.sort((a,b) => {
				const x = a[sort], y = b[sort];
				const diff = typeof x === 'string' ? x.localeCompare(y) : (Number.isFinite(x)?x:-1)-(Number.isFinite(y)?y:-1);
				return diff*order || a.pid-b.pid;
			});
			count.textContent = query ? rows.length+' / '+current.rows.length : String(rows.length);
			columns.forEach(([key],i) => headers[i].setAttribute('aria-sort', sort !== key ? 'none' : order > 0 ? 'ascending' : 'descending'));
			headers[4].querySelector('strong').textContent = percent(current.cpu);
			headers[5].querySelector('strong').textContent = percent(current.ram);
			headers[5].title = current.rss ? t('ОЗУ процесса (RSS)','Resident memory (RSS)') : t('Виртуальная память по данным LuCI','Virtual memory reported by LuCI');
			const focus = body.contains(document.activeElement) ? document.activeElement.dataset.pid : null;
			const active = rows.find(row => row.id === selected);
			if (!active) selected = null;
			const fragment = document.createDocumentFragment();
			for (const row of rows) {
				const memory = !current.rss ? percent(row.ram) : !Number.isFinite(row.ram) ? '—' :
					row.ram > 0 && row.ram < 1048576 ? number.format(row.ram/1024)+' KiB' : number.format(row.ram/1048576)+' MiB';
				const tr = E('tr', { tabindex:'0', 'data-pid':String(row.pid), 'aria-selected':String(row === active) }, [
					E('td', { title:row.cmd }, [row.name]), E('td', {}, [String(row.pid)]), E('td', {}, [row.owner]),
					E('td', { class:row.state === states.R ? 'dp-active' : '' }, [row.state]),
					metric(percent(row.cpu), row.cpu), metric(memory, current.rss ? row.ram*100/current.total : row.ram)
				]);
				tr.onclick = () => {
					body.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
					selected = selected === row.id ? null : row.id;
					tr.setAttribute('aria-selected', String(!!selected));
					details(selected ? row : null);
				};
				tr.onkeydown = ev => {
					if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tr.click(); }
				};
				fragment.append(tr);
			}
			if (!rows.length) fragment.append(E('tr', {}, [E('td', { colspan:6 }, [t('Нет процессов','No processes')])]));
			body.replaceChildren(fragment);
			if (focus) body.querySelector('[data-pid="'+focus+'"]')?.focus({ preventScroll:true });
			details(active);
		}
		async function refresh() {
			if (busy || confirming || !root.isConnected) return;
			busy = update.disabled = true;
			try {
				current = await sample(current.data);
				message.textContent = '';
				draw();
			} catch {
				message.textContent = t('Не удалось обновить список. Показаны предыдущие данные.','Refresh failed. Showing previous data.');
			} finally {
				busy = update.disabled = false;
			}
		}
		search.addEventListener('input', () => { draw(); scroll.scrollTop = 0; });
		draw();
		poll.add(() => { if (!paused && !document.hidden) return refresh(); }, 5);
		return root;
	},
	handleSave:null, handleSaveApply:null, handleReset:null
});
