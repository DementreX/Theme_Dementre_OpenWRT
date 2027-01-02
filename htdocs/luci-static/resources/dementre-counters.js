'use strict';
'require baseclass';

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

// Показываем назначение датчика. Адрес MDIO не равен номеру порта,
// а номер беспроводного PHY не определяет рабочую частоту.
function describeSensor(source, path = '') {
	const key = source.trim().toLowerCase().replace(/[-_ ]+/g,' ');
	const band = /^wi fi (\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*) ghz$/.exec(key);
	if (band) return { kind:'wifi', label:'Wi-Fi '+band[1].replace(/\./g,',')+' ГГц' };
	if (/^(?:wi ?fi|wlan|mt76|mt79(?:15|16|25|96)|ath(?:9k|10k|11k|12k)|iwlwifi)(?: |$|\d)/.test(key) ||
		/\/ieee80211\/phy\d+\//.test(path))
		return { kind:'wifi', label:'Wi-Fi' };

	const cpu = key.replace(/^(?:coretemp|k10temp|zenpower) /,'');
	const core = /^core (\d+)$/.exec(cpu);
	if (core) return { kind:'cpu', label:'Ядро процессора '+(Number(core[1])+1) };
	if (cpu==='tctl') return { kind:'cpu', label:'Процессор · контроль охлаждения' };
	if (cpu==='tdie') return { kind:'cpu', label:'Процессор · кристалл' };
	const chip = /^t?ccd\s*(\d+)$/.exec(cpu);
	if (chip) return { kind:'cpu', label:'Процессор · чиплет '+chip[1] };
	if (/^(?:cpu(?: ?(?:temp|thermal)(?: zone)?)?|x86 pkg temp|package(?: id \d+)?|coretemp|k10temp|zenpower)$/.test(key) ||
		/^(?:coretemp|k10temp|zenpower) /.test(key))
		return { kind:'cpu', label:'Процессор' };
	if (/^(?:soc(?: ?(?:temp|thermal)(?: zone)?)?|mtk thermal)$/.test(key))
		return { kind:'soc', label:'Системный чип' };

	let label;
	if (/^(?:mdio(?: bus)?|ethernet|eth phy|gphy)(?:[ :.]|$|\d)/.test(key) || /\/mdio[_-]bus[\/:]/i.test(path))
		label='Чип Ethernet';
	else if (/^(?:switch|mt753[01])\b/.test(key)) label='Сетевой коммутатор';
	else if (/^(?:board|mainboard|motherboard|mb|pcb)\b/.test(key)) label='Системная плата';
	else if (/^gpu\b/.test(key)) label='Графический процессор';
	else if (/^(?:ddr\d*|dram|memory|ram)\b/.test(key)) label='Оперативная память';
	else if (/^(?:modem|lte|wwan|[45]g)\b/.test(key)) label='Модем';
	else if (/^(?:pmic|vrm|regulator)\b/.test(key)) label='Питание';
	else if (/^(?:nvme|composite|ssd)\b/.test(key) || /\/nvme\d+\//.test(path)) label='Накопитель SSD';
	else if (/^(?:drivetemp|hdd)\b/.test(key)) label='Накопитель';
	else if (/^(?:ambient|air)\b/.test(key)) label='Окружающий воздух';
	else if (/^[А-Яа-яЁё]/.test(source)) label=source.trim();
	else label='Дополнительный датчик';
	return { kind:'other', label };
}

function temperatureReadings(raw) {
	const stable=new Map(), legacy=new Map(), occurrences=new Map();
	const parse=value=>{
		if (!/^-?\d+$/.test(value)) return null;
		const n=Number(value)/1000;
		return Number.isFinite(n)&&n>=-40&&n<=150?n:null;
	};
	for (const line of raw.split('\n')) {
		const tagged=/^tempid\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line);
		if (tagged) {
			const [,id,value,source]=tagged;
			stable.set(id,{...describeSensor(source,id),source,value:parse(value)});
			continue;
		}
		// Совместимость с более ранней серверной частью: отдельная запись на каждое вхождение имени.
		const old=/^(-?\d+)\s+(.+)$/.exec(line);
		if (!old || stable.size) continue;
		const value=parse(old[1]);
		if (value===null) continue;
		const source=old[2].trim(), n=(occurrences.get(source)||0)+1;
		occurrences.set(source,n);
		legacy.set('legacy:'+source+':'+n,{...describeSensor(source),source,value});
	}
	return stable.size?stable:legacy;
}

function primaryTemperature(readings) {
	const available=[...readings.values()].filter(r=>Number.isFinite(r.value));
	const cpu=available.find(r=>r.kind==='cpu');
	const soc=available.find(r=>r.kind==='soc');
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
			data.tasks.set(id,{id,pid:Number(pid),name,ticks:Number(ticks),rss:Number(kb)*1024,kernel:kernel==='1'});
		}
		if (key === 'zram' && fields.length === 4)
			data.zram = data.zram.map((n,i)=>n+Number(fields[i]));
		if (key === 'net') data.net[fields[0]] = fields.slice(1).map(Number);
		if (key === 'time') data.time = Number(fields[0]);
		if ((key === 'count' || key === 'max') && fields.length === 1 && /^\d+$/.test(fields[0])) {
			const n = Number(fields[0]);
			if (Number.isSafeInteger(n) && (key === 'count' || n > 0)) data[key] = n;
		}
	}
	return data;
}

// Процент занятости вычисляется по разности двух замеров, без простоя и ожидания ввода-вывода.
function usage(a, b) {
	if (!a || !b) return null;
	const total = b[0]-a[0], idle = b[1]-a[1];
	return total > 0 && idle >= 0 && idle <= total ? 100*(total-idle)/total : null;
}

return baseclass.extend({ processes, snapshot, usage, describeSensor });
