'use strict';
'require view';
'require rpc';
'require dementre-charts as graph';

const { format, trafficVolume, plot, chartFrame } = graph;

function statistics() {
	const rpcCall=(method,params=[])=>rpc.declare({object:'dementre.stats',method,params,reject:true,expect:{'':{}}});
	const read=rpcCall('read'), sample=rpcCall('sample'), reset=rpcCall('reset'), prune=rpcCall('prune'), purge=rpcCall('clean'), configure=rpcCall('configure',['seconds','keep','metrics']);
	const panel=E('div',{id:'dm-resources',class:'dm-advanced'});
	const status=E('span',{role:'status'}), volume=E('strong'), totals=E('span'), month=E('span');
	const mode=E('select',{'aria-label':'Сбор статистики'},['Выключен','На странице · 10 с','В фоне · 1 мин','В фоне · 5 мин'].map((s,i)=>E('option',{value:String([-1,0,60,300][i])},[s])));
	const keep=E('input',{type:'checkbox'}), clear=E('button',{class:'btn',type:'button'},['Сбросить историю и трафик']);
	const tiles=E('div',{class:'dm-tiles'}), charts=E('div',{class:'dm-res-grid'});
	const note=E('small',{},['Проверка связи с 1.1.1.1 через два приоритетных IPv4-аплинка. История до 240 точек. При сохранении в /etc запись выполняется раз в 15 минут.']);
	panel.append(E('section',{class:'dm-stat-head'},[E('h2',{},['Статистика']),
		E('div',{},[month,volume,totals]),status,
		E('div',{class:'dm-res-tools'},[E('label',{},['Сбор ',mode]),E('label',{},[keep,' Хранить после перезагрузки'])]),note
	]),tiles,charts);
	const defaults=['cpu','cputemp','ram','latency'];
	const groups=[
		['Интернет',[
			['volume','Трафик за месяц'],['latency','Задержка аплинков','мс',0,200],
			['loss','Потери ICMP · до 20 проб','%',0,100],['down','Приём WAN','Мбит/с'],['up','Передача WAN','Мбит/с'],
			['packets','Пакеты WAN','пак./с'],['errors','Ошибки WAN','ош./с'],['drops','Отброшено WAN','пак./с']
		]],
		['Модем',[
			['signal','Уровень сигнала','%',0,100],['rsrp','RSRP','дБм',-140,-44],
			['sinr','SINR / SNR','дБ',-20,35],['temp','Температура модема','°C',0,100]
		]],
		['Процессор и система',[
			['cpu','Загрузка CPU','%',0,100],['cputemp','Температура CPU','°C',0,100],['heat','Самая горячая термозона','°C',0,100],
			['load','Нагрузка за 1 минуту',''],['load5','Нагрузка за 5 минут',''],['load15','Нагрузка за 15 минут',''],
			['uptime','Время работы','ч'],['processes','Процессы',''],['threads','Потоки',''],['services','Работающие службы procd','']
		]],
		['Память и хранилище',[
			['ram','Использовано RAM','%',0,100],['available','Доступно RAM','MiB'],['cached','Кеш RAM','MiB'],
			['swap','Подкачка','%',0,100],['flash','Корневой раздел','%',0,100],['tmp','Занято в /tmp','%',0,100]
		]],
		['Домашняя сеть',[
			['connections','Соединения',''],['fill','Заполнение таблицы соединений','%',0,100],
			['dhcp','Аренды DHCPv4',''],['lanrx','Приём LAN','Мбит/с'],['lantx','Передача LAN','Мбит/с'],
			['wifi','Клиенты Wi-Fi',''],['radios','Интерфейсы Wi-Fi',''],['clientspeed','Средняя скорость соединения Wi-Fi · TX','Мбит/с']
		]]
	];
	const fields=new Map(), controls=E('details',{class:'dm-sources'}), count=E('summary');
	const apply=E('button',{class:'btn',type:'button'},['Применить выбор']);
	const cancel=E('button',{class:'btn',type:'button'},['Отмена']);
	const clean=E('button',{class:'btn',type:'button'},['Очистить временные файлы']);
	const discard=E('button',{class:'btn',type:'button'},['Удалить данные отключённых показателей']);
	const storage=E('span'), feedback=E('span',{role:'status'});
	const footer=E('section',{class:'dm-stat-head'},[E('h3',{},['Хранение данных']),storage,E('div',{class:'dm-res-tools'},[clean,discard,clear])]);
	controls.append(count);
	let selected=[],dirty=false;
	function selection() {
		return [...fields].filter(([,box])=>box.checked).map(([key])=>key);
	}
	function restore() {
		for (const [k,box] of fields) box.checked=selected.includes(k);
		dirty=false;
		feedback.textContent='';
	}
	const choices=E('div',{class:'dm-options'});
	for (const [name,items] of groups) {
		const block=E('section',{},[E('h3',{},[name])]);
		const all=E('button',{type:'button',class:'btn'},['Все']);
		const none=E('button',{type:'button',class:'btn'},['Снять']);
		block.append(E('div',{class:'dm-res-tools'},[all,none]));
		function change(checked) {
			for (const [key] of items) fields.get(key).checked=checked;
			dirty=true;
		}
		all.onclick=()=>change(true);
		none.onclick=()=>change(false);
		for (const [key,label] of items) {
			const box=E('input',{type:'checkbox',value:key});
			box.onchange=()=>{ dirty=true; };
			fields.set(key,box);
			block.append(E('label',{},[box,E('span',{},[label])]));
		}
		choices.append(block);
	}
	const preset=E('button',{class:'btn',type:'button'},['По умолчанию']);
	preset.onclick=()=>{
		for (const [k,box] of fields) box.checked=defaults.includes(k);
		dirty=true;
		feedback.textContent='Выбраны загрузка и температура CPU, RAM и задержка аплинков.';
	};
	controls.append(preset,choices,E('div',{class:'dm-res-tools'},[apply,cancel,feedback]));
	panel.insertBefore(controls,tiles);
	panel.append(footer);
	const metrics=groups.flatMap(([group,items])=>items.filter(([key])=>key!=='volume').map(item=>[...item.slice(0,3),item[3]??0,item[4]??null,group]))
		.sort(([a],[b])=>(defaults.includes(a)?defaults.indexOf(a):4)-(defaults.includes(b)?defaults.indexOf(b):4))
		.map(([key,title,unit,min,max,group])=>{
		const value=E('strong'), sub=E('small'), bar=E('progress',{max:100}), legend=E('div',{class:'dm-key'});
		const tile=E('section',{},[E('span',{},[title]),value,bar,sub]);
		tiles.append(tile);
		const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
		svg.setAttribute('viewBox','0 0 400 100');
		svg.setAttribute('preserveAspectRatio','none');
		const start=E('span'), end=E('span');
		const chart=E('section',{class:'dm-res-card'},[E('h3',{},[title]),svg,E('div',{class:'dm-res-axis'},[start,end]),legend]);
		charts.append(chart);
		const keys=key==='latency'?[key,'secondary']:[key];
		const {axis,inspect}=chartFrame(svg,title,keys,unit,'mobile-'+key);
		return (rows,now,range,highlights)=>{
			chart.hidden=!selected.includes(key);
			tile.hidden=!highlights.includes(key);
			if (chart.hidden) return;
			const latest=rows.at(-1), n=latest?.[key], values=rows.map(r=>r[key]).filter(Number.isFinite);
			value.textContent=Number.isFinite(n)?format(n)+' '+unit:'—';
			bar.hidden=!Number.isFinite(n) || !max;
			if (!bar.hidden) bar.value=Math.min(100,Math.max(0,100*(n-min)/(max-min)));
			else bar.removeAttribute('value');
			sub.textContent=values.length?'Сред. '+format(values.reduce((a,b)=>a+b)/values.length)+' · Макс. '+format(Math.max(...values)):'Нет данных';
			start.textContent='−'+format(range/60000)+' мин';
			end.textContent=now?new Date(now).toLocaleTimeString('ru-RU'):'—';
			legend.textContent=(key==='latency'?(latest?.dev || 'Аплинк'):group)+' · '+(Number.isFinite(n)?value.textContent:'Нет данных');
			if (key==='latency' && latest?.other)
				legend.append(E('span',{class:'dm-res-out'},[latest.other+' · '+format(latest.secondary)+' мс']));
			inspect(rows,now,range);
			plot(svg,rows,keys,range,now,unit==='%'?100:null,axis,unit);
		};
	});
	let busy=false, timer, seconds=-1, trash=0;
	async function refresh(action) {
		if (busy) return;
		clearTimeout(timer);
		busy=mode.disabled=keep.disabled=clear.disabled=discard.disabled=apply.disabled=clean.disabled=true;
		let received=false;
		try {
			const data=await action();
			received=true;
			const s=data.stats;
			selected=data.enabled || defaults;
			if (!dirty || action===save) restore();
			count.textContent='Параметры сбора · '+selected.length+' из '+fields.size;
			trash=data.trash || 0;
			const size=n=>format((n || 0)/1024,2)+' КиБ';
			storage.textContent='ОЗУ '+size(data.ramBytes)+' · На диске '+size(data.diskBytes)+' · Временные файлы '+size(trash)+' · Замеры '+s.rows.length+' / 240';
			volume.parentElement.hidden=!selected.includes('volume');
			seconds=data.seconds;
			mode.value=String(seconds);
			keep.checked=data.keep;
			const label=s.month ? new Date(s.month+'-01T12:00:00').toLocaleDateString('ru-RU',{month:'long',year:'numeric'}) : 'текущий месяц';
			month.textContent='Трафик за '+label+' · с начала сбора';
			volume.textContent=s.rx==null?'—':trafficVolume(s.rx+s.tx);
			totals.textContent='↓ '+trafficVolume(s.rx)+'   ↑ '+trafficVolume(s.tx);
			status.textContent=seconds<0?'Сбор выключен':seconds?'Фоновый сбор':'Сбор на странице';
			const rows=s.rows.map((r,i)=>({...r,t:r.t*1000,maxGap:Math.max(20,seconds*1.6)*1000,gap:i>0 && (r.dev!==s.rows[i-1].dev || r.other!==s.rows[i-1].other)}));
			const now=rows.at(-1)?.t || 0;
			const highlights=[...defaults,'signal','rsrp','temp',...selected].filter((k,i,list)=>k!=='volume' && selected.includes(k) && list.indexOf(k)===i).slice(0,4);
			tiles.hidden=!highlights.length;
			charts.hidden=!highlights.length;
			for (const draw of metrics) draw(rows,now,Math.max(60000,now-(rows[0]?.t || 0)),highlights);
			if (action===save) controls.open=false;
			if (action===purge) status.textContent='Временные файлы удалены';
			if (action===prune) status.textContent='История отключённых показателей удалена';
		} catch (error) {
			console.warn('Статистика Dementre',error);
			status.textContent=received ? 'Не удалось отобразить данные статистики.' :
				action===read || action===sample ? 'Не удалось получить данные роутера. Повтор через 10 секунд.' :
				'Не удалось выполнить действие. Повторите попытку.';
		} finally {
			busy=mode.disabled=keep.disabled=clear.disabled=discard.disabled=apply.disabled=false;
			clean.disabled=!trash;
			if (!document.hidden && panel.isConnected)
				timer=setTimeout(()=>refresh(seconds===0?sample:read),action!==sample && seconds===0?200:10000);
		}
	}
	function save() { return configure(mode.value,keep.checked,selection().join(',')); }
	apply.onclick=()=>{
		if (!selection().length) {
			feedback.textContent='Выберите хотя бы один показатель. Чтобы остановить опрос, выключите сбор.';
			return;
		}
		refresh(save);
	};
	cancel.onclick=()=>{ restore(); controls.open=false; };
	clean.onclick=()=>refresh(purge);
	discard.onclick=()=>{
		if (dirty) { controls.open=true; feedback.textContent='Сначала примените или отмените выбор.'; return; }
		if (confirm('Удалить историю всех отключённых показателей, включая месячный итог, если он отключён?')) refresh(prune);
	};
	mode.onchange=keep.onchange=()=>refresh(()=>configure(mode.value,keep.checked,selected.join(',')));
	clear.onclick=()=>{ if (confirm('Удалить историю расширенного мониторинга и обнулить трафик за месяц?')) refresh(reset); };
	function resume() {
		clearTimeout(timer);
		if (!document.hidden && panel.isConnected) refresh(read);
	}
	setTimeout(()=>refresh(read),0);
	mode.disabled=keep.disabled=clear.disabled=discard.disabled=apply.disabled=clean.disabled=true;
	document.addEventListener('visibilitychange',resume);
	return panel;
}

return view.extend({ render:statistics, handleSaveApply:null, handleSave:null, handleReset:null });
