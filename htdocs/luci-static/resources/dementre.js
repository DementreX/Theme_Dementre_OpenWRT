'use strict';
'require baseclass';
'require poll';
'require rpc';
'require fs';
'require ui';
'require dementre-counters as counters';

const systemInfo = rpc.declare({ object: 'system', method: 'info', expect: { '': {} } });
const boardInfo = rpc.declare({ object: 'system', method: 'board', expect: { '': {} } });
const interfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { interface: [] } });
const stats = rpc.declare({
	object: 'luci', method: 'getRealtimeStats',
	params: ['mode', 'device'], expect: { result: [] }
});

// Поля luci-bwc по порядку — время Unix, принятые байты и пакеты, переданные байты и пакеты.
function rates(rows) {
	const points = [];
	for (let i = 1; i < rows.length; i++) {
		const a = rows[i - 1], b = rows[i], dt = b[0] - a[0];
		const rx = b[1] - a[1], tx = b[3] - a[3];
		if (dt <= 0 || dt > 5 || rx < 0 || tx < 0) {
			points.length = 0;
			continue;
		}
		points.push([b[0], rx * 8 / dt / 1e6, tx * 8 / dt / 1e6]);
	}
	return points;
}

function duration(seconds) {
	if (!Number.isFinite(seconds)) return '—';
	return Math.floor(seconds/86400) + ' д ' + Math.floor(seconds/3600%24) + ' ч ' + Math.floor(seconds/60%60) + ' мин';
}

function number(value) {
	return value == null ? '—' : value.toLocaleString('ru-RU', { maximumFractionDigits: value < 0.1 ? 3 : 2, minimumFractionDigits: 1 });
}

// В конфигурациях с LTE, PPPoE, мостом или несколькими провайдерами
// имя wan само по себе не определяет основной интерфейс.
function preferredInterface(devices) {
	const active = devices.filter(d => d.up && (d.l3_device || d.device));
	let best, metric = Infinity;
	for (const dev of active) {
		for (const route of dev.route || []) {
			if (route.mask !== 0 || !['0.0.0.0', '::'].includes(route.target)) continue;
			if (route.table != null && ![254, '254', 'main'].includes(route.table)) continue;
			const cost = Number(route.metric ?? dev.metric ?? 0);
			if (cost < metric || (cost === metric && dev.interface === 'wan')) {
				best = dev;
				metric = cost;
			}
		}
	}
	return best || active.find(d => d.interface === 'wan') || active[0] ||
		devices.find(d => d.up) || devices[0];
}

function interfaceAddress(item) {
	const v4 = item?.['ipv4-address']?.[0]?.address;
	const v6 = item?.['ipv6-address']?.[0]?.address ||
		item?.['ipv6-prefix-assignment']?.find(p => p['local-address']?.address)?.['local-address'].address;
	return v4 ? ['IPv4', v4] : v6 ? ['IPv6', v6] : ['IP', null];
}

function memoryUsage({ total, free }) {
	// Повторяем формулу и порядок вычислений строки «Занято» в LuCI.
	if (!Number.isFinite(total) || !Number.isFinite(free) || free <= 0 || free > total) return null;
	return Math.floor((100 / total) * (total - free));
}

function draw(canvas, data, series, grid) {
	const kind = document.documentElement.dataset.dmCharts || 'theme';
	const width = canvas.clientWidth, height = canvas.clientHeight;
	if (!width || !height) return;
	const ratio = window.devicePixelRatio || 1;
	canvas.width = width * ratio;
	canvas.height = height * ratio;
	const c = canvas.getContext('2d');
	c.scale(ratio, ratio);
	if (data.length < 2) return;
	const left = grid ? 48 : 0, right = width - (grid ? 12 : 0);
	const top = grid ? 12 : 2, bottom = height - (grid ? 28 : 2);
	const end = data[data.length - 1][0];
	const span = grid ? 60 : Math.max(1, end - data[0][0]);
	const peak = Math.max(.001, ...series.map(([idx]) => Math.max(...data.map(p => p[idx]))));
	const step = Math.pow(10, Math.floor(Math.log10(peak)));
	const max = grid ? Math.ceil(peak / step * 2) * step / 2 : peak;
	const x = time => right - (end - time) / span * (right - left);
	const y = value => bottom - value / max * (bottom - top);
	if (grid) {
		c.font = '12px system-ui';
		const css = getComputedStyle(canvas);
		c.fillStyle = css.getPropertyValue('--muted').trim();
		c.strokeStyle = css.getPropertyValue('--line').trim();
		for (let i = 0; i <= 4; i++) {
			const v = max * i / 4;
			c.textAlign = 'right';
			c.fillText(String(+v.toPrecision(3)).replace('.', ','), left - 10, y(v) + 4, left - 12);
			c.beginPath();
			c.moveTo(left, y(v));
			c.lineTo(right, y(v));
			c.stroke();
			const sec = i * 15;
			c.textAlign = i === 0 ? 'right' : 'center';
			c.fillText(sec ? '−' + sec + ' с' : 'сейчас', x(end - sec), height - 4);
		}
	}
	c.beginPath();
	c.rect(left, 0, right - left, bottom + 1);
	c.clip();
	for (const [idx, color] of series) {
		c.beginPath();
		let previous;
		for (const row of data) {
			if (kind === 'steps' && previous != null) c.lineTo(x(row[0]), previous);
			previous = y(row[idx]);
			c.lineTo(x(row[0]), previous);
		}
		if (kind === 'contrast') c.setLineDash(idx === 2 ? [7, 4] : []);
		c.lineWidth = kind === 'contrast' ? 3.2 : grid ? 2.4 : 1.7;
		c.lineJoin = 'round';
		c.strokeStyle = color;
		c.stroke();
		if (kind !== 'theme' && kind !== 'area') continue;
		c.lineTo(right, bottom);
		c.lineTo(x(data[0][0]), bottom);
		const fill = c.createLinearGradient(0, top, 0, bottom);
		fill.addColorStop(0, color);
		fill.addColorStop(1, 'transparent');
		c.globalAlpha = kind === 'area' ? .55 : .275;
		c.fillStyle = fill;
		c.fill();
		c.globalAlpha = 1;
	}
}

const hints = rpc.declare({ object: 'luci-rpc', method: 'getHostHints', expect: { '': {} } });
const leases = rpc.declare({ object: 'luci-rpc', method: 'getDHCPLeases', expect: { '': {} } });
const radios = rpc.declare({ object: 'luci-rpc', method: 'getWirelessDevices', expect: { '': {} } });
const stations = rpc.declare({ object: 'iwinfo', method: 'assoclist', params: ['device'], expect: { results: [] } });

function telemetry(action) {
	return L.resolveDefault(fs.exec_direct('/usr/libexec/dementre-monitor', [action], 'text'), '');
}

function sensor(raw) {
	let other = null;
	for (const line of (raw || '').split('\n')) {
		const match = /^(-?\d+) (.+)$/.exec(line);
		if (!match) continue;
		const value = Number(match[1]) / 1000;
		if (value < -40 || value > 150) continue;
		const reading = { value, name: match[2] };
		if (/cpu|soc|package|coretemp|tctl/i.test(reading.name)) return reading;
		other ||= reading;
	}
	return other;
}

function recordTemperature(samples, reading, now) {
	const last = samples.at(-1);
	// Не соединяем разные датчики и замеры после паузы.
	if (!reading || last && (last.name !== reading.name || now - last.time > 25000))
		samples.length = 0;
	if (!reading) return;
	if (samples.length && now - last.time < 1000) samples.pop();
	samples.push({ ...reading, time: now });
	while (samples[0].time < now - 300000 || samples.length > 21) samples.shift();
}

function drawTemperature(canvas, samples) {
	const w = canvas.clientWidth, h = canvas.clientHeight;
	if (!w || !h || !samples.length) return;
	const scale = window.devicePixelRatio || 1;
	canvas.width = w * scale;
	canvas.height = h * scale;
	const ctx = canvas.getContext('2d');
	ctx.scale(scale, scale);
	const values = samples.map(s => s.value);
	const low = Math.min(...values), high = Math.max(...values);
	const center = (high + low) / 2;
	const span = Math.max(4, high - low);
	const duration = samples.at(-1).time - samples[0].time;
	const color = getComputedStyle(canvas).getPropertyValue('--tone').trim();
	const kind = document.documentElement.dataset.dmCharts || 'theme';
	let x, y;
	ctx.beginPath();
	for (const point of samples) {
		x = duration ? 4 + (w - 8) * (point.time - samples[0].time) / duration : w - 4;
		if (kind === 'steps' && y != null) ctx.lineTo(x, y);
		y = h / 2 - (point.value - center) * (h - 8) / span;
		ctx.lineTo(x, y);
	}
	ctx.strokeStyle = color;
	ctx.lineWidth = kind === 'contrast' ? 3.2 : 2;
	ctx.lineJoin = 'round';
	ctx.stroke();
	if (duration && (kind === 'theme' || kind === 'area')) {
		ctx.lineTo(x, h);
		ctx.lineTo(4, h);
		const fill = ctx.createLinearGradient(0, 0, 0, h);
		fill.addColorStop(0, color);
		fill.addColorStop(1, 'transparent');
		ctx.globalAlpha = kind === 'area' ? .55 : .3;
		ctx.fillStyle = fill;
		ctx.fill();
		ctx.globalAlpha = 1;
	}
	ctx.beginPath();
	ctx.arc(x, y, 3, 0, 2 * Math.PI);
	ctx.fillStyle = color;
	ctx.fill();
}

function temperature(card) {
	const chart = card.querySelector('canvas');
	const samples = [];
	new ResizeObserver(() => drawTemperature(chart, samples)).observe(chart);
	const text = card.querySelector('strong');
	const label = card.querySelector('small');
	let busy = false;
	return async function() {
		if (busy || card.hidden || document.hidden) return;
		busy = true;
		try {
			const reading = sensor(await telemetry('temperature'));
			text.textContent = reading ? reading.value.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' °C' : '—';
			recordTemperature(samples, reading, performance.now());
			chart.hidden = !reading;
			drawTemperature(chart, samples);
			label.textContent = reading ? counters.describeSensor(reading.name).label : 'Нет данных датчика';
			label.title = reading?.name || '';
		} finally { busy = false; }
	};
}

function normalizeIP(ip) {
	if (typeof ip !== 'string') return null;
	const [addr, bits] = ip.split('/');
	if (bits && bits !== (addr.includes(':') ? '128' : '32')) return null;
	if (!addr.includes(':')) return addr;
	try { return new URL('http://[' + addr + ']/').hostname.slice(1, -1); }
	catch { return null; }
}

function evidence(entries, raw, add) {
	const own = new Set(), ports = new Map(), failed = new Set();
	const lines = (raw || '').trim().split('\n').map(line => line.split(' '));
	for (const [type, key, dev, value, state] of lines) {
		if (!key) continue;
		if (type === 'own') own.add(key.toUpperCase());
		if (type === 'port') ports.set(key + '/' + dev, value);
		if (type !== 'neighbor') continue;
		const ip = normalizeIP(key);
		if (state === 'FAILED') failed.add(ip);
		const mac = value.toUpperCase();
		if (!entries.has(mac) && !/^(br-lan([.]|$)|lan\d+)/.test(dev)) continue;
		add(mac, { ipaddr: ip });
		const item = entries.get(mac);
		if (!item) continue;
		if (state === 'REACHABLE') item.reachable = true;
		if (['STALE', 'DELAY', 'PROBE'].includes(state)) item.cached = true;
		if (/^lan\d+$/.test(dev)) item.port = dev;
	}
	for (const [type, key, bridge, port, age] of lines) {
		if (type !== 'fdb') continue;
		const mac = key.toUpperCase();
		if (!entries.has(mac) && bridge === 'br-lan') add(mac, {});
		const item = entries.get(mac);
		if (!item || (item.age != null && item.age <= Number(age))) continue;
		item.port = ports.get(bridge + '/' + port);
		item.age = Number(age);
	}
	for (const mac of own) entries.delete(mac);
	for (const item of entries.values()) {
		item.active = !!(item.ap || item.reachable || item.age <= 30);
		const unreachable = item.addresses.size && [...item.addresses].every(ip => failed.has(ip));
		item.state = item.ap ? 'Wi-Fi' : item.active ? 'Активно' :
			item.age != null ? 'Недавняя активность' : unreachable ? 'Нет ответа ARP/NDP' :
			item.cached ? 'В кэше соседей' : 'Статус неизвестен';
		item.tone = item.active ? 'online' : item.age != null ? 'recent' : unreachable ? 'failed' : 'unknown';
	}
}

// Одна карточка на MAC. Аренда DHCP и подсказка имени не подтверждают присутствие.
function clients(hosts, dhcp, wifi, raw) {
	const entries = new Map();
	function add(address, info, ap) {
		const mac = String(address || '').toUpperCase();
		if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac) || mac === '00:00:00:00:00:00') return;
		const item = entries.get(mac) || { mac, addresses: new Set() };
		item.name ||= info.hostname || info.name;
		for (const key of ['ipaddr', 'ipaddrs', 'ipv4', 'ip6addr', 'ip6addrs', 'ipv6'])
			for (const ip of [].concat(info[key] || []))
				if (normalizeIP(ip)) item.addresses.add(normalizeIP(ip));
		if (ap) {
			item.ap = ap;
			item.signal = info.signal;
			item.rx = info.rx?.rate;
			item.tx = info.tx?.rate;
		}
		entries.set(mac, item);
	}
	for (const lease of [...(dhcp?.dhcp_leases || []), ...(dhcp?.dhcp6_leases || [])])
		add(lease.macaddr, lease);
	for (const [mac, info] of Object.entries(hosts || {})) add(mac, info);
	for (const { ap, list } of wifi)
		for (const station of list || []) add(station.mac, station, ap);
	evidence(entries, raw, add);
	return Array.from(entries.values()).sort((a, b) => String(a.name || a.mac).localeCompare(b.name || b.mac));
}

function node(tag, name, text) {
	const el = document.createElement(tag);
	el.className = name;
	if (text != null) el.textContent = text;
	return el;
}

function button(label, action) {
	const el = node('button', 'btn', label);
	el.type = 'button';
	el.addEventListener('click', action);
	return el;
}

function homeMap(card, count) {
	const tree = card.querySelector('.dm-tree');
	const status = card.querySelector('small');
	const refresh = card.querySelector('button');
	const activeOnly = card.querySelector('input');
	const filterKey = 'dementre.active.' + L.env.scriptname;
	try { activeOnly.checked = localStorage.getItem(filterKey) === '1'; } catch { /* Фильтр выключен. */ }
	activeOnly.addEventListener('change', () => {
		try { localStorage.setItem(filterKey, activeOnly.checked ? '1' : '0'); } catch { /* Только в этой вкладке. */ }
		update(true);
	});
	let busy = false, last = 0;
	function branch(title, items, opened) {
		const group = node('div', 'dm-branch');
		group.append(node('h3', '', title + ' · ' + items.length));
		for (const item of items) {
			const row = node('details', 'dm-client');
			row.dataset.mac = item.mac;
			row.dataset.state = item.tone;
			row.open = opened.has(item.mac);
			const summary = node('summary', '');
			summary.append(node('b', '', item.name || item.mac),
				node('span', '', item.state + (item.port && !item.ap ? ' · ' + item.port : '') + (item.addresses.size ? ' · ' + [...item.addresses][0] : '')));
			row.append(summary);
			const fields = node('dl', '');
			function field(key, value) {
				fields.append(node('dt', '', key), node('dd', '', value));
			}
			field('MAC', item.mac);
			if (item.addresses.size) field('IP', [...item.addresses].join(', '));
			if (item.ap) {
				field('Wi-Fi', item.ap);
				if (Number.isFinite(item.signal)) field('Сигнал', item.signal + ' дБм');
				for (const [label, rate] of [['RX', item.rx], ['TX', item.tx]])
					if (rate > 0) field(label + ' канала', number(rate / 1000) + ' Мбит/с');
			} else {
				field('Статус', item.state);
				if (item.port) field('Через порт', item.port);
			}
			if (item.age != null) field('Кадр на мосту', item.age + ' с назад');
			row.append(fields);
			group.append(row);
		}
		return group;
	}
	async function update(force = false) {
		if (busy || (card.hidden && count.closest('article').hidden) || document.hidden || (!force && Date.now() - last < 30000)) return;
		busy = refresh.disabled = true;
		status.textContent = 'Обновляем список устройств…';
		try {
			const [hosts, dhcp, devices, raw] = await Promise.all([card.hidden ? Promise.resolve({}) : hints(), card.hidden ? Promise.resolve({}) : leases(), radios(), card.hidden ? Promise.resolve(null) : telemetry('network')].map(p => L.resolveDefault(p, null)));
			const tasks = [];
			for (const radio of Object.values(devices || {})) {
				for (const iface of radio.interfaces || []) {
					if (!iface.ifname || (iface.config?.mode || 'ap') !== 'ap') continue;
					const ap = iface.config?.ssid || iface.ifname;
					tasks.push(L.resolveDefault(stations(iface.ifname), null).then(list => ({ ap, list })));
				}
			}
			const wifi = await Promise.all(tasks);
			const items = clients(hosts, dhcp, wifi, raw).filter(item => !activeOnly.checked || item.active);
			const opened = new Set(Array.from(tree.querySelectorAll('details[open]'), el => el.dataset.mac));
			const linked = items.filter(item => item.ap);
			count.textContent = !devices || !tasks.length || wifi.some(entry => !entry.list) ? '—' : String(linked.length);
			const lan = items.filter(item => !item.ap && item.active);
			const known = items.filter(item => !item.active);
			tree.replaceChildren();
			if (linked.length) tree.append(branch('Wi-Fi сейчас', linked, opened));
			if (lan.length) tree.append(branch('Активны в сети', lan, opened));
			if (known.length) tree.append(branch('Другие известные устройства', known, opened));
			const partial = !raw || !devices || !hosts || !dhcp || wifi.some(entry => !entry.list);
			status.textContent = (partial ? 'Часть данных недоступна. ' : '') +
				(items.length ? 'Активность по Wi-Fi, ARP/NDP и кадрам моста за последние 30 с.' : activeOnly.checked ? 'Активные устройства не обнаружены.' : 'Нет данных о клиентах.');
		} catch {
			count.textContent = '—';
			status.textContent = 'Не удалось обновить карту сети.';
		} finally {
			last = Date.now();
			busy = refresh.disabled = false;
		}
	}
	refresh.addEventListener('click', () => update(true));
	return update;
}

function pingStats(raw) {
	const loss = /(\d+(?:\.\d+)?)% packet loss/.exec(raw);
	const avg = /(?:round-trip|rtt).*?=\s*[\d.]+\/([\d.]+)\//.exec(raw);
	return loss ? [avg ? number(+avg[1]) + ' мс' : '—', loss[1] + ' %'] : null;
}

function statusRows(card, rows) {
	const list = card.querySelector('.dm-readings');
	list.replaceChildren();
	if (!rows.length) list.textContent = 'Нет данных';
	for (const [title, value, state] of rows) {
		const row = node('div', '');
		row.append(node('span', '', title), node('span', state || '', value));
		list.append(row);
	}
}

function validHost(host) {
	if (typeof host !== 'string' || !host || host.length > 253) return false;
	if (host.includes(':')) {
		if (!/^[\da-f:]+$/i.test(host)) return false;
		try { return !!new URL('http://[' + host + ']/').hostname; } catch { return false; }
	}
	if (/^[\d.]+$/.test(host))
		return host.split('.').length === 4 && host.split('.').every(n => /^(0|[1-9]\d{0,2})$/.test(n) && +n <= 255);
	return host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
}

function pingTargets(card) {
	const select = card.querySelector('select'), input = card.querySelector('input');
	const key = 'dementre.targets.' + L.env.scriptname;
	const presets = new Map([['1.1.1.1', 'Cloudflare'], ['8.8.8.8', 'Google'], ['77.88.8.8', 'Яндекс'], ['9.9.9.9', 'Quad9']]);
	let custom = [], current = '1.1.1.1';
	try {
		const saved = JSON.parse(localStorage.getItem(key));
		if (Array.isArray(saved?.custom)) custom = [...new Set(saved.custom.filter(h => validHost(h) && !presets.has(h)))];
		if (presets.has(saved?.current) || custom.includes(saved?.current)) current = saved.current;
	} catch { /* Используем исходные адреса. */ }
	const remove = card.querySelector('.dm-remove');
	function render() {
		select.replaceChildren();
		for (const [ip, title] of presets) select.add(new Option(title + ' · ' + ip, ip));
		for (const host of custom) select.add(new Option(host, host));
		select.add(new Option('Добавить свой адрес…', ''));
		select.value = current;
		input.hidden = !!current;
		remove.hidden = !custom.includes(current);
		card.querySelector('.dm-readings').replaceChildren();
		card.querySelector('time').textContent = '';
		if (!current) return input.focus();
		try { localStorage.setItem(key, JSON.stringify({ custom, current })); }
		catch { /* Выбор действует до обновления страницы. */ }
	}
	select.onchange = () => { current = select.value; render(); };
	remove.onclick = () => {
		custom = custom.filter(host => host !== current);
		current = '1.1.1.1';
		render();
	};
	input.oninput = () => input.setCustomValidity('');
	render();
	return () => {
		if (current) return current;
		const host = input.value.trim().toLowerCase();
		if (!validHost(host)) {
			input.setCustomValidity('Введите IPv4, IPv6 или домен без протокола и порта.');
			input.reportValidity();
			return null;
		}
		if (!presets.has(host) && !custom.includes(host)) custom.push(host);
		current = host;
		input.value = '';
		render();
		return current;
	};
}

async function externalRows() {
	const [v4, v6] = await Promise.all(['external4', 'external6'].map(async action => {
		try {
			const data = JSON.parse(await telemetry(action));
			if (data?.success && validHost(data.ip) && (action === 'external4' ? /^[\d.]+$/.test(data.ip) : data.ip.includes(':'))) return data;
		} catch { /* Семейство адресов может быть недоступно. */ }
	}));
	if (!v4 && !v6) throw new Error();
	const rows = [['IPv4', v4?.ip || 'Нет данных'], ['IPv6', v6?.ip || 'Нет данных']];
	for (const [label, get] of [['Провайдер', x => x?.connection?.isp], ['Страна', x => x?.country]]) {
		const a = get(v4), b = get(v6);
		if (v4 && v6 && a !== b) rows.push([label + ' IPv4', a || '—'], [label + ' IPv6', b || '—']);
		else rows.push([label, a || b || '—']);
	}
	return rows;
}

function diagnostics(find) {
	const quality = find('quality'), external = find('external'), services = find('services');
	const key = 'dementre.services.' + L.env.scriptname;
	let selected = ['dnsmasq', 'dropbear', 'uhttpd'], states = new Map(), busy = false;
	try {
		const saved = JSON.parse(localStorage.getItem(key));
		if (Array.isArray(saved)) selected = saved.filter(s => typeof s === 'string');
	} catch { /* Используем исходный список. */ }
	function serviceStatus(name) {
		const state = states.get(name);
		return state === 'running' ? [name, 'Работает', 'dm-good'] :
			state === 'stopped' ? [name, 'Остановлена', 'dm-off'] : [name, 'Нет данных'];
	}
	function showServices() {
		statusRows(services, selected.map(serviceStatus));
		if (!selected.length) services.querySelector('.dm-readings').textContent = 'Выберите службы';
	}
	services.querySelector('button').onclick = () => {
		const draft = new Set(selected);
		const picker = node('div', 'dm-service-picker');
		const search = node('input', '');
		search.type = 'search';
		search.placeholder = 'Поиск по названию';
		search.setAttribute('aria-label', 'Поиск службы');
		const filters = node('div', 'dm-service-filters');
		const list = node('div', 'dm-service-list');
		const empty = node('p', '');
		empty.setAttribute('role', 'status');
		let onlySelected = false;
		const all = button('Все', () => filter(false));
		const chosen = button('', () => filter(true));
		filters.append(all, chosen);
		const rows = [];
		function updateList() {
			const query = search.value.trim().toLowerCase();
			let count = 0;
			for (const [name, row] of rows) {
				row.hidden = (onlySelected && !draft.has(name)) || !name.toLowerCase().includes(query);
				if (!row.hidden) count++;
			}
			chosen.textContent = 'Выбрано · ' + draft.size;
			all.setAttribute('aria-pressed', String(!onlySelected));
			chosen.setAttribute('aria-pressed', String(onlySelected));
			empty.textContent = count ? '' : onlySelected && !draft.size ? 'Нет выбранных служб' : 'Ничего не найдено';
			empty.hidden = count > 0;
		}
		function filter(value) {
			onlySelected = value;
			updateList();
			list.scrollTop = 0;
		}
		search.oninput = () => filter(onlySelected);
		// Выбранные службы идут первыми. При нажатии строки не меняют порядок.
		const names = [...new Set([...selected, ...[...states.keys()].sort()])];
		for (const name of names) {
			const row = node('label', '');
			const box = node('input', '');
			box.type = 'checkbox';
			box.checked = draft.has(name);
			box.onchange = () => {
				if (box.checked) draft.add(name);
				else draft.delete(name);
				updateList();
			};
			const [, status, color] = serviceStatus(name);
			row.append(box, node('span', '', name), node('small', color || '', status));
			rows.push([name, row]);
			list.append(row);
		}
		list.append(empty);
		filter(false);
		const actions = node('div', 'dm-menu-actions');
		const save = button('Сохранить', () => {
			selected = [...draft];
			ui.hideModal();
			showServices();
			try { localStorage.setItem(key, JSON.stringify(selected)); }
			catch { ui.addNotification(null, node('p', '', 'Выбор действует до обновления страницы.')); }
		});
		save.classList.add('cbi-button-apply');
		actions.append(button('Отмена', () => ui.hideModal()), save);
		picker.append(search, filters, list, actions);
		ui.showModal('Службы на панели', [picker]);
	};
	const getTarget = pingTargets(quality);
	for (const card of [quality, external]) {
		const run = card.querySelector('button');
		const controls = card.querySelectorAll('button, select, input');
		run.onclick = async () => {
			const host = card === quality ? getTarget() : null;
			if (card === quality && !host) return;
			controls.forEach(el => el.disabled = true);
			card.querySelector('time').textContent = '';
			const list = card.querySelector('.dm-readings');
			list.textContent = 'Проверка…';
			try {
				if (card === quality) {
					const reply = await fs.exec(host.includes(':') ? '/bin/ping6' : '/bin/ping', ['-c', '5', '-W', '2', '-w', '8', host]);
					const result = pingStats(reply.stdout || '');
					if (!result) throw new Error();
					statusRows(card, [['Задержка', result[0]], ['Потери', result[1]]]);
				} else {
					statusRows(card, await externalRows());
				}
				card.querySelector('time').textContent = 'Проверено в ' + new Date().toLocaleTimeString('ru-RU');
			} catch {
				list.textContent = 'Не удалось получить данные';
				card.querySelector('time').textContent = '';
			} finally { controls.forEach(el => el.disabled = false); }
		};
	}
	return async function() {
		if (document.hidden || busy) return;
		busy = true;
		try {
			const ports = find('ports');
			if (!ports.hidden) {
				const rows = (await telemetry('ports')).trim().split('\n').filter(line => line.split(' ')[1] === 'up').map(line => {
					const [name, , speed] = line.split(' ');
					return [name, +speed > 0 ? speed + ' Мбит/с' : 'Подключён', 'dm-good'];
				});
				statusRows(ports, rows);
			}
			if (!services.hidden) {
				states = new Map();
				for (const line of (await telemetry('services')).split('\n')) {
					const [state, name] = line.split(' ');
					if (name) states.set(name, state);
				}
				showServices();
			}
		} finally { busy = false; }
	};
}

const widgets = { rx: 'Приём', tx: 'Передача', load: 'Нагрузка за 1 мин', ram: 'Память',
	traffic: 'Сетевой трафик', model: 'Устройство', map: 'Карта домашней сети',
	storage: 'Хранилище', wifi: 'Клиенты Wi-Fi', temp: 'Температура роутера',
	quality: 'Качество связи', external: 'Внешний IP', connections: 'Подключения', ports: 'Порты LAN/WAN', services: 'Службы' };

function layout(saved) {
	const ids = Object.keys(widgets);
	const valid = list => Array.isArray(list) ? list.filter(id => ids.includes(id)) : [];
	return { order: [...new Set([...valid(saved?.order), ...ids])], hidden: valid(saved?.hidden ?? ['storage', 'wifi']) };
}

function customize(panel, repaint) {
	const key = 'dementre.dashboard.' + L.env.scriptname;
	const cards = new Map(Object.keys(widgets).map(id => [id, panel.querySelector('#dm-' + id).closest('article')]));
	const container = panel.querySelector('.dm-layout');
	let state = layout();
	try { state = layout(JSON.parse(localStorage.getItem(key))); } catch { /* Используем исходный порядок. */ }
	function apply() {
		for (const id of state.order) {
			const card = cards.get(id);
			card.hidden = state.hidden.includes(id);
			container.append(card);
		}
		repaint();
	}
	apply();
	panel.querySelector('#dm-customize').addEventListener('click', () => {
		let draft = layout(state);
		const list = node('div', 'dm-widget-list');
		function render() {
			list.replaceChildren();
			draft.order.forEach((id, index) => {
				const row = node('div', 'dm-widget-row');
				const label = node('label', '');
				const box = node('input', '');
				box.type = 'checkbox';
				box.checked = !draft.hidden.includes(id);
				box.onchange = () => {
					draft.hidden = draft.hidden.filter(item => item !== id);
					if (!box.checked) draft.hidden.push(id);
				};
				label.append(box, document.createTextNode(widgets[id]));
				row.append(label);
				for (const step of [-1, 1]) {
					const move = button(step < 0 ? '↑' : '↓', () => {
						draft.order.splice(index, 1);
						draft.order.splice(index + step, 0, id);
						render();
					});
					move.disabled = !draft.order[index + step];
					move.setAttribute('aria-label', widgets[id] + (step < 0 ? ' вверх' : ' вниз'));
					row.append(move);
				}
				list.append(row);
			});
		}
		render();
		const actions = node('div', 'dm-menu-actions');
		const save = button('Сохранить', () => {
			state = draft;
			ui.hideModal();
			apply();
			try { localStorage.setItem(key, JSON.stringify(state)); }
			catch { ui.addNotification(null, node('p', '', 'Настройки действуют до обновления страницы.')); }
		});
		save.classList.add('cbi-button-apply');
		actions.append(button('Сбросить', () => { draft = layout(); render(); }), button('Отмена', () => ui.hideModal()), save);
		ui.showModal('Виджеты', [node('p', '', 'Выберите карточки и измените их порядок стрелками. Раскладка сохранится в этом браузере.'), list, actions]);
	});
}

function mount() {
	const view = document.querySelector('#maincontent #view');
	if (!view || document.getElementById('dm-panel')) return;
	const panel = document.createElement('section');
	panel.id = 'dm-panel';
	panel.innerHTML = `
		<div class="dm-title"><h1>Обзор сети</h1><select aria-label="Интерфейс"></select><button type="button" class="btn" id="dm-customize">Виджеты</button></div>
		<div class="dm-layout">
			<article class="dm-metric dm-rx-card"><label>Приём</label><strong id="dm-rx"></strong> Мбит/с<canvas id="dm-in"></canvas></article>
			<article class="dm-metric dm-tx-card"><label>Передача</label><strong id="dm-tx"></strong> Мбит/с<canvas id="dm-out"></canvas></article>
			<article class="dm-metric dm-load-card"><label>Нагрузка за 1 мин</label><strong id="dm-load"></strong><canvas id="dm-avg"></canvas></article>
			<article class="dm-metric dm-ram-card"><label>Память</label><strong id="dm-ram"></strong><div class="dm-track"><div></div></div></article>

			<article class="dm-plot"><h2>Сетевой трафик</h2>
				<div class="dm-legend"><span>Приём</span><span>Передача</span>Мбит/с</div>
				<div class="dm-chart"><canvas id="dm-traffic" aria-label="Трафик за минуту"></canvas><div id="dm-empty"></div></div>
			</article>
			<article class="dm-board"><h2 id="dm-model">Устройство</h2><div class="dm-router"></div>
				<dl><dt>Прошивка</dt><dd id="dm-release"></dd>
				<dt>Время работы</dt><dd id="dm-uptime"></dd>
				<dt id="dm-family">IP</dt><dd id="dm-ip"></dd></dl>
			</article>
			<article class="dm-metric"><label>Хранилище</label><strong id="dm-storage">—</strong><div class="dm-track"><div></div></div></article>
			<article class="dm-metric"><label>Клиенты Wi-Fi</label><strong id="dm-wifi">—</strong><div>Сейчас на точках доступа</div></article>
			<article class="dm-metric dm-temp"><label>Температура</label><strong id="dm-temp">—</strong><canvas hidden role="img" aria-label="Температура за последние 5 минут, °C"></canvas><small>Проверка датчика…</small></article>
			<article id="dm-quality" class="dm-status">
				<div class="dm-map-head"><h2>Качество связи</h2><button type="button" class="btn">Проверить</button></div>
				<small>Трафик · <b id="dm-link"></b></small>
				<p id="dm-rate"></p>
				<div class="dm-target">
					<select aria-label="Адрес проверки"></select>
					<button type="button" class="btn dm-remove" hidden>Удалить</button>
					<input type="text" maxlength="253" aria-label="Свой адрес" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="IP или домен" hidden>
				</div>
				<small>5 запросов по маршруту роутера</small>
				<div class="dm-readings" role="status"></div><time></time>
			</article>
			<article id="dm-external" class="dm-status">
				<div class="dm-map-head"><h2>Внешний IP</h2><button type="button" class="btn">Узнать</button></div>
				<small>По кнопке роутер запросит на ipwho.is данные IPv4 и IPv6, провайдера и страну.</small>
				<div class="dm-readings" role="status"></div><time></time>
			</article>
			<article id="dm-connections" class="dm-status"><h2>Подключения</h2><div class="dm-readings"></div></article>
			<article id="dm-ports" class="dm-status"><h2>Порты LAN/WAN</h2><div class="dm-readings"></div></article>
			<article id="dm-services" class="dm-status">
				<div class="dm-map-head"><h2>Службы</h2><button type="button" class="btn">Выбрать</button></div>
				<div class="dm-readings"></div>
			</article>
			<article id="dm-map">
				<div class="dm-map-head"><h2>Карта домашней сети</h2><button class="btn" type="button" aria-label="Обновить карту">Обновить</button></div>
				<label class="dm-active-only"><input type="checkbox">Только активные устройства</label>
				<div class="dm-hub" id="dm-hub">Роутер</div>
				<div class="dm-tree"></div><small role="status"></small>
			</article>
		</div>`;
	const title = document.querySelector('#maincontent > h2[name="content"]');
	if (title) title.textContent = 'Сведения о системе';
	view.parentNode.insertBefore(panel, title || view);

	const find = name => panel.querySelector('#dm-' + name);
	const set = (key, value) => { find(key).textContent = value || '—'; };
	const picker = panel.querySelector('select');
	let traffic = [], loads = [], devices = [], epoch = 0, selected = null;
	function paint() {
		const tone = id => getComputedStyle(find(id)).getPropertyValue('--tone').trim();
		const down = [1, tone('in')], up = [2, tone('out')];
		draw(find('traffic'), traffic, [down, up], true);
		draw(find('in'), traffic, [down]);
		draw(find('out'), traffic, [up]);
		draw(find('avg'), loads, [[1, tone('avg')]]);
	}
	document.addEventListener('dm-palette', paint);
	new ResizeObserver(paint).observe(panel.querySelector('.dm-chart'));

	async function refreshTraffic() {
		const ticket = ++epoch;
		const item = devices.find(d => d.interface === picker.value);
		const [family, address] = interfaceAddress(item);
		set('family', family);
		set('ip', address);
		const dev = item?.l3_device || item?.device;
		const rows = dev && item.up ? await L.resolveDefault(stats('interface', dev), []) : [];
		if (ticket !== epoch) return;
		traffic = rates(rows);
		const last = traffic[traffic.length - 1];
		if (document.getElementById('dm-side')?.dataset.flows === '1')
			document.dispatchEvent(new CustomEvent('dm-traffic',{detail:[last?.[1],last?.[2]]}));
		set('link', item?.interface);
		set('rate', last ? '↓ ' + number(last[1]) + '   ↑ ' + number(last[2]) + ' Мбит/с' : '—');
		set('rx', number(last?.[1]));
		set('tx', number(last?.[2]));
		find('empty').textContent = traffic.length >= 2 ? '' : !item ? 'Нет данных об интерфейсах' :
			!item.up ? 'Интерфейс отключён' : 'Недостаточно данных о трафике';
		paint();
	}

	async function update() {
		const [info, dump, history] = await Promise.all([
			L.resolveDefault(systemInfo(), {}), L.resolveDefault(interfaces(), []),
			L.resolveDefault(stats('load'), [])
		]);
		loads = history;
		set('load', number(info.load?.[0] == null ? null : info.load[0] / 65536));
		set('uptime', duration(info.uptime));
		const mem = info.memory || {};
		const used = memoryUsage(mem);
		set('ram', used == null ? null : used + ' %');
		find('ram').nextElementSibling.firstElementChild.style.width = (used || 0) + '%';
		const disk = info.root;
		const percent = disk?.total > 0 && disk.used >= 0 && disk.used <= disk.total
			? Math.floor(100 / disk.total * disk.used) : null;
		set('storage', percent == null ? null : percent + ' %');
		find('storage').nextElementSibling.firstElementChild.style.width = (percent || 0) + '%';
		devices = dump.filter(d => d.interface && d.interface !== 'loopback');
		if (!find('connections').hidden) statusRows(find('connections'), devices.filter(d => d.up && !d.pending).map(d => {
			const address = interfaceAddress(d)[1];
			return [d.interface, 'Подключено' + (address ? ' · ' + address : ''), 'dm-good'];
		}));
		const names = devices.map(d => d.interface);
		if (JSON.stringify(names) !== JSON.stringify(Array.from(picker.options, o => o.value)))
			picker.replaceChildren(...names.map(name => new Option(name, name)));
		// Переоцениваем маршрут при смене состояния без изменения списка имён.
		// Ручной выбор остаётся в силе даже при временной остановке интерфейса.
		const current = devices.find(d => d.interface === selected) || preferredInterface(devices);
		picker.value = current?.interface || '';
		picker.disabled = !names.length;
		return refreshTraffic();
	}

	picker.addEventListener('change', () => {
		selected = picker.value;
		refreshTraffic();
	});
	L.resolveDefault(boardInfo(), {}).then(board => {
		set('model', board.model || board.board_name || board.hostname || board.system);
		set('hub', board.hostname || board.model || 'Роутер');
		set('release', [board.release?.distribution, board.release?.version].filter(Boolean).join(' '));
	});
	const refreshStatus = diagnostics(find);
	poll.add(refreshStatus, 15);
	const refreshTemp = temperature(find('temp').closest('article'));
	poll.add(refreshTemp, 15);
	const refreshMap = homeMap(find('map'), find('wifi'));
	customize(panel, () => {
		paint();
		refreshTemp();
		refreshStatus();
		refreshMap(true);
	});
	poll.add(() => refreshMap(), 30);
	update().then(() => poll.add(update, 3));
}

return baseclass.extend({ mount, memoryUsage, preferredInterface, telemetry, sensor, duration });
