'use strict';
'require view';
'require rpc';
'require dementre-charts as graph';

const { format, trafficVolume, plot, chartFrame } = graph;

function statistics() {
	const rpcCall=(method,params=[])=>rpc.declare({object:'dementre.stats',method,params,reject:true,expect:{'':{}}});
	const read=rpcCall('read'), sample=rpcCall('sample'), reset=rpcCall('reset'), configure=rpcCall('configure',['seconds','keep']);
	const panel=E('div',{id:'dm-resources',class:'dm-advanced'});
	const status=E('span',{role:'status'}), volume=E('strong'), totals=E('span'), month=E('span');
	const mode=E('select',{'aria-label':'Сбор статистики'},['Выключен','На странице · 10 с','В фоне · 1 мин','В фоне · 5 мин'].map((s,i)=>E('option',{value:String([-1,0,60,300][i])},[s])));
	const keep=E('input',{type:'checkbox'}), clear=E('button',{class:'btn',type:'button'},['Сбросить']);
	const tiles=E('div',{class:'dm-tiles'}), charts=E('div',{class:'dm-res-grid'});
	const note=E('small',{},['Проверка связи с 1.1.1.1 через два приоритетных IPv4-аплинка. История до 240 точек. При сохранении в /etc запись выполняется раз в 15 минут.']);
	panel.append(E('section',{class:'dm-stat-head'},[E('h2',{},['Статистика']),
		E('div',{},[month,volume,totals]),status,
		E('div',{class:'dm-res-tools'},[E('label',{},['Сбор ',mode]),E('label',{},[keep,' Хранить после перезагрузки']),clear]),note
	]),tiles,charts);
	const metrics=[
		['latency','Задержка аплинков','мс',0,200],
		['signal','Уровень сигнала','%',0,100],
		['rsrp','RSRP','дБм',-140,-44],
		['sinr','SINR','дБ',-20,35],
		['temp','Температура модема','°C',0,100]
	].map(([key,title,unit,min,max])=>{
		const value=E('strong'), sub=E('small'), bar=E('progress',{max:100}), legend=E('div',{class:'dm-key'});
		if (key!=='sinr') tiles.append(E('section',{},[E('span',{},[title]),value,bar,sub]));
		const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
		svg.setAttribute('viewBox','0 0 400 100');
		svg.setAttribute('preserveAspectRatio','none');
		const start=E('span'), end=E('span');
		charts.append(E('section',{class:'dm-res-card'},[E('h3',{},[title]),svg,E('div',{class:'dm-res-axis'},[start,end]),legend]));
		const keys=key==='latency'?[key,'secondary']:[key];
		const {axis,inspect}=chartFrame(svg,title,keys,unit,'mobile-'+key);
		return (rows,now,range)=>{
			const latest=rows.at(-1), n=latest?.[key], values=rows.map(r=>r[key]).filter(Number.isFinite);
			value.textContent=Number.isFinite(n)?format(n)+' '+unit:'—';
			bar.hidden=!Number.isFinite(n);
			bar.value=Math.max(0,100*(n-min)/(max-min));
			sub.textContent=values.length?'Сред. '+format(values.reduce((a,b)=>a+b)/values.length)+' · Макс. '+format(Math.max(...values)):'Нет данных';
			start.textContent='−'+format(range/60000)+' мин';
			end.textContent=now?new Date(now).toLocaleTimeString('ru-RU'):'—';
			legend.textContent=(key==='latency'?(latest?.dev || 'Аплинк'):'Модем')+' · '+(Number.isFinite(n)?value.textContent:'Нет данных');
			if (key==='latency' && latest?.other)
				legend.append(E('span',{class:'dm-res-out'},[latest.other+' · '+format(latest.secondary)+' мс']));
			inspect(rows,now,range);
			plot(svg,rows,keys,range,now,key==='signal'?100:null,axis,unit);
		};
	});
	let busy=false, timer, seconds=-1;
	async function refresh(action) {
		if (busy) return;
		clearTimeout(timer);
		busy=mode.disabled=keep.disabled=clear.disabled=true;
		try {
			const data=await action();
			const s=data.stats;
			seconds=data.seconds;
			mode.value=String(seconds);
			keep.checked=data.keep;
			const label=s.month ? new Date(s.month+'-01T12:00:00').toLocaleDateString('ru-RU',{month:'long',year:'numeric'}) : 'текущий месяц';
			month.textContent='Трафик за '+label+' · с начала сбора';
			volume.textContent=trafficVolume(s.rx+s.tx);
			totals.textContent='↓ '+trafficVolume(s.rx)+'   ↑ '+trafficVolume(s.tx);
			status.textContent=seconds<0?'Сбор выключен':seconds?'Фоновый сбор':'Сбор на странице';
			const rows=s.rows.map((r,i)=>({...r,t:r.t*1000,maxGap:Math.max(20,seconds*1.6)*1000,gap:i>0 && (r.dev!==s.rows[i-1].dev || r.other!==s.rows[i-1].other)}));
			const now=rows.at(-1)?.t || 0;
			for (const draw of metrics) draw(rows,now,Math.max(60000,now-(rows[0]?.t || 0)));
		} catch {
			status.textContent='Не удалось получить статистику. Проверьте права доступа и повторите попытку.';
		} finally {
			busy=mode.disabled=keep.disabled=clear.disabled=false;
			if (!document.hidden && panel.isConnected)
				timer=setTimeout(()=>refresh(seconds===0?sample:read),action!==sample && seconds===0?200:10000);
		}
	}
	mode.onchange=keep.onchange=()=>refresh(()=>configure(mode.value,keep.checked));
	clear.onclick=()=>{ if (confirm('Удалить историю расширенного мониторинга и обнулить трафик за месяц?')) refresh(reset); };
	function resume() {
		clearTimeout(timer);
		if (!document.hidden && panel.isConnected) refresh(read);
	}
	setTimeout(()=>refresh(read),0);
	mode.disabled=keep.disabled=clear.disabled=true;
	document.addEventListener('visibilitychange',resume);
	return panel;
}

return view.extend({ render:statistics, handleSaveApply:null, handleSave:null, handleReset:null });
