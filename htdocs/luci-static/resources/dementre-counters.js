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
			data.tasks.set(id,{id,pid:Number(pid),name,ticks:Number(ticks),rss:Number(kb)*1024,kernel:kernel==='1'});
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

return baseclass.extend({ processes, snapshot, usage });
