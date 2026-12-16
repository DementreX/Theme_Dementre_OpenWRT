'use strict';
'require view';
'require rpc';
'require dementre as dm';

const info = rpc.declare({ object: 'system', method: 'info', expect: { '': {} } });
const board = rpc.declare({ object: 'system', method: 'board', expect: { '': {} } });
const interfaces = rpc.declare({ object: 'network.interface', method: 'dump', expect: { interface: [] } });
const format = (n, digits = 1) => Number.isFinite(n)
	? n.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '—';

const leases = rpc.declare({ object:'luci-rpc', method:'getDHCPLeases', expect:{ '':{} } });
const groups = [
	[/^dnsmasq/, 'DNS (dnsmasq)', '#17b6cd'],
	[/^(uhttpd|rpcd|luci|ucode)/, 'Панель и LuCI', '#a47af3'],
	[/^(tg-ws-proxy|tgws)/, 'TG WS Proxy', '#f69545'],
	[/^steer/, 'Steer', '#2ba7ea'],
	[/^(hostapd|wpad|wpa_supplicant)/, 'Wi-Fi', '#d469a6'],
	[/^(zapret|nfqws|tpws)/, 'Zapret', '#bf77ef'],
	[/^(sing-box|xray|mihomo|vless)/, 'Прокси', '#66c399'],
	[/^(ubus|procd|netifd|odhcp|dropbear|logd|cron|ntpd|urngd|watchdog)/, 'OpenWrt', '#94a4bc']
];
const mib = n => format(n/1048576) + ' MiB';
function rate(n) {
	return !Number.isFinite(n) ? '—' : n < 1 ? format(n*1000)+' Kbps' : format(n,2)+' Mbps';
}
// Traffic volume is decimal; memory and storage capacities are binary.
function trafficVolume(bytes) {
	if (!Number.isFinite(bytes) || bytes < 0) return '—';
	return bytes >= 1e9 ? format(bytes/1e9,2)+' GB' : format(bytes/1e6,2)+' MB';
}
function storageCapacity(used,total,factor,binaryGiB=true) {
	const gib = binaryGiB && total/factor >= 1024;
	const divisor = factor*(gib?1024:1);
	return format(used/divisor,2)+' / '+format(total/divisor,2)+(gib?' GiB':' MiB');
}

function processes(data, previous) {
	const ticks = data.cpu.cpu?.[0] - previous?.cpu.cpu?.[0];
	return [...data.tasks.values()].map(task => {
		const last = previous?.tasks.get(task.id);
		const delta = task.ticks - last?.ticks;
		const cpu = ticks > 0 && delta >= 0 ? Math.min(100, 100*delta/ticks) : null;
		const group = task.kernel ? [null,'Ядро Linux','#71839c'] :
			groups.find(([pattern])=>pattern.test(task.name)) || [null,'Прочие','#7bb19c'];
		return { ...task, cpu, label:group[1], color:group[2] };
	});
}

function details(root) {
	const block = (title, cls) => {
		const node = E('section',{class:cls},[E('h3',{},[title])]);
		root.append(node);
		return node;
	};
	const memory = block('Использование RAM','dm-res-memory');
	const chart = E('div',{class:'dm-res-bar'}), legend = E('div',{class:'dm-res-legend'});
	const zram = E('div',{class:'dm-res-zram'});
	memory.append(E('small',{},['Оценка по RSS. Общие библиотеки могут учитываться в нескольких процессах.']),chart,legend,zram);
	const tasks = block('Нагрузка на роутер','dm-res-tasks');
	const buttons = E('div',{class:'dm-res-tools'}), list = E('div',{class:'dm-res-list'});
	const count = E('span');
	tasks.append(buttons,list,E('div',{class:'dm-res-foot'},[count,E('a',{class:'btn',href:L.url('admin','status','processes')},['Все процессы →'])]));
	const sensors = block('Температура','dm-res-sensors');
	const gauges = E('div');
	sensors.append(gauges);
	let sort = 'cpu', entries = [];
	function renderList() {
		const rows = entries.slice().sort((a,b)=>(b[sort]??-1)-(a[sort]??-1) || b.rss-a.rss);
		count.textContent = 'Всего процессов · '+rows.length;
		list.replaceChildren(E('div',{},['Программа','Компонент','ЦП','Память'].map(text=>E('b',{},[text]))));
		for (const item of rows.slice(0,10)) {
			list.append(E('div',{},[
				E('span',{title:'PID '+item.id.split(':')[0]},[item.name]),
				E('span',{class:'dm-res-badge',style:'--group:'+item.color},[item.label]),
				E('span',{},[item.cpu == null ? '—' : format(item.cpu)+' %']),
				E('span',{},[mib(item.rss)])
			]));
		}
		for (const btn of buttons.children) btn.setAttribute('aria-pressed',String(btn.value===sort));
	}
	for (const [id,label] of [['cpu','По процессору'],['rss','По памяти']]) {
		const button = E('button',{type:'button',class:'btn',value:id},[label]);
		button.onclick = () => { sort=id; renderList(); };
		buttons.append(button);
	}
	function meter(label, value, percent) {
		const bar = E('div',{class:'dm-res-meter'});
		bar.append(E('div',{},[E('span',{},[label]),E('strong',{},[value])]),
			E('div',{class:'dm-res-track'},[E('i',{style:'width:'+Math.min(100,Math.max(0,percent))+'%;--scale:'+(10000/Math.max(1,percent))+'%'})]));
		return bar;
	}
	return (data, previous, mem) => {
		entries = processes(data,previous);
		renderList();
		const sums = new Map();
		let sum = 0;
		for (const item of entries) {
			if (!item.rss) continue;
			const bucket = sums.get(item.label) || { ...item, rss:0 };
			bucket.rss += item.rss;
			sums.set(item.label,bucket);
			sum += item.rss;
		}
		const parts = [...sums.values()].sort((a,b)=>b.rss-a.rss);
		const used = mem.total-mem.free;
		if (used>sum) parts.push({label:'Ядро, буферы и прочая память',rss:used-sum,color:'#69758b'});
		if (mem.free>=0) parts.push({label:'Свободно',rss:mem.free,color:'#475569'});
		chart.replaceChildren();
		legend.replaceChildren();
		for (const part of parts) {
			const label = part.label+' · '+mib(part.rss);
			chart.append(E('i',{title:label,style:'background:'+part.color+';flex:'+part.rss+' 1 0'}));
			legend.append(E('span',{},[E('i',{style:'background:'+part.color}),label]));
		}
		zram.replaceChildren();
		const [size,original,compressed,physical] = data.zram;
		if (size) {
			zram.append(meter('ZRAM · сжатая подкачка',mib(original)+' из '+mib(size),100*original/size));
			const stats = E('div',{class:'dm-res-zstats'});
			for (const [label,value] of [['Без сжатия',mib(original)],['Сжато',mib(compressed)],
				['Сжатие',compressed ? format(original/compressed)+'×' : '—'],['Занимает в памяти',mib(physical)]])
				stats.append(E('div',{},[E('small',{},[label]),E('strong',{},[value])]));
			zram.append(stats);
		}
		gauges.replaceChildren();
		for (const [name,n] of data.temps)
			gauges.append(meter(name,format(n)+' °C',n));
		if (!data.temps.size) gauges.textContent = 'Нет доступных датчиков температуры';
	};
}

function snapshot(raw) {
	const data = { cpu: {}, net: {}, tasks:new Map(), temps:new Map(), zram:[0,0,0,0], sensor: dm.sensor(raw) };
	for (const line of raw.split('\n')) {
		const [key, ...fields] = line.trim().split(/\s+/);
		if (/^cpu\d*$/.test(key) && fields.length === 8) {
			const ticks = fields.map(Number);
			data.cpu[key] = [ticks.reduce((a,b) => a+b, 0), ticks[3]+ticks[4]];
		}
		if (key === 'proc' && fields.length === 6) {
			const [pid,start,ticks,kb,kernel,name] = fields;
			const id = pid+':'+start;
			data.tasks.set(id,{id,name,ticks:Number(ticks),rss:Number(kb)*1024,kernel:kernel==='1'});
		}
		if (key === 'zram' && fields.length === 4)
			data.zram = data.zram.map((n,i)=>n+Number(fields[i]));
		if (/^-?\d+$/.test(key) && fields.length && key>=-40000 && key<=150000) {
			const label = fields.join(' ').replace(/^(cpu|soc)([-_ ]?thermal)?$/i,'Процессор').replace('2.4 GHz','2,4 ГГц').replace(' GHz',' ГГц');
			let name = label, index = 1;
			while (data.temps.has(name) && data.temps.get(name)!==key/1000) name = label+' '+(++index);
			data.temps.set(name,key/1000);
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
		const intervals = { '500':'0,5 сек', '1000':'1 сек', '2000':'2 сек', '3000':'3 сек' };
		const intervalKey = 'dementre.resources.interval.' + L.env.scriptname;
		const interval = E('select', { 'aria-label':'Частота обновления' },
			Object.entries(intervals).map(([value,label])=>E('option',{value},[label])));
		let intervalMs = 3000;
		try {
			const saved = localStorage.getItem(intervalKey);
			if (Object.prototype.hasOwnProperty.call(intervals,saved)) intervalMs = Number(saved);
		} catch { /* Используем 3 секунды. */ }
		interval.value = String(intervalMs);
		const pause = E('button', { type:'button', class:'btn' }, ['Пауза']);
		const grid = E('div', { class:'dm-res-grid' });
		root.append(E('section', { class:'dm-res-head' }, [
			E('div', {}, [E('h2', {}, ['Мониторинг ресурсов']), E('strong', {}, [device.model || device.hostname || 'OpenWrt']), runtime]),
			E('div', { class:'dm-res-tools' }, [E('label',{class:'dm-res-interval'},[E('span',{},['Обновление']),interval]),period, pause]), state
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
		card('temp','Температура CPU','°C');
		card('load','Средняя нагрузка за 1 минуту','');
		card('count','Отслеживаемые соединения','');
		card('rx','Сеть','Mbps',null,['rx','tx']);
		cards.rx.node.querySelector('h3').after(picker);
		const volume = E('small',{'aria-label':'Объём трафика по счётчикам интерфейса'},['Трафик · ↓ — / ↑ —']);
		cards.rx.detail.after(volume);
		const cores = E('div', { class:'dm-res-cores' });
		cards.cpu.detail.after(cores);
		const storage = E('section', { class:'dm-res-storage' });
		root.append(storage);
		const more = E('div',{class:'dm-res-more'});
		root.append(more);
		const updateDetails = details(more);
		const limit = E('progress',{'aria-label':'Заполнение таблицы соединений'});
		cards.count.detail.after(limit);
		const dhcp = E('small');
		limit.after(dhcp);
		let leaseTime = 0;
		let rows = [], previous, paused = false, busy = false, selected, epoch = 0;
		let timer = null, stopped = false, immediate = false, lastStarted = 0;
		// Network counters have their own lightweight 250 ms sampling loop.
		const networkInterval = 250;
		let networkRows = [], networkPrevious = null, networkDevice, networkDevices = [];
		let networkTimer = null, networkBusy = false, networkEpoch = 0, networkStarted = 0;
		function cancelNetwork() {
			if (networkTimer !== null) clearTimeout(networkTimer);
			networkTimer = null; networkEpoch++; networkPrevious = null;
		}
		function scheduleNetwork(now = false) {
			if (networkTimer !== null) clearTimeout(networkTimer);
			networkTimer = null;
			if (stopped || paused || document.hidden || !networkDevice || networkBusy) return;
			networkTimer = setTimeout(() => {
				networkTimer = null;
				if (!root.isConnected) { dispose(); return; }
				refreshNetwork();
			}, now ? 0 : Math.max(0, networkInterval - (performance.now()-networkStarted)));
		}
		function selectNetwork() {
			const active = networkDevices.find(d=>d.interface===selected) || dm.preferredInterface(networkDevices);
			picker.value = active?.interface || '';
			picker.disabled = paused || !active;
			const dev = active?.l3_device || active?.device;
			if (dev === networkDevice) return;
			cancelNetwork();
			networkDevice = dev;
			networkRows = [];
			cards.rx.value.textContent = '—';
			volume.textContent='Трафик · ↓ — / ↑ —';
			cards.rx.svg.replaceChildren();
			cards.rx.scale.textContent = 'Нет замеров';
			cards.rx.detail.textContent = dev ? 'Приём / передача · '+dev+' · обновление 250 мс' : 'Нет активных интерфейсов';
			scheduleNetwork(true);
		}
		function drawNetwork() {
			const c=cards.rx, now=networkRows.at(-1)?.t;
			if (!now) return;
			const range=Number(period.value)*60000;
			const visible=networkRows.filter(r=>now-r.t<=range);
			const latest=visible.at(-1);
			const peak=plot(c.svg,visible,c.keys,range,now,c.fixed);
			c.start.textContent='−'+period.value+' мин';
			c.scale.textContent=peak?peak+' '+c.unit:'Нет замеров';
			c.value.replaceChildren();
			for (const name of ['rx','tx']) {
				const samples=visible.map(r=>r[name]).filter(Number.isFinite);
				const max=samples.length?Math.max(...samples):null;
				c.value.append(E('span',{class:name==='tx'?'dm-res-out':'dm-res-in'},[
					(name==='tx'?'↑ ':'↓ ')+rate(latest[name]), E('small',{},['пик '+rate(max)])]));
			}
		}
		async function refreshNetwork() {
			if (stopped || paused || document.hidden || networkBusy || !networkDevice) return;
			networkBusy=true; networkStarted=performance.now();
			const ticket=networkEpoch, dev=networkDevice;
			try {
				const raw=await dm.telemetry('traffic');
				if (ticket!==networkEpoch) return;
				const data=snapshot(raw), t=Date.now();
				if (!Number.isFinite(data.time) || data.net[dev]?.length !== 2 || !data.net[dev].every(n=>Number.isFinite(n)&&n>=0)) {
					networkPrevious=null;
					volume.textContent='Трафик · ↓ — / ↑ —';
					cards.rx.detail.textContent='Сетевые счётчики недоступны · '+dev;
					networkRows.push({t,rx:null,tx:null});
				} else {
					if (networkPrevious && data.time < networkPrevious.time) { networkRows=[]; networkPrevious=null; }
					networkRows.push({t,rx:speed(networkPrevious,data,dev,0),tx:speed(networkPrevious,data,dev,1)});
					networkPrevious=data;
					volume.textContent='Всего по интерфейсу · ↓ '+trafficVolume(data.net[dev][0])+' / ↑ '+trafficVolume(data.net[dev][1]);
					cards.rx.detail.textContent='Приём / передача · '+dev+' · обновление 250 мс';
				}
				networkRows=networkRows.filter(r=>t-r.t<=900000).slice(-3605);
				drawNetwork();
			} finally {
				networkBusy=false;
				scheduleNetwork();
			}
		}
		function cancelTimer() {
			if (timer !== null) clearTimeout(timer);
			timer = null;
		}
		function schedule(now = false) {
			cancelTimer();
			if (stopped || paused || document.hidden) return;
			if (busy) { immediate = immediate || now; return; }
			timer = setTimeout(() => {
				timer = null;
				if (!root.isConnected) { dispose(); return; }
				refresh();
			}, now ? 0 : Math.max(0, intervalMs - (performance.now()-lastStarted)));
		}
		function onVisibility() {
			if (document.hidden) { cancelTimer(); cancelNetwork(); epoch++; previous = null; }
			else { schedule(true); scheduleNetwork(true); }
		}
		function onPageHide(event) {
			cancelTimer(); cancelNetwork(); epoch++; previous = null;
			if (!event.persisted) dispose();
		}
		function onPageShow() { schedule(true); scheduleNetwork(true); }
		function dispose() {
			stopped = true; cancelTimer(); cancelNetwork(); epoch++;
			document.removeEventListener('visibilitychange',onVisibility);
			window.removeEventListener('pagehide',onPageHide);
			window.removeEventListener('pageshow',onPageShow);
		}
		document.addEventListener('visibilitychange',onVisibility);
		window.addEventListener('pagehide',onPageHide);
		window.addEventListener('pageshow',onPageShow);
		function draw() {
			const now = rows.at(-1)?.t;
			if (!now) return;
			const range = Number(period.value)*60000;
			const visible = rows.filter(r => now-r.t <= range);
			for (const [key,c] of Object.entries(cards)) {
				if (key === 'rx') continue;
				const latest = visible.at(-1);
				const peak = plot(c.svg,visible,c.keys,range,now,c.fixed);
				c.start.textContent = '−' + period.value + ' мин';
				c.scale.textContent = peak ? peak + ' ' + c.unit : 'Нет замеров';
				c.value.textContent = Number.isFinite(latest[key]) ? format(latest[key],2) + ' ' + c.unit : '—';
			}
		}
		function disk(label, used, total, factor, binaryGiB = true) {
			if (!(total > 0 && used >= 0 && used <= total)) return;
			storage.append(E('div', {}, [E('strong', {}, [label]),
				E('span', {}, [storageCapacity(used,total,factor,binaryGiB)]),
				E('progress', { max:String(total), value:String(used), 'aria-label':label })]));
		}
		async function refresh() {
			if (stopped || paused || busy || document.hidden) return;
			busy = true;
			lastStarted = performance.now();
			const ticket = epoch;
			try {
				const [sys, devices, raw, clients] = await Promise.all([L.resolveDefault(info(),{}),
					L.resolveDefault(interfaces(),[]), dm.telemetry('resources'),
					Date.now()-leaseTime>=30000 ? L.resolveDefault(leases(),{}) : null]);
				if (ticket !== epoch) return;
				const data = snapshot(raw), mem = sys.memory || {}, t = Date.now();
				if (previous && data.time <= previous.time) rows = [];
				if (!rows.length || t-rows.at(-1).t > 10000) previous = null;
				const devicesUp = devices.filter(d => d.up && d.interface !== 'loopback' && (d.l3_device || d.device));
				const names = devicesUp.map(d => d.interface);
				if (JSON.stringify(names) !== JSON.stringify(Array.from(picker.options,o=>o.value)))
					picker.replaceChildren(...devicesUp.map(d=>new Option(d.interface+(d.route?.some(r=>r.mask===0)?' · интернет':''),d.interface)));
				networkDevices = devicesUp;
				selectNetwork();
				const row = { t, cpu:usage(previous?.cpu.cpu,data.cpu.cpu), ram:dm.memoryUsage(mem),
					temp:data.sensor?.value, load:sys.load?.[0]/65536, count:data.count };
				rows.push(row);
				rows = rows.filter(r=>t-r.t<=900000).slice(-1805);
				cores.replaceChildren();
				for (const key of Object.keys(data.cpu).filter(k=>k!=='cpu')) {
					const percent = usage(previous?.cpu[key], data.cpu[key]);
					cores.append(E('span', {}, ['Ядро '+(Number(key.slice(3))+1)+' · '+format(percent,0)+' %']));
				}
				cards.cpu.detail.textContent = row.cpu == null ? (data.cpu.cpu ? 'Ожидание второго замера' : 'Нет данных') : 'Все ядра';
				cards.ram.detail.textContent = 'Занято '+format((mem.total-mem.free)/1048576)+' из '+format(mem.total/1048576)+' MiB';
				cards.temp.detail.textContent = data.sensor?.name || 'Датчик недоступен';
				cards.load.detail.textContent = 'За 5 и 15 мин · '+format(sys.load?.[1]/65536,2)+' / '+format(sys.load?.[2]/65536,2);
				cards.count.detail.textContent = data.max ? 'Из '+format(data.max)+' доступных' : 'Лимит недоступен';
				limit.hidden = !data.max || !Number.isFinite(data.count);
				if (!limit.hidden) { limit.max=data.max; limit.value=data.count; }
				if (clients) {
					const ids = new Set((clients.dhcp_leases || []).filter(l=>l.expires!==0).map(l=>l.macaddr || l.ipaddr).filter(Boolean));
					dhcp.textContent = 'Устройств в сети (DHCPv4) · '+(Array.isArray(clients.dhcp_leases)?ids.size:'—');
					leaseTime = t;
				}
				updateDetails(data,previous,mem);
				storage.replaceChildren();
				disk('Хранилище',sys.root?.used,sys.root?.total,1024);
				disk('Временное хранилище',sys.tmp?.used,sys.tmp?.total,1024);
				disk('Подкачка',sys.swap?.total-sys.swap?.free,sys.swap?.total,1048576,false);
				storage.hidden = !storage.children.length;
				runtime.textContent = ' · Время работы '+dm.duration(sys.uptime);
				state.textContent = (!raw || !sys.memory ? 'Часть данных недоступна' : 'Обновлено')+' · '+new Date(t).toLocaleTimeString('ru-RU')+' · каждые '+intervals[String(intervalMs)];
				previous = data;
				draw();
			} catch (error) {
				if (ticket === epoch) state.textContent = 'Не удалось обновить данные · повтор через '+intervals[String(intervalMs)];
			} finally {
				busy = false;
				const now = immediate; immediate = false;
				schedule(now);
			}
		}
		period.onchange = () => { draw(); drawNetwork(); };
		picker.onchange = () => { selected = picker.value; selectNetwork(); };
		interval.onchange = () => {
			if (!Object.prototype.hasOwnProperty.call(intervals,interval.value)) return;
			intervalMs = Number(interval.value);
			try { localStorage.setItem(intervalKey,interval.value); } catch { /* До закрытия страницы. */ }
			if (!paused) state.textContent = 'Обновление… · каждые '+intervals[interval.value];
			schedule(true);
		};
		pause.onclick = () => {
			paused = !paused;
			epoch++;
			pause.textContent = paused ? 'Продолжить' : 'Пауза';
			picker.disabled = paused;
			state.textContent = paused ? 'Обновление приостановлено' : 'Обновление…';
			if (paused) { cancelTimer(); cancelNetwork(); immediate = false; previous = null; }
			else { schedule(true); scheduleNetwork(true); }
		};
		schedule(true);
		return root;
	},
	handleSaveApply:null, handleSave:null, handleReset:null
});
