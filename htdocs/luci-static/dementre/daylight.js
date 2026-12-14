'use strict';

// Применяем режим до отрисовки страницы, в том числе на экране входа.
(() => {
	const root = document.documentElement;
	let timer;

	function update() {
		clearTimeout(timer);
		const mode = root.dataset.dmMode;
		let light = mode === 'light' ? 1 : 0;
		if (mode === 'auto') {
			const now = new Date();
			const minute = now.getHours() * 60 + now.getMinutes();
			// Рассвет с 06 до 09, закат с 18 до 21 по часам браузера.
			light = Math.max(0, Math.min(1, (minute - 360) / 180, (1260 - minute) / 180));
			if (!document.hidden)
				timer = setTimeout(update, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
		}

		const dark = light < 0.5;
		const changed = root.dataset.darkmode !== String(dark);
		root.dataset.darkmode = String(dark);
		// В сумерках сближаем оттенки фона, сохраняя контраст текста.
		root.style.setProperty('--dm-twilight', (Math.min(light, 1 - light) * 200).toFixed(2) + '%');
		if (changed) {
			if (document.querySelector('.zm-wrap')) root.classList.toggle('zm-theme-dark', dark);
			document.dispatchEvent(new Event('dm-palette'));
		}
	}

	document.addEventListener('dm-mode', event => {
		root.dataset.dmMode = event.detail;
		update();
	});
	document.addEventListener('visibilitychange', update);
	window.addEventListener('pageshow', update);
	update();
})();
