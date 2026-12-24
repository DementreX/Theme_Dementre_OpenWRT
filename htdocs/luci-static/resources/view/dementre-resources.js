'use strict';
'require view';
'require rpc';
'require ui';
'require dementre as dm';

const getLayout = rpc.declare({ object:'dementre.layout', method:'get', expect:{ '':{} }, reject:true });
const saveLayout = rpc.declare({ object:'dementre.layout', method:'save', params:['widgets'], expect:{ '':{} }, reject:true });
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
	// Список датчиков живёт всю сессию страницы; значение не является идентификатором.
	const sensorRows = new Map();
	function updateSensors(readings) {
		for (const [id,reading] of readings) {
			if (sensorRows.has(id)) continue;
			const node=meter(reading.label,'—',0);
			node.dataset.sensorId=id;
			node.title=id.startsWith('legacy:')?reading.label:id;
			sensorRows.set(id,{node,label:node.querySelector('span'),base:reading.label,value:node.querySelector('strong'),fill:node.querySelector('.dm-res-track i')});
			if (sensorRows.size===1) gauges.replaceChildren();
			gauges.append(node);
		}
		const names=new Set();
		for (const [id,row] of sensorRows) {
			const reading=readings.get(id);
			if (reading) row.base=reading.label;
			let name=row.base,index=1;
			while (names.has(name)) name=row.base+' '+(++index);
			names.add(name);
			row.label.textContent=name;
			const value=reading?.value;
			const valid=Number.isFinite(value);
			const percent=valid?Math.max(0,Math.min(100,value)):0;
			row.value.textContent=valid?format(value)+' °C':'—';
			row.value.title=valid?'':'Датчик временно недоступен';
			row.fill.style.width=percent+'%';
			row.fill.style.setProperty('--scale',(10000/Math.max(1,percent))+'%');
		}
		if (!sensorRows.size) gauges.textContent='Нет доступных датчиков температуры';
	}
	const search = E('input',{type:'search',class:'dm-res-filter',placeholder:'Имя, компонент или PID',
		'aria-label':'Поиск процессов',autocomplete:'off'});
	buttons.after(search);
	search.oninput = renderList;
	let sort = 'cpu', entries = [];
	function renderList() {
		const query = search.value.trim().toLowerCase();
		const rows = entries.filter(item=>!query || item.id.split(':')[0]===query ||
			item.name.toLowerCase().includes(query) || item.label.toLowerCase().includes(query)).sort((a,b)=>(b[sort]??-1)-(a[sort]??-1) || b.rss-a.rss);
		count.textContent = query ? 'Найдено · '+rows.length+' из '+entries.length : 'Всего процессов · '+rows.length;
		list.replaceChildren(E('div',{},['Программа','Компонент','ЦП','Память'].map(text=>E('b',{},[text]))));
		if (!rows.length) list.append(E('div',{class:'dm-res-none'},[query?'Совпадений нет':'Нет данных']));
		for (const item of rows.slice(0,10)) {
			list.append(E('div',{},[
				E('span',{},[item.name,E('small',{},['PID '+item.id.split(':')[0]])]),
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
		updateSensors(data.temps);
	};
}

function temperatureReadings(raw) {
	const stable=new Map(), legacy=new Map(), occurrences=new Map();
	const normalize=name=>{
		if (/^cpu(?:[-_ ]?thermal|[-_ ]?temp)?$/i.test(name)) return 'CPU';
		if (/^soc(?:[-_ ]?thermal|[-_ ]?temp)?$/i.test(name)) return 'SoC';
		if (/^(?:x86_pkg_temp|cpu-thermal-zone)$/i.test(name)) return 'CPU';
		if (/^(?:coretemp|k10temp|zenpower)(?:\s|$)/i.test(name))
			return name.replace(/^(?:coretemp|k10temp|zenpower)\s*/i,'CPU ').trim();
		return name.trim();
	};
	const parse=value=>{
		if (!/^-?\d+$/.test(value)) return null;
		const n=Number(value)/1000;
		return Number.isFinite(n)&&n>=-40&&n<=150?n:null;
	};
	for (const line of raw.split('\n')) {
		const tagged=/^tempid\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line);
		if (tagged) {
			const [,id,value,label]=tagged;
			stable.set(id,{label:normalize(label),value:parse(value)});
			continue;
		}
		// Совместимость с более ранней серверной частью: отдельная запись на каждое вхождение имени.
		const old=/^(-?\d+)\s+(.+)$/.exec(line);
		if (!old) continue;
		const value=parse(old[1]);
		if (value===null) continue;
		const label=normalize(old[2]), n=(occurrences.get(label)||0)+1;
		occurrences.set(label,n);
		legacy.set('legacy:'+label+':'+n,{label,value});
	}
	return stable.size?stable:legacy;
}

function primaryTemperature(readings) {
	const available=[...readings.values()].filter(r=>Number.isFinite(r.value));
	const cpu=available.find(r=>/^CPU(?:\s|$)/i.test(r.label));
	const soc=available.find(r=>/^SoC(?:\s|$)/i.test(r.label));
	const chosen=cpu||soc;
	return chosen?{name:chosen.label,value:chosen.value}:null;
}
function snapshot(raw) {
	const temps=temperatureReadings(raw);
	const data = { cpu: {}, net: {}, tasks:new Map(), temps, zram:[0,0,0,0], sensor:primaryTemperature(temps) };
	for (const line of raw.split('\n')) {
		const [key, ...fields] = line.trim().split(/\s+/);
		if (/^cpu\d*$/.test(key) && fields.length === 8) {
			const ticks = fields.map(Number);
			data.cpu[key] = [ticks.reduce((a,b) => a+b, 0), ticks[3]+ticks[4], ticks[0]+ticks[1], ticks[2], ticks[5]+ticks[6], ticks[4]];
		}
		if (key === 'proc' && fields.length === 6) {
			const [pid,start,ticks,kb,kernel,name] = fields;
			const id = pid+':'+start;
			data.tasks.set(id,{id,name,ticks:Number(ticks),rss:Number(kb)*1024,kernel:kernel==='1'});
		}
		if (key === 'zram' && fields.length === 4)
			data.zram = data.zram.map((n,i)=>n+Number(fields[i]));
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

// Просмотр сохранённого замера без дополнительных запросов к роутеру.
function inspector(svg, title, keys, unit) {
	const box = E('div', { class:'dm-probe', tabindex:0, role:'group',
		'aria-label':title+' — выберите замер касанием или стрелками' });
	const marker = E('i'), tip = E('output');
	svg.before(box);
	box.append(svg, marker, tip);
	let samples = [], now, range, selected = null;
	function show(row) {
		selected = row?.t ?? null;
		box.classList.toggle('dm-probing', !!row);
		if (!row) { tip.textContent = ''; return; }
		const x = 1 - (now-row.t)/range;
		box.style.setProperty('--pos', (100*x)+'%');
		const values = keys.map(key => {
			if (key === 'rx' || key === 'tx') return (key==='rx'?'↓ ':'↑ ')+rate(row[key]);
			const prefix = keys.length===1 ? '' : {cpu:'CPU ',ram:'RAM ',temp:'Темп. '}[key];
			return prefix + (Number.isFinite(row[key]) ? format(row[key],2)+' '+(unit ?? (key==='temp'?'°C':'%')) : '—');
		});
		const date = new Date(row.t);
		tip.textContent = date.toLocaleTimeString('ru-RU') +
			(keys[0]==='rx' ? ','+String(date.getMilliseconds()).padStart(3,'0') : '') + ' · '+values.join(' · ');
	}
	function point(event) {
		if (!samples.length) return;
		const bounds = box.getBoundingClientRect();
		const target = now - range*(1-(event.clientX-bounds.left)/bounds.width);
		const nearest = samples.reduce((a,b)=>Math.abs(a.t-target)<=Math.abs(b.t-target)?a:b);
		show(nearest);
	}
	box.onpointerdown = point;
	box.onpointermove = event => { if (event.pointerType==='mouse' || event.buttons) point(event); };
	box.onpointerleave = event => { if (event.pointerType==='mouse') show(null); };
	box.onblur = () => show(null);
	box.onkeydown = event => {
		if (event.key==='Escape') { show(null); return; }
		if (!samples.length || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
		event.preventDefault();
		const index = samples.findIndex(r=>r.t===selected);
		const next = event.key==='Home' ? 0 : event.key==='End' || index<0 ? samples.length-1 :
			index+(event.key==='ArrowRight'?1:-1);
		show(samples[Math.max(0,Math.min(samples.length-1,next))]);
	};
	return (visible, time, duration) => {
		samples = visible.filter(row => keys.some(key => Number.isFinite(row[key])));
		now = time;
		range = duration;
		if (selected!==null) show(samples.find(r=>r.t===selected));
	};
}

function summary(rows, key, unit) {
	const values = rows.map(r=>r[key]).filter(Number.isFinite);
	if (!values.length) return '';
	const mean = values.reduce((a,b)=>a+b,0)/values.length;
	return 'Мин. '+format(Math.min(...values),2)+' · Сред. '+format(mean,2)+' · Макс. '+format(Math.max(...values),2)+' '+unit;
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
			d += (last && !row.gap && row.t-last < 10000 ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2);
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
	load() {
		return Promise.all([L.resolveDefault(board(), {}), L.resolveDefault(getLayout(), {})]);
	},
	render([device, layout]) {
		const root = E('div', { id: 'dm-resources' });
		const state = E('span'), runtime = E('span'), picker = E('select', { 'aria-label':'Сетевой интерфейс' });
		const period = E('select', { 'aria-label':'Период графиков' }, [1,5,15].map(n => E('option', { value:String(n) }, [n + ' мин'])));
		const periodKey = 'dementre.resources.period.' + L.env.scriptname;
		try {
			const stored = localStorage.getItem(periodKey);
			if (['1','5','15'].includes(stored)) period.value = stored;
		} catch { /* Используем первый вариант. */ }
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
		const customize = E('button',{type:'button',class:'btn',id:'dm-resource-widgets','aria-haspopup':'dialog'},['Виджеты']);
		const grid = E('div', { class:'dm-res-grid' });
		root.append(E('section', { class:'dm-res-head' }, [
			E('div', {}, [E('h2', {}, ['Мониторинг ресурсов']), E('strong', {}, [device.model || device.hostname || 'OpenWrt']), runtime]),
			E('div', { class:'dm-res-tools' }, [E('label',{class:'dm-res-interval'},[E('span',{},['Обновление']),interval]),E('label',{class:'dm-res-interval'},[E('span',{},['Период']),period]), pause, customize]), state
		]), grid);
		const cards = {};
		const widgetNodes = new Map();
		const register = (id,node) => { node.dataset.dmWidget=id; widgetNodes.set(id,node); return node; };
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
			grid.append(register(key,node));
			const stats = E('div',{class:'dm-res-summary'});
			node.append(stats);
			cards[key] = { inspect:inspector(svg,title,keys,unit), stats, node, value, detail, unit, fixed, keys, svg, scale, start };
		}
		card('cpu','CPU','%',100);
		card('ram','RAM','%',100);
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
		root.append(register('storage',storage));
		const more = E('div',{class:'dm-res-more'});
		root.append(more);
		const updateDetails = details(more);
		for (const [id,cls] of [['memory','memory'],['tasks','tasks'],['sensors','sensors']])
			register(id,more.querySelector('.dm-res-'+cls));

		// Второй набор использует те же замеры, а не отдельный тяжёлый опрос.
		const compact=E('div',{class:'dm-res-compact-grid'});
		grid.before(compact);
		const rings={};
		function ring(id,title,tone) {
			const gauge=E('div',{class:'dm-res-ring','aria-hidden':'true'});
			const number=E('strong',{},['—']);
			gauge.append(number);
			const value=E('strong',{},['—']), note=E('small');
			const node=E('section',{class:'dm-res-ring-card',style:'--ring-tone:'+tone},[
				gauge,E('div',{class:'dm-res-ring-text'},[E('h3',{},[title]),value,note])]);
			compact.append(register(id,node));
			rings[id]={node,gauge,number,value,note};
		}
		ring('ring-cpu','CPU','var(--dm-palette-load,#9584eb)');
		ring('ring-temp','Температура CPU','var(--dm-palette-temp,#e9b64d)');
		ring('ring-ram','RAM','var(--accent)');
		ring('ring-flash','Флеш-память','var(--dm-palette-tx,#37a5ed)');
		function setRing(id,n,text,value,note) {
			const c=rings[id];
			if (c.node.hidden) return;
			c.gauge.style.setProperty('--ring-fill',(Number.isFinite(n)?Math.max(0,Math.min(100,n)):0)+'%');
			c.number.textContent=text;
			c.value.textContent=value;
			c.note.textContent=note;
		}
		const overview=E('div',{class:'dm-res-overview'});
		grid.before(overview);
		const combinedTitle=E('h3',{},['Последняя 1 минута']);
		const combinedSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');
		combinedSvg.setAttribute('viewBox','0 0 400 100');
		combinedSvg.setAttribute('preserveAspectRatio','none');
		combinedSvg.setAttribute('aria-label','Общий график процессора, памяти и температуры CPU');
		combinedSvg.setAttribute('role','img');
		const leftAxis=E('div',{class:'dm-res-y-axis'});
		const rightAxis=E('div',{class:'dm-res-y-axis'});
		const timeAxis=E('div',{class:'dm-res-time-axis'});
		const combined=register('combined',E('section',{class:'dm-res-combined'},[
			combinedTitle,E('div',{class:'dm-res-combined-legend'},[
				E('span',{class:'dm-res-series-cpu'},['CPU']),
				E('span',{class:'dm-res-series-ram'},['Память']),
				E('span',{class:'dm-res-series-temp'},['Температура, °C'])]),
			E('div',{class:'dm-res-chart-grid'},[leftAxis,combinedSvg,rightAxis]),timeAxis]));
		overview.append(combined);
		const inspectCombined = inspector(combinedSvg,'Общий график',['cpu','ram','temp']);
		const coreMeters=E('div',{class:'dm-res-core-meters'});
		const cpuModes=E('div',{class:'dm-res-cpu-modes'});
		const corePanel=register('core-panel',E('section',{class:'dm-res-core-panel'},[
			E('h3',{},['Ядра процессора']),coreMeters,cpuModes]));
		overview.append(corePanel);
		const routerInfo=E('div',{class:'dm-res-router-info'});
		const routerPanel=register('router',E('section',{class:'dm-res-router'},[E('h3',{},['Роутер']),routerInfo]));
		root.append(routerPanel);
		const graphWidgets=[['cpu','CPU'],['ram','RAM'],['temp','Температура CPU'],
			['load','Средняя нагрузка'],['count','Соединения и DHCP'],['rx','Сеть']];
		const compactWidgets=[['ring-cpu','CPU · круговой'],['ring-temp','Температура CPU · круговой'],
			['ring-ram','RAM · круговой'],['ring-flash','Флеш-память · круговой'],
			['combined','Общий график'],['core-panel','Ядра процессора'],['router','Роутер']];
		const sharedWidgets=[['storage','Хранилища и подкачка'],['memory','Использование RAM и ZRAM'],
			['tasks','Нагрузка на роутер'],['sensors','Температура']];
		const firstIds=[...graphWidgets,...sharedWidgets].map(([id])=>id);
		const secondIds=[...compactWidgets,...sharedWidgets,graphWidgets[4],graphWidgets[5]].map(([id])=>id);
		const allIds=[...widgetNodes.keys()];
		const layoutKey='dementre.resources.widgets.v1.'+L.env.scriptname;
		let activeWidgets=new Set(firstIds);
		let legacy = false;
		if (layout.widgets) {
			activeWidgets = new Set(layout.widgets.split(',').filter(id=>allIds.includes(id)));
		} else if (layout.widgets === '') {
			// Старый выбор доступен до первого сохранения общей раскладки.
			try {
				const saved = JSON.parse(localStorage.getItem(layoutKey));
				if (Array.isArray(saved)) {
					activeWidgets = new Set(saved.filter(id=>allIds.includes(id)));
					legacy = true;
				}
			} catch { /* Используем первый набор. */ }
		} else {
			ui.addNotification(null,E('p',{},['Не удалось прочитать раскладку роутера. Показан первый набор.']));
		}
		const empty=E('section',{class:'dm-res-empty'},['Виджеты отключены. Нажмите «Виджеты», чтобы выбрать нужные.']);
		root.append(empty);
		function applyWidgets() {
			for (const [id,node] of widgetNodes) node.hidden=!activeWidgets.has(id);
			for (const container of [compact,overview,grid,more])
				container.hidden=![...container.children].some(node=>!node.hidden);
			empty.hidden=activeWidgets.size>0;
			if (!activeWidgets.has('rx')) cancelNetwork();
			else scheduleNetwork(true);
			if (!activeWidgets.size) {
				cancelTimer(); epoch++; previous=null;
				state.textContent='Все виджеты отключены';
			} else if (!paused) schedule(true);
		}
		customize.onclick=()=>{
			let draft=new Set(activeWidgets);
			const list=E('div',{class:'dm-widget-list dm-res-widget-list'});
			const presets=E('div',{class:'dm-menu-actions dm-res-presets'});
			function button(label,fn,primary=false) {
				return E('button',{type:'button',class:primary?'btn cbi-button-apply':'btn',click:fn},[label]);
			}
			function renderList() {
				list.replaceChildren();
				for (const [title,items] of [['Набор 1 · Графики',graphWidgets],['Набор 2 · Компактные',compactWidgets],['Общие виджеты',sharedWidgets]]) {
					const group=E('div',{class:'dm-res-widget-group'},[E('h3',{},[title])]);
					for (const [id,label] of items) {
						const input=E('input',{type:'checkbox',value:id});
						input.checked=draft.has(id);
						input.onchange=()=>{ if(input.checked) draft.add(id); else draft.delete(id); };
						group.append(E('div',{class:'dm-widget-row'},[E('label',{},[input,label])]));
					}
					list.append(group);
				}
			}
			for (const [label,ids] of [['Набор 1',firstIds],['Набор 2',secondIds],['Все',allIds],['Отключить все',[]]])
				presets.append(button(label,()=>{ draft=new Set(ids); renderList(); }));
			renderList();
			const message = E('p',{role:'status'},[legacy
				? 'Показан прежний выбор браузера. Нажмите «Сохранить», чтобы применить его на всех устройствах.'
				: 'Раскладка сохраняется на роутере для всех устройств.']);
			const actions=E('div',{class:'dm-menu-actions'},[
				button('Отмена',()=>ui.hideModal()),
				button('Сохранить',async ()=>{
					const widgets = allIds.filter(id=>draft.has(id)).join(',') || 'none';
					const controls = [...actions.children,...presets.children,...list.querySelectorAll('input')];
					controls.forEach(el=>{ el.disabled=true; });
					message.textContent='Сохранение на роутере…';
					try {
						const result = await saveLayout(widgets);
						if (result.widgets !== widgets) throw new Error();
					} catch {
						controls.forEach(el=>{ el.disabled=false; });
						message.textContent='Не удалось сохранить раскладку. Проверьте права на изменение настроек темы и повторите попытку.';
						return;
					}
					activeWidgets=new Set(draft);
					legacy=false;
					try { localStorage.removeItem(layoutKey); } catch { /* Общая раскладка уже сохранена. */ }
					if (actions.isConnected) ui.hideModal();
					applyWidgets(); draw(); drawNetwork(); drawCombined();
				},true)]);
			ui.showModal('Виджеты мониторинга',[message,presets,list,actions]);
		};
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
			if (stopped || paused || document.hidden || !activeWidgets.has('rx') || !networkDevice || networkBusy) return;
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
			cards.rx.stats.textContent = '';
			cards.rx.inspect([],0,1);
			cards.rx.scale.textContent = 'Нет замеров';
			cards.rx.detail.textContent = dev ? 'Приём / передача · '+dev+' · обновление 250 мс' : 'Нет активных интерфейсов';
			scheduleNetwork(true);
		}
		function drawNetwork() {
			const c=cards.rx, now=networkRows.at(-1)?.t;
			if (!now || c.node.hidden) return;
			const range=Number(period.value)*60000;
			const visible=networkRows.filter(r=>now-r.t<=range);
			const latest=visible.at(-1);
			c.inspect(visible,now,range);
			const peak=plot(c.svg,visible,c.keys,range,now,c.fixed);
			c.start.textContent='−'+period.value+' мин';
			c.scale.textContent=peak?peak+' '+c.unit:'Нет замеров';
			c.value.replaceChildren();
			const averages = [];
			for (const name of ['rx','tx']) {
				const samples=visible.map(r=>r[name]).filter(Number.isFinite);
				const max=samples.length?Math.max(...samples):null;
				const average = samples.length ? samples.reduce((a,b)=>a+b,0)/samples.length : null;
				averages.push((name==='rx'?'↓ ':'↑ ')+rate(average));
				c.value.append(E('span',{class:name==='tx'?'dm-res-out':'dm-res-in'},[
					(name==='tx'?'↑ ':'↓ ')+rate(latest[name]), E('small',{},['пик '+rate(max)])]));
			}
			c.stats.textContent = 'Сред. '+averages.join(' · ');
		}
		async function refreshNetwork() {
			if (stopped || paused || document.hidden || !activeWidgets.has('rx') || networkBusy || !networkDevice) return;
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
					if (document.getElementById('topmenu')?.dataset.flows === '1') {
						const {rx,tx}=networkRows.at(-1);
						document.dispatchEvent(new CustomEvent('dm-traffic',{detail:[rx,tx]}));
					}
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
			if (stopped || paused || document.hidden || !activeWidgets.size) return;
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
				if (key === 'rx' || c.node.hidden) continue;
				const latest = visible.at(-1);
				c.inspect(visible,now,range);
				c.stats.textContent = summary(visible,key,c.unit);
				const peak = plot(c.svg,visible,c.keys,range,now,c.fixed);
				c.start.textContent = '−' + period.value + ' мин';
				c.scale.textContent = peak ? peak + ' ' + c.unit : 'Нет замеров';
				c.value.textContent = Number.isFinite(latest[key]) ? format(latest[key],2) + ' ' + c.unit : '—';
			}
		}
		function drawCombined() {
			if (combined.hidden || !rows.length) return;
			const now=rows.at(-1).t, range=Number(period.value)*60000;
			const visible=rows.filter(r=>now-r.t<=range);
			inspectCombined(visible,now,range);
			const temps=visible.map(r=>r.temp).filter(Number.isFinite);
			const low=Math.min(0,Math.floor(Math.min(0,...temps)/20)*20);
			const high=Math.max(100,Math.ceil(Math.max(100,...temps)/20)*20);
			const normalized=visible.map(r=>({...r,temp:Number.isFinite(r.temp)?100*(r.temp-low)/(high-low):null}));
			plot(combinedSvg,normalized,['cpu','ram','temp'],range,now,100);
			[...combinedSvg.children].forEach((path,i)=>path.setAttribute('class','dm-res-series-'+['cpu','ram','temp'][i]));
			combinedTitle.textContent=period.value==='1'?'Последняя минута':'Последние '+period.value+' минут';
			leftAxis.replaceChildren(...[100,80,60,40,20,0].map(n=>E('span',{},[n+'%'])));
			rightAxis.replaceChildren(...[100,80,60,40,20,0].map(n=>E('span',{},[format(low+(high-low)*n/100,0)+'°'])));
			timeAxis.replaceChildren(...[1,.8,.6,.4,.2,0].map(n=>E('span',{},[n?'−'+format(Number(period.value)*n,1)+' мин':'сейчас'])));
		}
		function updateCompact(data,last,sys,mem,row) {
			const keys=Object.keys(data.cpu).filter(k=>k!=='cpu');
			setRing('ring-cpu',row.cpu,Number.isFinite(row.cpu)?format(row.cpu)+'%':'—',
				keys.length?keys.length+' ядр.':'Нет данных','Нагрузка · '+format(row.load,2));
			setRing('ring-temp',row.temp,Number.isFinite(row.temp)?format(row.temp,0)+'°':'—',
				Number.isFinite(row.temp)?format(row.temp)+' °C':'Нет данных',
				[...data.temps.values()].filter(r=>r.label.startsWith('Wi-Fi')&&Number.isFinite(r.value)).map(r=>r.label+' '+format(r.value,0)+'°').join(' / ') || data.sensor?.name || 'Датчик недоступен');
			setRing('ring-ram',row.ram,Number.isFinite(row.ram)?format(row.ram,0)+'%':'—',
				mib(mem.total-mem.free)+' / '+mib(mem.total),
				'Свободно '+mib(mem.free));
			const total=sys.root?.total, used=sys.root?.used;
			const flash=total>0&&used>=0&&used<=total?100*used/total:null;
			setRing('ring-flash',flash,Number.isFinite(flash)?format(flash,0)+'%':'—',
				flash===null?'Нет данных':storageCapacity(used,total,1024),
				flash===null?'': 'Свободно '+mib((total-used)*1024));
			if (!corePanel.hidden) {
				coreMeters.replaceChildren(...keys.map(k=>{
					const n=usage(last?.cpu[k],data.cpu[k]);
					return E('div',{class:'dm-res-meter'},[
						E('div',{},[E('span',{},['Ядро '+(Number(k.slice(3))+1)]),E('strong',{},[Number.isFinite(n)?format(n)+'%':'—'])]),
						E('div',{class:'dm-res-track'},[E('i',{style:'width:'+(Number.isFinite(n)?Math.max(0,Math.min(100,n)):0)+'%'})])]);
				}));
				if (!keys.length) coreMeters.textContent='Нет данных о ядрах';
				const a=last?.cpu.cpu,b=data.cpu.cpu,delta=b?.[0]-a?.[0];
				cpuModes.replaceChildren(...[['Программы',2],['Система',3],['Прерывания',4],['Ожидание диска',5]].map(([label,i])=>{
					const n=delta>0?100*(b[i]-a[i])/delta:null;
					return E('div',{},[E('small',{},[label]),E('strong',{},[Number.isFinite(n)&&n>=0?format(n)+'%':'—'])]);
				}));
			}
			if (!routerPanel.hidden) {
				routerInfo.replaceChildren(...[['Модель',device.model||device.hostname],['Прошивка',device.release?.description||device.release?.version],['Ядро Linux',device.kernel],['Время работы',dm.duration(sys.uptime)]].map(([label,value])=>
					E('div',{},[E('small',{},[label]),E('strong',{},[value||'—'])])));
			}
			drawCombined();
		}
		function disk(label, used, total, factor, binaryGiB = true) {
			if (!(total > 0 && used >= 0 && used <= total)) return;
			storage.append(E('div', {}, [E('strong', {}, [label]),
				E('span', {}, [storageCapacity(used,total,factor,binaryGiB)]),
				E('progress', { max:String(total), value:String(used), 'aria-label':label })]));
		}
		async function refresh() {
			if (stopped || paused || busy || document.hidden || !activeWidgets.size) return;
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
				const row = { t, gap: !previous, cpu:usage(previous?.cpu.cpu,data.cpu.cpu), ram:dm.memoryUsage(mem),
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
				storage.hidden = !activeWidgets.has('storage') || !storage.children.length;
				updateCompact(data,previous,sys,mem,row);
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
		period.onchange = () => {
			try { localStorage.setItem(periodKey,period.value); } catch { /* Только в этой вкладке. */ }
			draw(); drawNetwork(); drawCombined();
		};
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
			picker.disabled = paused || !networkDevice;
			state.textContent = paused ? 'Обновление приостановлено' : 'Обновление…';
			if (paused) { cancelTimer(); cancelNetwork(); immediate = false; previous = null; }
			else { schedule(true); scheduleNetwork(true); }
		};
		applyWidgets();
		return root;
	},
	handleSaveApply:null, handleSave:null, handleReset:null
});
