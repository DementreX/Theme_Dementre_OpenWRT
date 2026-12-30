// Храним 240 подробных замеров и архив по часам и дням. Счётчики месяца независимы от окна графиков.
const live='/var/run/dementre-stats.json', disk='/etc/dementre-stats.json', period='/etc/dementre-period';
function parse(s) {
	try { return json(s); } catch (e) { return {}; }
}
function write(path,content) {
	if (fs.writefile(path+'.new',content)!=length(content) || !fs.rename(path+'.new',path)) exit(1);
}
function command(cmd) {
	let f=fs.popen(cmd+' 2>/dev/null','r');
	if (!f) return '';
	let s=f.read('all');
	f.close();
	return s || '';
}
function number(v,min,max) {
	if (v==null || !match(''+v,/^-?[0-9]+(\.[0-9]+)?$/)) return null;
	let n=+v;
	return n>=min && n<=max ? n : null;
}
const selection='/etc/dementre-metrics';
const allowed=split('volume latency signal rsrp sinr temp cpu cputemp heat load load5 load15 uptime processes threads services ram available cached swap flash tmp connections fill dhcp wifi radios clientspeed down up packets errors drops lanrx lantx loss', ' ');
let enabled=split(fs.readfile(selection) || 'cpu cputemp ram latency',' ');
function has(key) { return index(enabled,key)>=0; }
function any(keys) {
	for (let k in split(keys,' ')) if (has(k)) return true;
	return false;
}
function set(row,key,value) {
	if (has(key) && value!=null && value==value) row[key]=int(value*100+0.5)/100.0;
}
function counter(path) {
	let value=fs.readfile(path);
	return value && match(value,/^[0-9]+/) ? int(value) : null;
}
function systemMetrics(row,state,boot) {
	if (has('cpu')) {
		let first=split(fs.readfile('/proc/stat') || '','\n')[0];
		let fields=split(first,/ +/), total=0;
		if (length(fields)>8) {
			for (let i=1;i<=8;i++) total+=int(fields[i]);
			let idle=int(fields[4])+int(fields[5]), prev=state.processor;
			if (prev && prev.boot==boot && total>prev.total && idle>=prev.idle && idle-prev.idle<=total-prev.total)
				set(row,'cpu',100.0*(1-(idle-prev.idle)*1.0/(total-prev.total)));
			state.processor={total,idle,boot};
		}
	}
	if (has('cputemp')) {
		// Датчик CPU имеет приоритет над общей термозоной SoC.
		let soc;
		for (let line in split(command('/usr/libexec/dementre-monitor temperature'),'\n')) {
			let m=match(line,/^(-?[0-9]+) (.+)$/);
			if (!m || int(m[1]) < -40000 || int(m[1]) > 150000) continue;
			let name=lc(m[2]);
			if (match(name,/wifi|wi-fi|wlan|gpu|modem|radio|phy[0-9]/)) continue;
			if (match(name,/cpu|package|coretemp|k10temp|zenpower|tctl|tdie|x86_pkg_temp/)) {
				row.cputemp=int(m[1])/1000.0;
				break;
			}
			if (match(name,/(^|[^a-z])soc([^a-z]|$)/)) soc=int(m[1])/1000.0;
		}
		if (row.cputemp==null && soc!=null) row.cputemp=soc;
	}
	if (has('heat')) {
		let hottest;
		for (let file in fs.glob('/sys/class/thermal/thermal_zone*/temp') || []) {
			let t=counter(file);
			if (t!=null && t<=160000 && (hottest==null || t>hottest)) hottest=t;
		}
		if (hottest!=null) set(row,'heat',hottest/1000.0);
	}
	if (any('load load5 load15 threads')) {
		let f=split(fs.readfile('/proc/loadavg') || '',' ');
		if (length(f)>=4) {
			set(row,'load',+f[0]); set(row,'load5',+f[1]); set(row,'load15',+f[2]);
			set(row,'threads',int(split(f[3],'/')[1]));
		}
	}
	if (has('uptime')) set(row,'uptime',int(fs.readfile('/proc/uptime'))/3600.0);
	if (has('processes')) set(row,'processes',length(fs.glob('/proc/[0-9]*') || []));
	if (has('services')) {
		let services=parse(command('ubus call service list')), count=0;
		for (let name,svc in services)
			for (let id,instance in svc.instances || {})
				if (instance.running) { count++; break; }
		if (length(keys(services))) set(row,'services',count);
	}
	if (any('ram available cached swap')) {
		let mem={};
		for (let line in split(fs.readfile('/proc/meminfo') || '','\n')) {
			let m=match(line,/^([A-Za-z]+):\s+([0-9]+)/);
			if (m) mem[m[1]]=int(m[2]);
		}
		if (mem.MemTotal && mem.MemFree!=null) set(row,'ram',100.0*(mem.MemTotal-mem.MemFree)/mem.MemTotal);
		if (mem.MemAvailable!=null) set(row,'available',mem.MemAvailable/1024.0);
		if (mem.Cached!=null) set(row,'cached',mem.Cached/1024.0);
		if (mem.SwapTotal) set(row,'swap',100.0*(mem.SwapTotal-mem.SwapFree)/mem.SwapTotal);
	}
	for (let key in ['flash','tmp']) if (has(key)) {
		let usage=match(command(key=='tmp'?'df -Pk /tmp':'df -Pk /'),/\s([0-9]+)%\s/);
		if (usage) set(row,key,int(usage[1]));
	}
	if (any('connections fill')) {
		let n=counter('/proc/sys/net/netfilter/nf_conntrack_count'), max=counter('/proc/sys/net/netfilter/nf_conntrack_max');
		set(row,'connections',n);
		if (n!=null && max) set(row,'fill',100.0*n/max);
	}
	if (has('dhcp')) {
		let leases=fs.readfile('/tmp/dhcp.leases');
		if (leases!=null) {
			let count=0;
			for (let line in split(leases,'\n'))
				if (match(line,/^[0-9]+ /) && (!int(line) || int(line)>time())) count++;
			set(row,'dhcp',count);
		}
	}
	if (any('wifi radios clientspeed')) {
		let devices=parse(command('ubus call iwinfo devices')).devices, seen={}, sum=0, rates=0, ok=false;
		if (devices) {
			set(row,'radios',length(devices));
			if (any('wifi clientspeed')) for (let dev in devices) {
				if (!match(dev,/^[a-zA-Z0-9_.-]+$/)) continue;
				let stations=parse(command("ubus call iwinfo assoclist '"+sprintf('%J',{device:dev})+"'")).results;
				if (!stations) continue;
				ok=true;
				for (let station in stations) {
					if (station.mac) seen[station.mac]=true;
					if (station.tx?.rate) { sum+=station.tx.rate; rates++; }
				}
			}
			if (ok) set(row,'wifi',length(keys(seen)));
			if (rates) set(row,'clientspeed',sum/(1000.0*rates));
		}
	}
}
// Не переносим разницу счётчиков между интерфейсами и загрузками.
function collectNet(row,state,dev,boot,now,lan) {
	const dir='/sys/class/net/'+dev+'/statistics/';
	const group=lan?'lan':'wan', prev=state[group], snap={dev,boot,t:now};
	let dt=prev ? now-prev.t : 0;
	for (let field in ['rx_bytes','tx_bytes','rx_packets','tx_packets','rx_errors','tx_errors','rx_dropped','tx_dropped']) {
		if (lan && index(field,'bytes')<0) continue;
		snap[field]=counter(dir+field);
	}
	if (prev && boot && prev.boot==boot && prev.dev==dev && dt>0) {
		for (let key,fields in {down:['rx_bytes'],up:['tx_bytes'],packets:['rx_packets','tx_packets'],errors:['rx_errors','tx_errors'],drops:['rx_dropped','tx_dropped']}) {
			if (lan && key!='down' && key!='up') continue;
			let diff=0;
			for (let field in fields) {
				if (snap[field]==null || prev[field]==null || snap[field]<prev[field]) { diff=null; break; }
				diff+=snap[field]-prev[field];
			}
			if (diff==null) continue;
			if (key=='down' || key=='up') set(row,lan?(key=='down'?'lanrx':'lantx'):key,diff*8.0/dt/1000000);
			else set(row,key,diff*1.0/dt);
		}
	}
	state[group]=snap;
}

function modem(row) {
	// Локальный адаптер имеет приоритет, например для температуры от производителя.
	let data=parse(fs.readfile('/var/run/dementre-modem.json'));
	if (data.time && data.time>=time()-120 && data.time<=time()+120) {
		row.signal=number(data.signal,0,100);
		row.rsrp=number(data.rsrp,-160,-20);
		row.sinr=number(data.sinr,-50,80);
		row.temp=number(data.temp,-60,160);
	}
	if (!fs.stat('/usr/bin/mmcli')) return;
	let id=match(command('mmcli -L --timeout=2'),/Modem\/([0-9]+)/);
	if (!id) return;
	let cmd='mmcli --timeout=2 -m '+id[1]+' -K';
	for (let line in split(command(cmd)+'\n'+command(cmd+' --signal-get'),'\n')) {
		let m=match(line,/\.(signal-quality\.value|lte\.rsrp|5g\.rsrp|lte\.snr|5g\.snr|5g\.sinr)\s*:\s*(-?[0-9.]+)/);
		if (!m) continue;
		if (index(m[1],'signal')==0) row.signal ??= number(m[2],0,100);
		else if (index(m[1],'rsrp')>=0) row.rsrp ??= number(m[2],-160,-20);
		else row.sinr ??= number(m[2],-50,80);
	}
}
const retention='/etc/dementre-retention';
// Число без суффикса совместимо с ранее сохранённым сроком в днях.
function validPeriod(value) {
	return type(value)=='string' && (match(value,/^[1-9][0-9]{0,2}$/) && int(value)<=365 ||
		match(value,/^([1-9]|1[0-2])m$/));
}
let lifetime=fs.readfile(retention);
if (!validPeriod(lifetime)) lifetime='1';

function oldestTime(now,days,months) {
	if (!months) return now-days*86400;
	// Сохраняем время UTC. Для 31 марта месяц назад — последний день февраля.
	let date=gmtime(now), day=date.mday;
	date.mon-=months;
	if (date.mon<1) { date.mon+=12; date.year--; }
	date.mon++;
	date.mday=0;
	let last=gmtime(timegm(date));
	last.mday=min(day,last.mday);
	return timegm(last);
}
const logs=[live,disk,period,selection,retention];

function cleanTemp() {
	for (let file in logs)
		if (fs.stat(file+'.new') && !fs.unlink(file+'.new')) exit(1);
}
function lowMemory() {
	let mem=fs.readfile('/proc/meminfo') || '';
	let total=match(mem,/MemTotal:\s+(\d+)/), available=match(mem,/MemAvailable:\s+(\d+)/);
	if (!total) return false;
	if (available) return +available[1]*10 < +total[1];
	let free=match(mem,/MemFree:\s+(\d+)/);
	if (!free) return false;
	let buffers=match(mem,/Buffers:\s+(\d+)/), cached=match(mem,/Cached:\s+(\d+)/);
	return (+free[1] + int(buffers?.[1] || 0) + int(cached?.[1] || 0))*10 < +total[1];
}
function lowSpace(dir) {
	let space=match(command('df -Pk '+dir),/\s([0-9]+)\s+[0-9]+\s+([0-9]+)\s+[0-9]+%\s/);
	return space && +space[2]*20 < +space[1];
}

// Старые замеры усредняем по часам. У каждого показателя свой счётчик
// наблюдений, поэтому пропущенные значения не превращаются в нули.
function accumulate(point,row,bucket) {
	point.t=row.t;
	for (let k,v in row) {
		if (k=='t' || k=='first' || k=='step') continue;
		if (k=='dev' || k=='other') {
			if (!point[k]) point[k]=v;
			else if (point[k]!=v) point[k]='Разные аплинки';
			continue;
		}
		if (v==null) continue;
		let b=bucket[k] ??= {sum:0,count:0};
		b.sum+=v;
		b.count++;
		let avg=b.sum*1.0/b.count;
		point[k]=int(avg*100+(avg<0?-0.5:0.5))/100.0;
	}
}

function archive(state,row) {
	let point=state.hours[-1];
	if (!point || point.step!=3600 || int(point.t/3600)!=int(row.t/3600)) {
		point={t:row.t, first:row.t, step:3600};
		push(state.hours,point);
		state.bucket={};
	}
	accumulate(point,row,state.bucket);
}

// Объединяем только завершённые сутки, чтобы архив за год оставался небольшим.
function compact(hours,now) {
	let end=(int(now/86400)-30)*86400, offset=0;
	while (hours[offset]?.step==86400) offset++;
	if (!hours[offset] || hours[offset].t>=end) return hours;
	let result=slice(hours,0,offset), point, bucket;
	for (; offset<length(hours) && hours[offset].t<end; offset++) {
		let row=hours[offset];
		if (!point || int(row.t/86400)!=int(point.t/86400)) {
			point={t:row.t, first:row.first ?? row.t, step:86400};
			push(result,point);
			bucket={};
		}
		accumulate(point,row,bucket);
	}
	return [...result,...slice(hours,offset)];
}

let now=time(), mode=ARGV[0], keep=!!fs.stat(disk);
let savedPeriod=fs.readfile(period) || '10';
// Переход с режима «На странице» без изменения интервала и без записи во флеш.
let seconds=savedPeriod=='0' ? 10 : (index(['10','60','300'],savedPeriod)>=0 ? int(savedPeriod) : -1);
// Оцениваем доступную память до разбора архива.
let ramLow=mode!='read' && mode!='history' && lowMemory();
let state=parse(fs.readfile(live) || fs.readfile(disk));
if (type(state?.rows)!='array' || mode=='reset') state={rows:[]};
state.hours ??= [];
if (mode=='prune') {
	for (let name in ['rows','hours']) {
		let rows=[];
		for (let row in state[name]) {
			let used=false;
			for (let key in allowed) {
				if (!has(key)) {
					delete row[key];
					if (state.bucket) delete state.bucket[key];
				} else if (row[key]!=null) used=true;
			}
			if (!has('latency')) {
				delete row.secondary; delete row.other;
				if (state.bucket) delete state.bucket.secondary;
			} else if (row.secondary!=null) used=true;
			if (!any('latency loss down up packets errors drops volume')) delete row.dev;
			if (used) push(rows,row);
		}
		state[name]=rows;
	}
	if (!has('volume')) { delete state.rx; delete state.tx; delete state.base; delete state.month; }
	if (!has('loss')) { delete state.probes; delete state.probeDev; }
	if (!has('cpu')) delete state.processor;
	if (!any('down up packets errors drops')) delete state.wan;
	if (!any('lanrx lantx')) delete state.lan;
}
if (mode=='clean') { cleanTemp(); mode='read'; }
if (mode=='configure') {
	let cfg=json(fs.stdin.read('all'));
	let nextPeriod=lifetime;
	if (cfg.months!=null && cfg.months!='0') {
		if (type(cfg.months)!='string' || (cfg.days!=null && cfg.days!='0')) exit(1);
		nextPeriod=cfg.months+'m';
	} else if (cfg.days!=null) {
		if (type(cfg.days)!='string' || !match(cfg.days,/^[0-9]+$/)) exit(1);
		nextPeriod=cfg.days;
	}
	if (!validPeriod(nextPeriod)) exit(1);
	if (index(['-1','0','10','60','300'],cfg.seconds)<0 || type(cfg.keep)!='bool') exit(1);
	if (cfg.metrics!=null) {
		if (type(cfg.metrics)!='string' || length(cfg.metrics)>512) exit(1);
		let next=split(cfg.metrics,',');
		for (let i,k in next) if (index(allowed,k)<0 || index(next,k)!=i) exit(1);
		if (!length(next)) exit(1);
		if (has('volume')!= (index(next,'volume')>=0)) delete state.base;
		if (join(' ',next)!=join(' ',enabled)) {
			delete state.wan; delete state.lan;
			if (index(next,'loss')<0) delete state.probes;
		}
		if (has('cpu')!= (index(next,'cpu')>=0)) delete state.processor;
		enabled=next;
		if (fs.readfile(selection)!=join(' ',enabled)) write(selection,join(' ',enabled));
	}
	if (seconds<0 || int(cfg.seconds)<0) {
		delete state.base; delete state.lan; delete state.wan; delete state.processor;
	}
	if (seconds>0) for (let row in state.rows) row.step ??= seconds;
	seconds=cfg.seconds=='0' ? 10 : int(cfg.seconds);
	if (lifetime!=nextPeriod) { lifetime=nextPeriod; write(retention,lifetime); }
	if (fs.readfile(period)!=''+seconds) write(period,''+seconds);
	if (keep && !cfg.keep && !fs.unlink(disk)) exit(1);
	keep=cfg.keep;
}
// Проверяем срок при каждом просмотре, после смены настроек и в фоне.
let months=match(lifetime,/m$/) ? int(substr(lifetime,0,-1)) : 0;
let days=months ? 0 : int(lifetime);
let cutoff=oldestTime(now,days,months);
let expired=false;
for (let name in ['rows','hours']) {
	let data=state[name], n=0;
	while (n<length(data) && (data[n].first ?? data[n].t)<cutoff) n++;
	if (n) { state[name]=slice(data,n); expired=true; }
}
if (mode!='read' && mode!='history' && (months>0 || days>30)) {
	let compacted=compact(state.hours,now);
	if (compacted!==state.hours) { state.hours=compacted; expired=true; }
}
// Не передаём весь архив каждый раз при обновлении страницы.
// Листаем от последней точки назад, независимо от сдвига начала истории.
if (mode=='history') {
	let before=json(fs.stdin.read('all')).before;
	if (type(before)!='string' || !match(before,/^[0-9]{1,12}$/)) exit(1);
	let end=length(state.hours);
	while (end && state.hours[end-1].t>=int(before)) end--;
	let start=end>180 ? end-180 : 0;
	print(sprintf('%J',{hours:slice(state.hours,start,end)}));
	exit(0);
}
if (!length(state.hours) || state.hours[-1].step==86400) delete state.bucket;
let paused=false, diskLow=false, tmpLow=false;
if (mode!='read') {
	tmpLow=lowSpace('/tmp');
	diskLow=keep && lowSpace('/etc');
	paused=ramLow || tmpLow;
	if (paused || diskLow) cleanTemp();
	if (paused) {
		// Освобождаем ОЗУ, оставляя настройки и месячные итоги трафика.
		state={rows:[],hours:[],month:state.month,rx:state.rx,tx:state.tx,saved:state.saved};
	}
	state.pressure=ramLow ? 'ram' : tmpLow ? 'tmp' : diskLow ? 'disk' : '';
	if (keep && (paused || diskLow) && fs.stat(disk)?.size!=2) {
		// Маркер сохраняет выбор «Хранить после перезагрузки» без старых точек.
		// При нехватке места не создаём вторую копию на том же разделе.
		if (fs.writefile(disk,'{}')!=2 && fs.stat(disk)?.size!=0) exit(1);
	}
}
let last=state.rows[-1];
// После перезагрузки ждём синхронизации часов, не стирая историю.
if (!paused && mode=='sample' && seconds>0 && (!last || now-last.t>=9)) {
	let row={t:now,step:seconds}, month=trim(command('date +%Y-%m'));
	if (last && now-last.t>seconds*2) {
		delete state.lan; delete state.wan; delete state.processor;
	}
	let boot=fs.readfile('/proc/sys/kernel/random/boot_id');
	systemMetrics(row,state,boot);
	let dump=any('volume latency loss down up packets errors drops lanrx lantx') ? parse(command('ubus call network.interface dump')) : {};
	let best, cost, other, otherCost;
	for (let iface in dump.interface || []) {
		if (!iface.up || !match(iface.l3_device || '',/^[a-zA-Z0-9_.-]+$/)) continue;
		if (iface.interface=='lan' && any('lanrx lantx')) collectNet(row,state,iface.l3_device,boot,now,true);
		for (let route in iface.route || []) {
			if (route.mask!=0 || route.target!='0.0.0.0' || (route.table && route.table!=254)) continue;
			let metric=route.metric ?? iface.metric ?? 0;
			if (iface.l3_device==best || iface.l3_device==other) continue;
			if (!best || metric<cost) {
				other=best; otherCost=cost;
				best=iface.l3_device; cost=metric;
			} else if (!other || metric<otherCost) {
				other=iface.l3_device; otherCost=metric;
			}
		}
	}
	if (best && any('down up packets errors drops')) collectNet(row,state,best,boot,now,false);
	if (best && has('volume')) {
		const dir='/sys/class/net/'+best+'/statistics/';
		let rx=fs.readfile(dir+'rx_bytes'), tx=fs.readfile(dir+'tx_bytes');
		if (rx && tx && boot) {
			if (state.month!=month) { state.month=month; state.rx=0; state.tx=0; state.base=null; }
			let b=state.base;
			if (b && b.boot==boot && b.dev==best && int(rx)>=b.rx && int(tx)>=b.tx) {
				state.rx+=int(rx)-b.rx;
				state.tx+=int(tx)-b.tx;
			}
			state.base={boot,dev:best,rx:int(rx),tx:int(tx)};
		}
		}
	if (best && any('down up packets errors drops latency loss volume')) row.dev=best;
	if (best && any('latency loss')) {
		let ping=match(command('ping -I '+best+' -c 1 -W 1 1.1.1.1'),/time[=<]([0-9.]+)/);
		if (has('latency') && ping) row.latency=+ping[1];
		if (has('loss')) {
			state.probes=(state.probeDev==best && state.probes) || [];
			state.probeDev=best;
			push(state.probes,ping?0:1);
			if (length(state.probes)>20) shift(state.probes);
			let missed=0;
			for (let miss in state.probes) missed+=miss;
			set(row,'loss',100.0*missed/length(state.probes));
		}
		if (other && has('latency')) {
			row.other=other;
			let alt=match(command('ping -I '+other+' -c 1 -W 1 1.1.1.1'),/time[=<]([0-9.]+)/);
			if (alt) row.secondary=+alt[1];
		}
	}
	if (any('signal rsrp sinr temp')) {
		let radio={};
		modem(radio);
		for (let k,v in radio) if (has(k) && v!=null) row[k]=v;
	}
	push(state.rows,row);
	if (length(state.rows)>240) archive(state,shift(state.rows));
} else if (mode=='sample' && !paused) mode='read';
if (mode!='read' && (mode!='maintenance' || expired || paused || diskLow)) {
	if (keep && !paused && !diskLow && (mode!='sample' || !state.saved || now-state.saved>=900 || now<state.saved)) {
		state.saved=now;
		write(disk,sprintf('%J',state));
	}
	// Если /tmp заполнен, для атомарной замены может не хватить даже одного блока.
	if (tmpLow && fs.stat(live)?.size>0) fs.unlink(live);
	write(live,sprintf('%J',state));
}
if (mode=='maintenance') exit(length(state.rows) || length(state.hours) ? 0 : 1);
if (ARGV[1]=='quiet') exit(0);
let trash=0;
for (let file in logs) trash+=fs.stat(file+'.new')?.size || 0;
const stats={rows:state.rows,hours:length(state.hours)?[state.hours[-1]]:[],
	hourCount:length(state.hours),oldest:state.hours[0]?.t,month:state.month,rx:state.rx,tx:state.tx};
print(sprintf('%J',{seconds,days,months,keep,stats,now,monthCutoff:oldestTime(now,0,1),pressure:state.pressure,enabled,trash,ramBytes:fs.stat(live)?.size || 0,diskBytes:fs.stat(disk)?.size || 0}));
