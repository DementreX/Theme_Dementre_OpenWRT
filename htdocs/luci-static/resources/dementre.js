'use strict';
'require baseclass';
'require poll';
'require rpc';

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

function memoryUsage(mem) {
	// Если ядро не сообщает MemAvailable, используем оценку штатной страницы LuCI.
	const available = mem.available ?? (mem.free + mem.buffered);
	if (!(mem.total > 0) || !Number.isFinite(available)) return null;
	return Math.min(100, Math.max(0, Math.round(100 * (1 - available / mem.total))));
}

function draw(canvas, data, series, grid) {
	const width = canvas.clientWidth, height = canvas.clientHeight;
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
		const light = document.documentElement.dataset.darkmode === 'false';
		c.fillStyle = light ? '#425673' : '#91a0b7';
		c.strokeStyle = light ? '#90a5bb70' : '#29364a';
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
		for (const row of data) c.lineTo(x(row[0]), y(row[idx]));
		c.lineWidth = grid ? 2.4 : 1.7;
		c.lineJoin = 'round';
		c.strokeStyle = color;
		c.stroke();
		c.lineTo(right, bottom);
		c.lineTo(x(data[0][0]), bottom);
		const fill = c.createLinearGradient(0, top, 0, bottom);
		fill.addColorStop(0, color + '46');
		fill.addColorStop(1, color + '02');
		c.fillStyle = fill;
		c.fill();
	}
}

function mount() {
	const view = document.querySelector('#maincontent #view');
	if (!view || document.getElementById('dm-panel')) return;
	const panel = document.createElement('section');
	panel.id = 'dm-panel';
	panel.innerHTML = `
		<div class="dm-title"><h1>Обзор сети</h1><select aria-label="Интерфейс"></select></div>
		<div class="dm-metrics">
			<article><label>Приём</label><strong id="dm-rx"></strong> Мбит/с<canvas id="dm-in"></canvas></article>
			<article><label>Передача</label><strong id="dm-tx"></strong> Мбит/с<canvas id="dm-out"></canvas></article>
			<article><label>Нагрузка за 1 мин</label><strong id="dm-load"></strong><canvas id="dm-avg"></canvas></article>
			<article><label>Память</label><strong id="dm-ram"></strong><div class="dm-track"><div></div></div></article>
		</div>
		<div class="dm-panels">
			<article><h2>Сетевой трафик</h2>
				<div class="dm-legend"><span>Приём</span><span>Передача</span>Мбит/с</div>
				<div class="dm-chart"><canvas id="dm-traffic" aria-label="Трафик за минуту"></canvas><div id="dm-empty"></div></div>
			</article>
			<article><h2 id="dm-model">Устройство</h2><div class="dm-router"></div>
				<dl><dt>Прошивка</dt><dd id="dm-release"></dd>
				<dt>Время работы</dt><dd id="dm-uptime"></dd>
				<dt id="dm-family">IP</dt><dd id="dm-ip"></dd></dl>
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
		const light = document.documentElement.dataset.darkmode === 'false';
		const down = [1, light ? '#007561' : '#40e3bb'], up = [2, light ? '#6540ce' : '#998aff'];
		draw(find('traffic'), traffic, [down, up], true);
		draw(find('in'), traffic, [down]);
		draw(find('out'), traffic, [up]);
		draw(find('avg'), loads, [[1, light ? '#1a629f' : '#75baff']]);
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
		set('ram', used == null ? null : (mem.available == null ? '≈ ' : '') + used + ' %');
		panel.querySelector('.dm-track div').style.width = (used || 0) + '%';
		devices = dump.filter(d => d.interface && d.interface !== 'loopback');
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
		set('release', [board.release?.distribution, board.release?.version].filter(Boolean).join(' '));
	});
	update().then(() => poll.add(update, 3));
}

return baseclass.extend({ mount });
