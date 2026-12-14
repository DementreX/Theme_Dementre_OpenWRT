'use strict';
'require view';
'require form';

const wallpapers = {
	default: 'Стандартный', aurora: 'Северное сияние', peaks: 'Лунные горы',
	eclipse: 'Затмение', forest: 'Тихий лес', waves: 'Волны'
};

// При сохранении и сбросе LuCI заново создаёт поля формы.
const SettingsMap = form.Map.extend({
	async renderContents() {
		const element = await form.Map.prototype.renderContents.call(this);
		const gallery = element.querySelector('div[data-tab="wallpaper"]');
		for (const radio of gallery.querySelectorAll('input[type="radio"]')) {
			const tile = radio.closest('.cbi-radio');
			tile.parentElement.classList.add('dm-wallpapers');
			tile.dataset.dmWallpaper = radio.value;
			radio.setAttribute('aria-label', wallpapers[radio.value]);
			if (radio.checked) document.body.dataset.dmWallpaper = radio.value;
			radio.addEventListener('change', () => {
				if (radio.checked) document.body.dataset.dmWallpaper = radio.value;
			});
		}
		const tab = element.querySelector('div[data-tab="glass"]');
		const toggle = tab.querySelector('input[type="checkbox"]');
		const slider = tab.querySelector('input.cbi-input-text');
		const value = /^(?:[0-9]|[1-7][0-9]|8[0-5])$/.test(slider.value) ? slider.value : '55';
		const readonly = slider.disabled || slider.readOnly;

		// Сохраняем привязку штатного поля LuCI к UCI.
		slider.min = '0';
		slider.max = '85';
		slider.type = 'range';
		slider.value = value;
		slider.parentElement.classList.add('dm-glass-range');
		const output = E('output', { 'for': slider.id });
		slider.parentElement.appendChild(output);

		function preview() {
			document.body.classList.toggle('dm-glass', toggle.checked);
			document.body.style.setProperty('--dm-transparency', slider.value + '%');
			slider.disabled = readonly || !toggle.checked;
			output.value = slider.value + '%';
			slider.setAttribute('aria-valuetext', output.value);
		}
		toggle.addEventListener('change', preview);
		slider.addEventListener('input', preview);
		preview();

		// У поля и его контейнера разные идентификаторы.
		for (const row of element.querySelectorAll('.cbi-value')) {
			const input = row.querySelector('input[type="checkbox"], input[type="range"]');
			if (input) row.querySelector('.cbi-value-title').htmlFor = input.id;
		}
		return element;
	}
});

return view.extend({
	async render() {
		const map = new SettingsMap('dementre', 'Настройки Dementre',
			'Настройки действуют на всех устройствах, с которых вы открываете LuCI этого роутера.');
		const section = map.section(form.NamedSection, 'main', 'theme');
		section.tab('appearance', 'Оформление');
		section.tab('glass', 'Жидкое стекло');
		section.tab('wallpaper', 'Фоны');
		for (const [key, title, description, enabled = true] of [
			['icons', 'Значки подменю', 'Показывать значки слева от названий страниц.'],
			['indicators', 'Индикаторы Zapret Manager', 'Показывать состояние компонентов в боковом меню.'],
			['dashboard', 'Панель мониторинга', 'Показывать графики и показатели сети на странице «Статус → Обзор».'],
			['snow', 'Снегопад', 'Показывать падающие снежинки на фоне страниц LuCI.', false],
			['snowdrifts', 'Сугробы', 'Накапливать снег внизу экрана. Проведите по нему мышью или пальцем, чтобы расчистить.', false]
		]) {
			const flag = section.taboption('appearance', form.Flag, key, title, description);
			flag.default = enabled ? flag.enabled : flag.disabled;
			flag.rmempty = false;
		}
		const glass = section.taboption('glass', form.Flag, 'glass', 'Жидкое стекло',
			'Добавить полупрозрачные панели, мягкое размытие фона и блики по краям.');
		glass.default = glass.disabled;
		glass.rmempty = false;
		const amount = section.taboption('glass', form.Value, 'transparency', 'Прозрачность панелей',
			'Чем выше значение, тем лучше виден фон. Текст и значки остаются непрозрачными.');
		amount.default = '55';
		amount.datatype = 'range(0,85)';
		amount.rmempty = false;
		const wallpaper = section.taboption('wallpaper', form.ListValue, 'wallpaper', 'Фон интерфейса',
			'Выберите фон для всех страниц LuCI, включая вход. Чтобы оставить его, нажмите «Сохранить и применить».');
		wallpaper.widget = 'radio';
		wallpaper.orientation = 'vertical';
		wallpaper.rmempty = false;
		wallpaper.default = 'default';
		for (const [id, title] of Object.entries(wallpapers)) wallpaper.value(id, title);
		wallpaper.load = function(sectionId) {
			const id = form.ListValue.prototype.load.call(this, sectionId);
			return Object.prototype.hasOwnProperty.call(wallpapers, id) ? id : this.default;
		};
		return map.render();
	}
});
