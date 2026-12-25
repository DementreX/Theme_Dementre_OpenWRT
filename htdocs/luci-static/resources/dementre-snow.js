'use strict';
'require baseclass';

// Рисуем кристалл один раз, затем меняем размер и угол при падении.
function crystal() {
	const sprite = document.createElement('canvas');
	sprite.width = sprite.height = 40;
	const ctx = sprite.getContext('2d');
	ctx.translate(20, 20);
	ctx.lineCap = 'round';
	ctx.lineWidth = 2.8;
	ctx.strokeStyle = '#e0f6ff';
	ctx.beginPath();
	for (let i = 0; i < 6; i++) {
		ctx.rotate(Math.PI / 3);
		ctx.moveTo(0, 0);
		ctx.lineTo(0, 18);
		ctx.moveTo(-5, 12);
		ctx.lineTo(0, 8);
		ctx.lineTo(5, 12);
	}
	ctx.stroke();
	return sprite;
}

function layer(id) {
	const canvas = document.createElement('canvas');
	canvas.id = id;
	canvas.setAttribute('aria-hidden', 'true');
	document.body.appendChild(canvas);
	return canvas.getContext('2d');
}

function mount(snow, drifts, sideLayer) {
	if ((!snow && !drifts) || document.body.classList.contains('dm-winter')) return;
	document.body.classList.add('dm-winter');
	document.body.classList.toggle('dm-drifts', drifts);
	const sky = snow && layer('dm-snow');
	const bank = drifts && layer('dm-snowdrifts');
	if (!sky && !bank) return;
	const paintSky=sky && sideLayer?.(sky.canvas);
	const paintBank=bank && sideLayer?.(bank.canvas);

	const sprite = sky && crystal();
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const flakes = [];
	const step = 4;
	let width, height, limit, gradient, lastPoint;
	let depths = [];
	let time = 0, last = 0, frame = 0, growing = true;

	function resize() {
		const scale = Math.min(window.devicePixelRatio || 1, 1.5);
		for (const ctx of [sky, bank]) {
			if (!ctx) continue;
			const rect = ctx.canvas.getBoundingClientRect();
			width = rect.width;
			ctx.canvas.width = Math.round(width * scale);
			ctx.canvas.height = Math.round(rect.height * scale);
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			if (ctx === sky) height = rect.height;
			else limit = rect.height;
		}
		if (sky) {
			const count = Math.min(190, Math.ceil(width * height / 6200));
			flakes.length = Math.min(count, flakes.length);
			while (flakes.length < count) {
				flakes.push({ x: Math.random(), y: Math.random(),
					size: Math.random(), phase: Math.random() * 6.28 });
			}
		}
		if (bank) {
			// Храним высоты в долях, чтобы поворот телефона сохранял расчищенные участки.
			const n = Math.max(2, Math.ceil(width / step) + 1);
			depths = Array.from({ length: n }, (_, i) =>
				depths[Math.round(i / (n - 1) * (depths.length - 1))] ?? 0.045);
			gradient = bank.createLinearGradient(0, 0, 0, limit);
			gradient.addColorStop(0, '#d7f5ffcc');
			gradient.addColorStop(1, '#659bdb55');
			lastPoint = null;
			growing = true;
		}
		schedule();
	}

	function fall(dt) {
		sky.clearRect(0, 0, width, height);
		const wind = 7 * Math.sin(time * 0.35);
		for (const f of flakes) {
			const angle = time * 0.8 + f.phase;
			f.x = (f.x + dt * (wind + Math.sin(angle) * 11) / (width + 20) + 1) % 1;
			f.y += dt * (16 + 34 * f.size) / (height + 20);
			const x = f.x * (width + 20) - 10;
			const y = f.y * (height + 20) - 10;
			const depth = bank ? depths[Math.round(x / step)] || 0 : 0;
			if (y > height + 9 || (depth && y >= height - limit * depth)) {
				f.y = 0;
				f.x = Math.random();
				continue;
			}
			sky.globalAlpha = 0.22 + f.size * 0.55;
			if (f.size > 0.80) {
				const r = 5 + (f.size - 0.8) * 17;
				sky.save();
				sky.translate(x, y);
				sky.rotate(angle * 0.5);
				sky.drawImage(sprite, -r, -r, r * 2, r * 2);
				sky.restore();
			} else {
				sky.fillStyle = '#e0f6ff';
				sky.beginPath();
				sky.arc(x, y, 0.75 + f.size * 1.8, 0, 2 * Math.PI);
				sky.fill();
			}
		}
	}

	function accumulate(dt) {
		growing = false;
		bank.clearRect(0, 0, width, limit);
		bank.beginPath();
		bank.moveTo(0, limit);
		for (let i = 0; i < depths.length; i++) {
			const x = i * step;
			const cap = 0.63 + 0.17 * Math.cos(x / 54) + 0.1 * Math.sin(x / 23) + 0.055 * Math.cos(x / 12);
			depths[i] = Math.min(cap, depths[i] + dt * (0.012 + cap * 0.026));
			if (depths[i] < cap) growing = true;
			bank.lineTo(x, limit * (1 - depths[i]));
		}
		bank.lineTo(width, limit);
		bank.fillStyle = gradient;
		bank.fill();
		bank.strokeStyle = '#d9f6ffcc';
		bank.lineWidth = 1.5;
		bank.stroke();
	}

	function sweep(event) {
		if (event.clientY < window.innerHeight - limit) {
			lastPoint = null;
			return;
		}
		const rect = bank.canvas.getBoundingClientRect();
		const x = event.clientX - rect.left, y = rect.bottom - event.clientY;
		const moving = lastPoint && lastPoint.id === event.pointerId &&
			event.timeStamp - lastPoint.time < 120;
		const surface = depths[Math.floor(x / step)] * limit;
		if (y > limit || y < 0 || x < 0 || x >= width || y > (moving ? lastPoint.height : surface) + 2) {
			lastPoint = null;
			return;
		}
		// Соединяем соседние движения, чтобы быстрый взмах не оставлял островков.
		const prev = moving ? lastPoint.x : x;
		lastPoint = { x, time: event.timeStamp, id: event.pointerId,
			height: moving ? Math.max(lastPoint.height, surface) : surface };
		const left = Math.min(prev, x), right = Math.max(prev, x);
		const radius = 44;
		for (let i = Math.max(0, Math.floor((left - radius) / step)); i < depths.length && i * step <= right + radius; i++) {
			const distance = Math.max(left - i * step, i * step - right, 0);
			depths[i] = Math.min(depths[i], Math.pow(distance / radius, 2));
		}
		growing = true;
		schedule();
	}

	function schedule() {
		if (!frame && !document.hidden && width > 0)
			frame = requestAnimationFrame(draw);
	}

	function draw(now) {
		frame = 0;
		const elapsed = now - last;
		if (last && elapsed < (sky && !reduced ? 32 : 64)) return schedule();
		const dt = last ? Math.min(elapsed / 1000, 0.1) : 0;
		last = now;
		time += dt * (reduced ? 0.4 : 1);
		if (bank && growing) { accumulate(dt); paintBank?.(); }
		if (sky) { fall(dt * (reduced ? 0.4 : 1)); paintSky?.(); }
		if (sky || growing) schedule();
	}

	if (bank) document.addEventListener('pointermove', sweep, { passive: true, capture: true });
	document.addEventListener('visibilitychange', () => {
		cancelAnimationFrame(frame);
		frame = last = 0;
		if (!document.hidden && (sky || growing)) schedule();
	});
	window.addEventListener('resize', resize);
	resize();
}

return baseclass.extend({ mount });
