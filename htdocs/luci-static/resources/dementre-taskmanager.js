'use strict';
'require baseclass';
'require rpc';
'require fs';
'require ui';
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
const access = rpc.declare({
	object:'session', method:'access', params:['scope','object','function'], expect:{ access:false }
});

function processRow(task, item) {
	const pid = task?.pid ?? Number(item.PID);
	const cmd = String(item?.COMMAND || ''), owner = String(item?.USER || '');
	const name = cmd.startsWith('[') ? cmd : cmd.split(/\s+/)[0].split('/').pop() || task?.name || '—';
	const state = states[item?.STAT?.[0]] || item?.STAT || '—';
	const component = task?.label || '—';
	return {
		id:task?.id || JSON.stringify([pid,cmd,owner]), pid, owner, cmd, name, state, component,
		color:task?.color, kernel:task?.kernel ?? cmd.startsWith('['),
		cpu:task?.cpu ?? parseFloat(item?.['%CPU']), ram:task?.rss,
		keywords:[name,task?.name,pid,owner,cmd,state,component].join(' ').toLowerCase()
	};
}

// Обычная страница LuCI и повторная проверка перед отправкой сигнала.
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
		const row = processRow(tasks.get(pid),item);
		// В BusyBox %MEM — доля виртуальной памяти. Не смешиваем её с RSS.
		if (!tasks.size) row.ram = parseFloat(item['%MEM']);
		rows.push(row);
	}
	return { data, rows, rss:!!tasks.size, total:memory.total,
		cpu:counters.usage(previous?.cpu.cpu, data.cpu.cpu), ram:dm.memoryUsage(memory) };
}

function button(label, fn, cls='btn') {
	return E('button', { type:'button', class:cls, click:fn }, [label]);
}

function create(initial) {
	const embedded = !initial;
	const columns = [
		['name',t('Имя','Name')], ['pid','PID'],
		...(embedded ? [['component',t('Компонент','Component')]] : []),
		['owner',t('Владелец','Owner')], ['state',t('Состояние','Status')],
		['cpu',t('ЦП','CPU')], ['ram',t('Память','Memory')]
	];
	let current = initial, selected = null, sort = 'cpu', order = -1;
	let paused = false, busy = false, confirming = false;
	let canManage = !embedded && L.hasViewPermission();
	const root = E(embedded ? 'section' : 'div', { id:'dm-processes', class:embedded ? 'dm-res-tasks' : 'cbi-section' });
	const count = E('span', { class:'dp-count' });
	const search = E('input', { type:'search', autocomplete:'off',
		placeholder:embedded ? t('Имя, компонент или PID','Name, component or PID') :
			t('Имя, PID или команда','Name, PID or command'),
		'aria-label':t('Поиск процессов','Search processes') });
	const pause = button(t('Пауза','Pause'), () => {
		paused = !paused;
		pause.textContent = paused ? t('Продолжить','Resume') : t('Пауза','Pause');
		if (!paused) refresh();
		if (embedded)
			pause.setAttribute('aria-label',paused ? t('Продолжить обновление списка','Resume process list') : t('Пауза списка процессов','Pause process list'));
	});
	const update = button(t('Обновить','Refresh'), () => refresh());
	if (embedded) {
		pause.setAttribute('aria-label',t('Пауза списка процессов','Pause process list'));
		update.setAttribute('aria-label',t('Обновить список процессов','Refresh process list'));
	}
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
		E(embedded ? 'h3' : 'h2', {}, [embedded ? t('Нагрузка на роутер','Router load') : t('Процессы','Processes'), count]), search, pause, update
	]), message, scroll, E('div', { class:'dp-detail' }, [summary, actions]));

	if (embedded)
		root.querySelector('.dp-detail').append(E('a',{class:'dp-link',hidden:true,href:L.url('admin','status','processes')},[t('Все процессы →','All processes →')]));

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
				if (!check.rows.some(item => item.id === row.id && !item.kernel &&
					item.cmd === row.cmd && item.owner === row.owner))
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
	let shownDetails;
	function details(row) {
		// При смене показаний оставляем фокус на выбранном действии.
		const key = row ? JSON.stringify([row.id,row.name,row.component,row.cmd,row.owner,row.state,row.kernel,canManage]) : null;
		if (shownDetails === key) return;
		shownDetails = key;
		actions.replaceChildren();
		if (!row) {
			summary.textContent = t('Выберите процесс, чтобы увидеть команду и действия.','Select a process for its command and actions.');
			return;
		}
		summary.replaceChildren(E('strong', {}, [[row.name,'PID '+row.pid,embedded && row.component,row.owner,row.state].filter(Boolean).join(' · ')]),
			E('div', {}, [row.cmd]));
		if (canManage && row.cmd && row.pid > 1 && !row.kernel)
			for (const [signal,label] of signals)
				actions.append(button(label, () => confirmSignal(row, signal, label), signal === 1 ? 'btn' : 'btn cbi-button-negative'));
	}
	function metric(value, heat) {
		const cell = E('td', { class:'dp-metric' }, [value]);
		if (Number.isFinite(heat)) cell.style.setProperty('--heat', (5 + Math.min(34, 4*Math.sqrt(Math.max(0,heat)))) + '%');
		return cell;
	}
	function draw() {
		if (!current) return;
		const query = search.value.trim().toLowerCase();
		const exactPid = embedded && /^\d+$/.test(query);
		const rows = current.rows.filter(row => exactPid ?
			String(row.pid) === query : row.keywords.includes(query));
		rows.sort((a,b) => {
			const x = a[sort], y = b[sort];
			const diff = typeof x === 'string' ? x.localeCompare(y) : (Number.isFinite(x)?x:-1)-(Number.isFinite(y)?y:-1);
			return diff*order || a.pid-b.pid;
		});
		count.textContent = query ? rows.length+' / '+current.rows.length : String(rows.length);
		columns.forEach(([key],i) => headers[i].setAttribute('aria-sort', sort !== key ? 'none' : order > 0 ? 'ascending' : 'descending'));
		headers.at(-2).querySelector('strong').textContent = percent(current.cpu);
		headers.at(-1).querySelector('strong').textContent = percent(current.ram);
		headers.at(-1).title = current.rss ? t('ОЗУ процесса (RSS)','Resident memory (RSS)') : t('Виртуальная память по данным LuCI','Virtual memory reported by LuCI');
		const focus = body.contains(document.activeElement) ? document.activeElement.dataset.pid : null;
		const active = rows.find(row => row.id === selected);
		if (!active) selected = null;
		const fragment = document.createDocumentFragment();
		for (const row of rows) {
			const memory = !current.rss ? percent(row.ram) : !Number.isFinite(row.ram) ? '—' :
				row.ram > 0 && row.ram < 1048576 ? number.format(row.ram/1024)+' KiB' : number.format(row.ram/1048576)+' MiB';
			const tr = E('tr', { tabindex:'0', 'data-pid':String(row.pid), 'aria-selected':String(row === active) }, [
				E('td', { title:row.cmd || row.name }, embedded ?
					[row.name,E('small',{class:'dp-sub',style:'--group:'+row.color},[row.component])] : [row.name]),
				E('td', {}, [String(row.pid)]),
				...(embedded ? [E('td', { class:'dp-component', title:row.component }, [
					E('span', {style:'--group:' + row.color}, [row.component])
				])] : []),
				E('td', { class:'dp-owner' }, [row.owner || '—']),
				E('td', { class:'dp-state' + (row.state === states.R ? ' dp-active' : '') }, [row.state]),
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
		if (!rows.length) fragment.append(E('tr', {}, [E('td', { colspan:columns.length }, [t('Нет процессов','No processes')])]));
		body.replaceChildren(fragment);
		if (focus) body.querySelector('[data-pid="'+focus+'"]')?.focus({ preventScroll:true });
		details(active);
	}

	// На странице мониторинга переиспользуем уже полученные счётчики.
	// Дополнительные поля LuCI привязываем к PID и времени запуска, чтобы
	// новый процесс не унаследовал команду старого при повторной выдаче PID.
	let metadata = new Map(), latest, pending = false, nextList = 0, canRead;
	function displaySnapshot() {
		const { data, entries, memory, cpu } = latest;
		current = { data, cpu, ram:dm.memoryUsage(memory), total:memory.total, rss:true,
			rows:entries.map(task => processRow(task,metadata.get(task.id))) };
		draw();
	}
	async function readMetadata() {
		pending = true;
		nextList = performance.now() + 5000;
		const entries = latest.entries;
		try {
			if (canRead == null) {
				const [read, exec, signal] = await Promise.all([
					access('ubus','luci','getProcessList'), access('ubus','file','exec'), access('file','/bin/kill','exec')
				]);
				canRead = read;
				canManage = read && exec && signal;
			}
			root.querySelector('.dp-link').hidden = !canRead;
			if (!canRead || root.hidden || document.hidden) return;
			const byPid = new Map((await list()).map(item => [Number(item.PID),item]));
			metadata = new Map(entries.map(task => [task.id,byPid.get(task.pid)]));
			message.textContent = '';
		} catch {
			metadata.clear();
			message.textContent = t('Команды и владельцы временно недоступны.','Commands and owners are temporarily unavailable.');
		} finally {
			pending = false;
		}
	}
	async function feed(data, entries, memory, cpu, manual=false) {
		if (root.hidden || confirming || (!manual && (paused || busy))) return;
		latest = {data,entries,memory,cpu};
		displaySnapshot();
		if (canRead === false || pending || (!manual && performance.now() < nextList)) return;
		await readMetadata();
		if (root.isConnected && !root.hidden && !confirming && (!paused || manual)) displaySnapshot();
	}
	async function refresh(manual=true) {
		if (busy || confirming || !root.isConnected || root.hidden || (!manual && paused)) return;
		busy = update.disabled = true;
		try {
			if (embedded) {
				const [raw,sys] = await Promise.all([dm.telemetry('resources'),info()]);
				if (!raw) throw new Error();
				const data = counters.snapshot(raw);
				await feed(data,counters.processes(data,current?.data),sys.memory || {},
					counters.usage(current?.data.cpu.cpu,data.cpu.cpu),true);
			} else {
				current = await sample(current.data);
				message.textContent = '';
				draw();
			}
		} catch {
			message.textContent = t('Не удалось обновить список. Показаны предыдущие данные.','Refresh failed. Showing previous data.');
		} finally {
			busy = update.disabled = false;
		}
	}
	search.addEventListener('input', () => { draw(); scroll.scrollTop = 0; });
	draw();
	return { root, feed, refresh };
}

return baseclass.extend({ create, sample });
