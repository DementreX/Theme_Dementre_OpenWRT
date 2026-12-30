'use strict';
'require baseclass';

function mount(options,sideLayer) {
	if (document.getElementById('dm-effects')) return;
	const canvas = document.createElement('canvas');
	canvas.id = 'dm-effects';
	canvas.setAttribute('aria-hidden', 'true');
	document.body.classList.add('dm-effects');
	document.body.appendChild(canvas);
	const ctx = canvas.getContext('2d');
	const paintSide=sideLayer?.(canvas);
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const rand = Math.random, tau = 2 * Math.PI;
	const layers = [];
	let w, h, frame = 0, last = 0, time = 0, pointer;
	const enabled = key => options[key] === '1';

	function line(x,y,u,v,color,width=1) {
		ctx.beginPath();
		ctx.moveTo(x,y);
		ctx.lineTo(u,v);
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.stroke();
	}
	function dot(x,y,r,color) {
		ctx.beginPath();
		ctx.arc(x,y,r,0,tau);
		ctx.fillStyle = color;
		ctx.fill();
	}
	// Доли ширины и высоты позволяют менять ориентацию без перезапуска.
	function particles(key, count, draw) {
		if (!enabled(key)) return;
		const items = Array.from({length:count}, () => ({
			x:rand(), y:rand(), size:0.35+rand()*0.65, angle:rand()*tau
		}));
		layers.push(dt => {
			const n = Math.ceil(count*Math.min(1,Math.max(0.35,w*h/1000000)));
			for (let i=0;i<n;i++) {
				const p = items[i];
				draw(p,p.x*w,p.y*h,dt,items,i);
				p.x = (1+p.x)%1;
				p.y = (1+p.y)%1;
			}
		});
	}

	if (enabled('aurora')) layers.push(() => {
		for (let band=0;band<3;band++) {
			const color = ['58,245,181','78,185,255','163,111,255'][band];
			const phase = time*0.25 + band*2;
			for (let x=0;x<w;x+=5) {
				const a = x/w*7;
				const y = h*(0.34+band*0.09+0.12*Math.sin(a+phase)+0.05*Math.cos(2*a-phase));
				const g = ctx.createLinearGradient(0,y-h*0.38,0,y+h*0.08);
				g.addColorStop(0,'rgba('+color+',0)');
				g.addColorStop(0.78,'rgba('+color+','+(0.19+0.05*Math.sin(13*a+phase))+')');
				g.addColorStop(1,'rgba('+color+',0)');
				ctx.fillStyle = g;
				ctx.fillRect(x,y-h*0.38,5,h*0.46);
			}
		}
	});
	particles('stars',220,(p,x,y)=>{
		ctx.globalAlpha = 0.55+0.35*Math.sin(time*p.size*2+p.angle);
		dot(x,y,1.45*p.size,'#d7eaff');
	});
	if (enabled('stars')) {
		let next = 1, start;
		layers.push(()=>{
			if (time < next) return;
			if (time-next>1.3) { next=time+3+rand()*6; start=null; return; }
			start ??= [w*(0.45+rand()*0.55),h*rand()*0.32];
			const x=start[0]-(time-next)*370, y=start[1]+(time-next)*220;
			const g=ctx.createLinearGradient(x,y,x+114,y-68);
			g.addColorStop(0,'#efffff');
			g.addColorStop(1,'#80cfff00');
			line(x,y,x+114,y-68,g,1.6);
		});
	}
	particles('rain',180,(p,x,y,dt)=>{
		line(x,y,x-4*p.size,y+23*p.size,'#99cfff60');
		p.y+=dt*690*p.size/h;
		p.x-=dt*120*p.size/w;
	});
	particles('rain',48,(p,x,y,dt)=>{
		const r=4*p.size;
		ctx.beginPath();
		ctx.ellipse(x,y,r,r*1.35,0,0,tau);
		ctx.strokeStyle='#b8e4ff66';
		ctx.lineWidth=1;
		ctx.stroke();
		dot(x-r*0.35,y-r*0.6,r*0.28,'#efffffbb');
		p.y+=dt*32*p.size*Math.max(0,Math.sin(time+p.angle))/h;
	});
	if (enabled('web') || enabled('leaves') || enabled('fireflies')) {
		document.addEventListener('pointermove',e=>{
			const b=canvas.getBoundingClientRect();
			pointer={x:e.clientX-b.left,y:e.clientY-b.top,until:time+1.6};
		},{passive:true,capture:true});
	}
	particles('web',68,(p,x,y,dt,items,i)=>{
		p.x+=dt*16*Math.cos(p.angle)/w;
		p.y+=dt*16*Math.sin(p.angle)/h;
		function link(u,v,r) {
			const distance=Math.hypot(u-x,v-y);
			if (distance<r) line(x,y,u,v,'rgba(84,202,255,'+0.7*(1-distance/r)+')');
		}
		for (let j=0;j<i;j++) link(items[j].x*w,items[j].y*h,160);
		if (pointer) link(pointer.x,pointer.y,210);
		dot(x,y,2*p.size,'#60dcef');
	});
	function repel(p,x,y,dt) {
		if (!pointer) return;
		const dx=x-pointer.x, dy=y-pointer.y;
		const force=dt*6*Math.max(0,1-Math.hypot(dx,dy)/135);
		p.x+=dx*force/w;
		p.y+=dy*force/h;
	}
	particles('leaves',44,(p,x,y,dt)=>{
		repel(p,x,y,dt);
		p.y+=dt*64*p.size/h;
		p.x+=dt*(22+48*Math.cos(time+p.angle))/w;
		ctx.save();
		ctx.translate(x,y);
		ctx.rotate(p.angle+time*0.9);
		ctx.scale(p.size,p.size*(0.65+0.35*Math.sin(time*2+p.angle)));
		ctx.beginPath();
		ctx.moveTo(-11,0);
		ctx.quadraticCurveTo(0,-12,12,0);
		ctx.quadraticCurveTo(0,12,-11,0);
		ctx.fillStyle=p.size>0.72?'#e37435dd':'#efb645dd';
		ctx.fill();
		line(-14,0,7,0,'#873607aa');
		ctx.restore();
	});
	particles('fireflies',55,(p,x,y,dt)=>{
		repel(p,x,y,dt);
		p.x+=dt*20*Math.cos(time*0.64+p.angle)/w;
		p.y+=dt*24*Math.sin(time*p.size+p.angle)/h;
		ctx.globalAlpha=0.6+0.38*Math.sin(time*2+p.angle);
		const g=ctx.createRadialGradient(x,y,0,x,y,17);
		g.addColorStop(0,'#ffff94');
		g.addColorStop(0.17,'#dafa6977');
		g.addColorStop(1,'#96fa4900');
		dot(x,y,17,g);
	});
	const ambient=layers.length;
	// На форме входа потоки декоративные, без измерений и запросов к роутеру.
	const preview = enabled('flows') && document.body.classList.contains('dm-auth');
	let expires=0, speeds=preview ? [90,65] : [0,0];
	if (enabled('flows') && !preview) document.addEventListener('dm-traffic',e=>{
		speeds=e.detail.map(v=>v>0?Math.min(600,45+95*Math.log1p(v)):0);
		expires=performance.now()+6500;
		if (!ambient && !speeds.some(Boolean)) { ctx.clearRect(0,0,w,h); paintSide?.(); }
		schedule();
	});
	particles('flows',82,(p,x,y,dt,items,i)=>{
		const dir=i%2, speed=speeds[dir];
		if (!speed) return;
		const sign=dir?-1:1;
		p.x+=sign*dt*speed*p.size/w;
		const tail=x-sign*(12+speed/10)*p.size;
		const g=ctx.createLinearGradient(tail,y,x,y);
		g.addColorStop(0,'transparent');
		g.addColorStop(1,dir?'#b496ff':'#43efcb');
		line(tail,y,x,y,g,2);
	});

	function schedule() {
		if (!frame && !document.hidden && w && h && (ambient || speeds.some(Boolean)))
			frame=requestAnimationFrame(draw);
	}
	function draw(now) {
		frame=0;
		if (last && reduced.matches && now-last < 80) return schedule();
		const dt=last ? Math.min(0.1,(now-last)/1000)*(reduced.matches?0.25:1) : 0;
		last=now;
		time+=dt;
		if (pointer && pointer.until<time) pointer=null;
		if (!preview && now>expires) speeds[0]=speeds[1]=0;
		ctx.clearRect(0,0,w,h);
		for (const layer of layers) {
			ctx.globalAlpha=1;
			layer(dt);
		}
		paintSide?.();
		schedule();
	}
	function resize() {
		w=canvas.width=canvas.clientWidth;
		h=canvas.height=canvas.clientHeight;
		schedule();
	}
	window.addEventListener('resize',resize);
	document.addEventListener('visibilitychange',()=>{
		cancelAnimationFrame(frame);
		frame=last=0;
		schedule();
	});
	resize();
}
return baseclass.extend({ mount });
