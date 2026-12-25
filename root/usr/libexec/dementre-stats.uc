// Храним только последние 240 точек. Счётчики месяца независимы от окна графиков.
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
let now=time(), mode=ARGV[0], keep=!!fs.stat(disk);
let seconds=int(fs.readfile(period) || '-1');
let state=parse(fs.readfile(live) || fs.readfile(disk));
if (!state.rows || mode=='reset') state={rows:[]};
if (mode=='configure') {
	let cfg=json(fs.stdin.read('all'));
	if (index(['-1','0','60','300'],cfg.seconds)<0 || type(cfg.keep)!='bool') exit(1);
	if (seconds<0 || int(cfg.seconds)<0) delete state.base;
	seconds=int(cfg.seconds);
	write(period,''+seconds);
	if (keep && !cfg.keep && !fs.unlink(disk)) exit(1);
	keep=cfg.keep;
}
let last=state.rows[-1];
if (mode=='sample' && seconds>=0 && (!last || now<last.t || now-last.t>=9)) {
	let row={t:now}, month=trim(command('date +%Y-%m'));
	if (last && now<last.t) state.rows=[];
	if (last && seconds==0 && now-last.t>30) delete state.base;
	let dump=parse(command('ubus call network.interface dump'));
	let best, cost, other, otherCost;
	for (let iface in dump.interface || []) {
		if (!iface.up || !match(iface.l3_device || '',/^[a-zA-Z0-9_.-]+$/)) continue;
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
	if (best) {
		const dir='/sys/class/net/'+best+'/statistics/';
		let rx=fs.readfile(dir+'rx_bytes'), tx=fs.readfile(dir+'tx_bytes');
		let boot=fs.readfile('/proc/sys/kernel/random/boot_id');
		if (rx && tx && boot) {
			if (state.month!=month) { state.month=month; state.rx=0; state.tx=0; state.base=null; }
			let b=state.base;
			if (b && b.boot==boot && b.dev==best && int(rx)>=b.rx && int(tx)>=b.tx) {
				state.rx+=int(rx)-b.rx;
				state.tx+=int(tx)-b.tx;
			}
			state.base={boot,dev:best,rx:int(rx),tx:int(tx)};
		}
		row.dev=best;
		let ping=match(command('ping -I '+best+' -c 1 -W 1 1.1.1.1'),/time[=<]([0-9.]+)/);
		if (ping) row.latency=+ping[1];
		if (other) {
			row.other=other;
			let alt=match(command('ping -I '+other+' -c 1 -W 1 1.1.1.1'),/time[=<]([0-9.]+)/);
			if (alt) row.secondary=+alt[1];
		}
	}
	modem(row);
	push(state.rows,row);
	if (length(state.rows)>240) shift(state.rows);
} else if (mode=='sample') mode='read';
if (mode!='read') {
	if (keep && (mode!='sample' || !state.saved || now-state.saved>=900 || now<state.saved)) {
		state.saved=now;
		write(disk,sprintf('%J',state));
	}
	write(live,sprintf('%J',state));
}
delete state.base;
print(sprintf('%J',{seconds,keep,stats:state}));
