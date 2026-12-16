'use strict';
'require view';
'require rpc';
'require poll';
'require dementre as dm';

const info = rpc.declare({ object: 'system', method: 'info', expect: { '': {} } });
const board = rpc.declare({ object: 'system', method: 'board', expect: { '': {} } });
const interfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { interface: [] } });
const format = (n, digits = 1) => Number.isFinite(n)
	? n.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '—';

function snapshot(raw) {
	const data = { cpu: {}, net: {}, sensor: dm.sensor(raw) };
	for (const line of raw.split('\n')) {
		const [key, ...fields] = line.trim().split(/\s+/);
		if (/^cpu\d*$/.test(key) && fields.length === 8) {
			const ticks = fields.map(Number);
			data.cpu[key] = [ticks.reduce((a,b) => a+b, 0), ticks[3]+ticks[4]];
		}
		if (key === 'net') data.net[fields[0]] = fields.slice(1).map(Number);
		if (['time','count','max'].includes(key)) data[key] = Number(fields[0]);
	}
	return data;
}

// Процент занятости вычисляется по разности двух замеров, без простоя и ожидания ввода-вывода.
function usage(a, b) {
	if (!a || !b) return null;
	const total = b[0]-a[0], idle = b[1]-a[1];
	return total > 0 && idle >= 0 && idle <= total ? 100*(total-idle)/total : null;
}

function speed(a, b, dev, index) {
	const dt = b.time - a?.time;
	const delta = b.net[dev]?.[index] - a?.net[dev]?.[index];
	return dt > 0 && dt < 10 && delta >= 0 ? delta * 8 / dt / 1e6 : null;
}

function plot(svg, rows, keys, range, now, fixed) {
	const points = rows.flatMap(row => keys.map(k => row[k])).filter(Number.isFinite);
	const low = Math.min(0,...points);
	const peak = fixed || Math.max(.01,...points) * 1.1;
	const lines = keys.map((key, index) => {
		const path = document.createElementNS(svg.namespaceURI, 'path');
		let d = '', last = 0;
		for (const row of rows) {
			if (!Number.isFinite(row[key])) { last = 0; continue; }
			const x = 400 * (1 - (now-row.t)/range);
			const y = 93 - (row[key]-low) / (peak-low) * 87;
			d += (last && row.t-last < 10000 ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
			last = row.t;
		}
		path.setAttribute('d', d);
		path.setAttribute('class', index ? 'dm-res-out' : 'dm-res-in');
		return path;
	});
	svg.replaceChildren(...lines);
	return points.length ? format(low,2) + ' – ' + format(peak,2) : '';
}

return view.extend({
	load() { return L.resolveDefault(board(), {}); },
	render(device) {
		const root = E('div', { id: 'dm-resources' });
		const state = E('span'), runtime = E('span'), picker = E('select', { 'aria-label':'Сетевой интерфейс' });
		const period = E('select', { 'aria-label':'Период графиков' }, [1,5,15].map(n => E('option', { value:String(n) }, [n + ' мин'])));
		period.value = '1';
		const pause = E('button', { type:'button', class:'btn' }, ['Пауза']);
		const grid = E('div', { class:'dm-res-grid' });
		root.append(E('section', { class:'dm-res-head' }, [
			E('div', {}, [E('h2', {}, ['Мониторинг ресурсов']), E('strong', {}, [device.model || device.hostname || 'OpenWrt']), runtime]),
			E('div', { class:'dm-res-tools' }, [period, pause]), state
		]), grid);
		const cards = {};
		function card(key, title, unit, fixed, keys = [key]) {
			const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			svg.setAttribute('viewBox','0 0 400 100');
			svg.setAttribute('preserveAspectRatio','none');
			svg.setAttribute('aria-hidden','true');
			const value = E('strong'), detail = E('small'), scale = E('span'), start = E('span');
			const node = E('section', { class:'dm-res-card dm-res-' + key }, [
				E('h3', {}, [title]), value, detail, svg,
				E('div', { class:'dm-res-axis' }, [start, scale, E('span', {}, ['сейчас'])])
			]);
			grid.append(node);
			cards[key] = { node, value, detail, unit, fixed, keys, svg, scale, start };
		}
		card('cpu','Процессор','%',100);
		card('ram','Оперативная память','%',100);
		card('temp','Температура','°C');
		card('load','Средняя нагрузка за 1 минуту','');
		card('count','Отслеживаемые соединения','');
		card('rx','Сетевой трафик','Мбит/с',null,['rx','tx']);
		cards.rx.node.querySelector('h3').after(picker);
		const cores = E('div', { class:'dm-res-cores' });
		cards.cpu.detail.after(cores);
		const storage = E('section', { class:'dm-res-storage' });
		root.append(storage);
		let rows = [], previous, paused = false, busy = false, selected, epoch = 0;
		function draw() {
			const now = rows.at(-1)?.t;
			if (!now) return;
			const range = Number(period.value)*60000;
			const visible = rows.filter(r => now-r.t <= range);
			for (const [key,c] of Object.entries(cards)) {
				const latest = visible.at(-1);
				const peak = plot(c.svg,visible,c.keys,range,now,c.fixed);
				c.start.textContent = '−' + period.value + ' мин';
				c.scale.textContent = peak ? peak + ' ' + c.unit : 'Нет замеров';
				c.value.textContent = Number.isFinite(latest[key]) ? format(latest[key],2) + ' ' + c.unit : '—';
				if (key === 'rx') c.value.replaceChildren(E('span', {}, ['↓ '+format(latest.rx,3)]),
					E('span', { class:'dm-res-out' }, ['↑ '+format(latest.tx,3)]));
			}
		}
		function disk(label, used, total, factor) {
			if (!(total > 0 && used >= 0 && used <= total)) return;
			storage.append(E('div', {}, [E('strong', {}, [label]),
				E('span', {}, [format(used/factor)+' / '+format(total/factor)+' МиБ']),
				E('progress', { max:String(total), value:String(used), 'aria-label':label })]));
		}
		async function refresh() {
			if (paused || busy || document.hidden) return;
			busy = true;
			const ticket = epoch;
			try {
				const [sys, devices, raw] = await Promise.all([L.resolveDefault(info(),{}),
					L.resolveDefault(interfaces(),[]), dm.telemetry('resources')]);
				if (ticket !== epoch) return;
				const data = snapshot(raw), mem = sys.memory || {}, t = Date.now();
				if (previous && data.time <= previous.time) rows = [];
				if (!rows.length || t-rows.at(-1).t > 10000) previous = null;
				const devicesUp = devices.filter(d => d.up && d.interface !== 'loopback' && (d.l3_device || d.device));
				const names = devicesUp.map(d => d.interface);
				if (JSON.stringify(names) !== JSON.stringify(Array.from(picker.options,o=>o.value)))
					picker.replaceChildren(...names.map(n=>new Option(n,n)));
				const active = devicesUp.find(d=>d.interface===selected) || dm.preferredInterface(devicesUp);
				picker.value = active?.interface || '';
				picker.disabled = !active;
				const dev = active?.l3_device || active?.device;
				if (dev !== previous?.dev) for (const r of rows) r.rx = r.tx = null;
				data.dev = dev;
				const row = { t, cpu:usage(previous?.cpu.cpu,data.cpu.cpu), ram:dm.memoryUsage(mem),
					temp:data.sensor?.value, load:sys.load?.[0]/65536, count:data.count,
					rx:speed(previous,data,dev,0), tx:speed(previous,data,dev,1) };
				rows.push(row);
				rows = rows.filter(r=>t-r.t<=900000).slice(-305);
				cores.replaceChildren();
				for (const key of Object.keys(data.cpu).filter(k=>k!=='cpu')) {
					const percent = usage(previous?.cpu[key], data.cpu[key]);
					cores.append(E('span', {}, ['Ядро '+(Number(key.slice(3))+1)+' · '+format(percent,0)+' %']));
				}
				cards.cpu.detail.textContent = row.cpu == null ? (data.cpu.cpu ? 'Ожидание второго замера' : 'Нет данных') : 'Все ядра';
				cards.ram.detail.textContent = 'Занято '+format((mem.total-mem.free)/1048576)+' из '+format(mem.total/1048576)+' МиБ';
				cards.temp.detail.textContent = data.sensor?.name || 'Датчик недоступен';
				cards.load.detail.textContent = 'За 5 и 15 мин · '+format(sys.load?.[1]/65536,2)+' / '+format(sys.load?.[2]/65536,2);
				cards.count.detail.textContent = data.max ? 'Лимит · '+format(data.max) : 'Лимит недоступен';
				cards.rx.detail.textContent = dev ? 'Приём / передача · Мбит/с' : 'Нет активных интерфейсов';
				storage.replaceChildren();
				disk('Хранилище',sys.root?.used,sys.root?.total,1024);
				disk('Временное хранилище',sys.tmp?.used,sys.tmp?.total,1024);
				disk('Подкачка',sys.swap?.total-sys.swap?.free,sys.swap?.total,1048576);
				storage.hidden = !storage.children.length;
				runtime.textContent = ' · Время работы '+dm.duration(sys.uptime);
				state.textContent = (!raw || !sys.memory ? 'Часть данных недоступна' : 'Обновлено')+' · '+new Date(t).toLocaleTimeString('ru-RU')+' · каждые 3 с';
				previous = data;
				draw();
			} finally { busy = false; }
		}
		period.onchange = draw;
		picker.onchange = () => { selected = picker.value; refresh(); };
		pause.onclick = () => {
			paused = !paused;
			epoch++;
			pause.textContent = paused ? 'Продолжить' : 'Пауза';
			picker.disabled = paused;
			state.textContent = paused ? 'Обновление приостановлено' : 'Обновление…';
			if (!paused) refresh();
		};
		poll.add(refresh,3);
		refresh();
		return root;
	},
	handleSaveApply:null, handleSave:null, handleReset:null
});
