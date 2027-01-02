'use strict';
'require baseclass';

const format = (n, digits = 1) => Number.isFinite(n)
	? n.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '—';

function rate(n) {
	return !Number.isFinite(n) ? '—' : n < 1 ? format(n*1000)+' Kbps' : format(n,2)+' Mbps';
}
// Сетевой трафик считаем в десятичных единицах.
function trafficVolume(bytes) {
	if (!Number.isFinite(bytes) || bytes < 0) return '—';
	return bytes >= 1e9 ? format(bytes/1e9,2)+' GB' : format(bytes/1e6,2)+' MB';
}
// Просмотр сохранённого замера без дополнительных запросов к роутеру.
function inspector(svg, title, keys, unit) {
	const box = E('div', { class:'dm-probe', tabindex:0, role:'group',
		'aria-label':title+' — выберите замер касанием или стрелками' });
	const marker = E('i'), tip = E('output');
	svg.before(box);
	box.append(svg, marker, tip);
	let samples = [], intervals = [], now, range, selected = null;
	function show(row) {
		selected = row?.t ?? null;
		box.classList.toggle('dm-probing', !!row);
		if (!row) { tip.textContent = ''; return; }
		const x = 1 - (now-row.t)/range;
		box.style.setProperty('--pos', (100*x)+'%');
		const values = keys.map(key => {
			if (key === 'rx' || key === 'tx') return (key==='rx'?'↓ ':'↑ ')+rate(row[key]);
			const prefix = keys[0]==='latency' ? (key==='latency' ? row.dev || 'Аплинк' : row.other || '')+' ' : keys.length===1 ? '' : {cpu:'CPU ',ram:'RAM ',temp:'Темп. '}[key];
			return prefix + (Number.isFinite(row[key]) ? format(row[key],2)+' '+(unit ?? (key==='temp'?'°C':'%')) : '—');
		});
		const date = new Date(row.t);
		tip.textContent = (range>=86400000 ? date.toLocaleDateString('ru-RU')+' ' : '')+
			(row.step===86400 ? 'Среднее за сутки · ' : row.step===3600 ? 'Среднее за час · ' : '')+date.toLocaleTimeString('ru-RU') +
			(keys[0]==='rx' ? ','+String(date.getMilliseconds()).padStart(3,'0') : '') + ' · '+values.join(' · ');
	}
	function point(event) {
		if (!samples.length) return;
		const bounds = box.getBoundingClientRect();
		const target = now - range*(1-(event.clientX-bounds.left)/bounds.width);
		const gap=intervals.find(([a,b])=>target>a && target<b);
		if (gap && Math.min(target-gap[0],gap[1]-target)*bounds.width/range>5) {
			selected=null;
			box.classList.add('dm-probing');
			box.style.setProperty('--pos',(100*(1-(now-target)/range))+'%');
			tip.textContent='Нет замеров';
			return;
		}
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
	return (visible, time, duration, gaps=[]) => {
		intervals=gaps;
		samples = visible.filter(row => keys.some(key => Number.isFinite(row[key])));
		now = time;
		range = duration;
		if (selected!==null) show(samples.find(r=>r.t===selected));
		else if (box.classList.contains('dm-probing')) show(null);
	};
}

function summary(rows, key, unit) {
	const values = rows.map(r=>r[key]).filter(Number.isFinite);
	if (!values.length) return '';
	const mean = values.reduce((a,b)=>a+b,0)/values.length;
	return 'Мин. '+format(Math.min(...values),2)+' · Сред. '+format(mean,2)+' · Макс. '+format(Math.max(...values),2)+' '+unit;
}

// У всех графиков статистики одна шкала. Подсветка и подсказка используют одни границы.
function timeGaps(rows) {
	const intervals=[];
	for (let i=1;i<rows.length;i++)
		if (rows[i].t-rows[i-1].t>rows[i].maxGap) intervals.push([rows[i-1].t,rows[i].t]);
	return intervals;
}

function plot(svg, rows, keys, range, now, fixed, axis, unit='', gaps=[]) {
	const points = rows.flatMap(row => keys.map(k => row[k])).filter(Number.isFinite);
	const signed=unit==='дБм' || unit==='дБ' || unit==='°C';
	const low=signed && points.length ? Math.floor(Math.min(...points)-2) : Math.min(0,...points);
	const peak=fixed || (signed && points.length ? Math.ceil(Math.max(...points)+2) : Math.max(.01,...points)*1.1);
	const kind = document.documentElement.dataset.dmCharts || 'theme';
	const filled = kind === 'area' || (kind === 'theme' && axis);
	// При частом опросе обновляем координаты на месте, сохраняя слои графика и шкалу.
	let used = 0;
	function shape(tag, attrs, parent = svg, index = used++) {
		let el = parent.children[index];
		if (el?.localName !== tag || el.getAttribute('class') !== (attrs.class ?? null)) {
			const next = document.createElementNS(svg.namespaceURI,tag);
			if (el) el.replaceWith(next);
			else parent.append(next);
			el = next;
		}
		for (const [key,value] of Object.entries(attrs))
			if (el.getAttribute(key) !== String(value)) el.setAttribute(key,value);
		return el;
	}
	if (axis) {
		const digits=peak-low<.1?3:peak-low<5?2:1;
		if (!points.length) axis.replaceChildren();
		else for (let i=0;i<5;i++) {
			if (!axis.children[i]) axis.append(E('span'));
			const text=format(low+(peak-low)*(4-i)/4,digits)+(unit?' '+unit:'');
			if (axis.children[i].textContent!==text) axis.children[i].textContent=text;
		}
	}
	for (const [a,b] of gaps) {
		shape('rect',{class:'dm-sample-gap',x:400*(1-(now-a)/range),y:0,
			width:400*(b-a)/range,height:100,fill:'var(--muted)',opacity:0.14});
	}
	keys.forEach((key,index)=>{
		let d='', area='', first, end, last, single='', dots='';
		function close() {
			if (last!=null && single) dots+=single+'h0';
			if (last!=null) area+='L'+end+',100L'+first+',100Z';
			last=null;
		}
		for (const row of rows) {
			if (!Number.isFinite(row[key])) { close(); continue; }
			const x=(400*(1-(now-row.t)/range)).toFixed(2);
			const y=(100-100*(row[key]-low)/(peak-low)).toFixed(2);
			if (row.gap || row.t-last>(row.maxGap || 10000)) close();
			if (last==null) first=x;
			const segment=last!=null && kind==='steps' ? 'H'+x+'V'+y : (last==null?'M':'L')+x+','+y;
			single=last==null?segment:'';
			d+=segment;
			area+=segment;
			last=row.t;
			end=x;
		}
		close();
		const cls=axis ? (index?'dm-res-out':'dm-res-in') : 'dm-res-series-'+key;
		if (filled && area) {
			const id=(svg.dataset.chart || 'dm-combined')+'-'+key;
			const gradient=shape('linearGradient',{id,x1:0,x2:0,y1:0,y2:100,gradientUnits:'userSpaceOnUse',class:cls});
			for (const [offset,opacity] of (kind==='area' ? [[0,.55],[1,.1]] : [[0,.33],[1,.015]]))
				shape('stop',{offset,'stop-opacity':opacity,'stop-color':'var(--series)'},gradient,offset);
			const fill=shape('path',{d:area});
			fill.style.fill='url(#'+id+')';
			fill.style.stroke='none';
		}
		shape('path',{d,class:cls});
		// Отдельный замер без соседей иначе невидим в SVG.
		if (dots) {
			const marks=shape('path',{d:dots,class:cls+' dm-isolated','stroke-linecap':'round'});
			marks.style.strokeWidth='6px';
		}
	});
	while (svg.childElementCount > used) svg.lastElementChild.remove();
	return points.length;
}

function chartFrame(svg,title,keys,unit,id) {
	svg.dataset.chart='dm-plot-'+id;
	const inspect=inspector(svg,title,keys,unit);
	const axis=E('div',{class:'dm-ticks','aria-hidden':'true'});
	const probe=svg.parentNode;
	const frame=E('div',{class:'dm-plot'});
	probe.before(frame);
	frame.append(axis,probe);
	return {axis,inspect};
}

return baseclass.extend({ format, rate, trafficVolume, inspector, summary, plot, chartFrame, timeGaps });
