'use strict';
'require view';
'require ui';
'require uci';
'require form';

const modes = { light: 'Светлая', dark: 'Тёмная', auto: 'Время суток' };
const wallpapers = {
	default: 'Стандартный', aurora: 'Северное сияние', peaks: 'Лунные горы',
	eclipse: 'Затмение', forest: 'Тихий лес', waves: 'Волны'
};

function choices(section, tab, key, title, description, items, fallback) {
	const field = section.taboption(tab, form.ListValue, key, title, description);
	field.widget = 'radio';
	field.orientation = 'vertical';
	field.rmempty = false;
	field.default = fallback;
	for (const [id, label] of Object.entries(items)) field.value(id, label);
	field.load = function(sectionId) {
		const id = form.ListValue.prototype.load.call(this, sectionId);
		return Object.prototype.hasOwnProperty.call(items, id) ? id : this.default;
	};
}

// При сохранении и сбросе LuCI заново создаёт поля формы.
const SettingsMap = form.Map.extend({
	async renderContents() {
		const element = await form.Map.prototype.renderContents.call(this);
		for (const radio of element.querySelectorAll('[data-name="mode"] input[type="radio"]')) {
			const tile = radio.closest('.cbi-radio');
			tile.parentElement.classList.add('dm-modes');
			tile.dataset.mode = radio.value;
			radio.setAttribute('aria-label', modes[radio.value]);
			const previewMode = () => {
				if (radio.checked) document.dispatchEvent(new CustomEvent('dm-mode', { detail: radio.value }));
			};
			radio.addEventListener('change', previewMode);
			previewMode();
		}
		const gallery = element.querySelector('[data-name="wallpaper"]');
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
		function block(title, names) {
			const rows = names.map(name => element.querySelector('[data-name="' + name + '"]').closest('.cbi-value'));
			const group = E('section', { class: 'dm-appearance-block' }, [E('h3', {}, [title])]);
			rows[0].before(group);
			group.append(...rows);
			return group;
		}
		block('Интерфейс', ['icons', 'indicators', 'dashboard']);
		block('Зимние эффекты', ['snow', 'snowdrifts']);
		const glass = block('Жидкое стекло', ['glass', 'transparency', 'sidebar_transparency']);
		block('Фоны', ['wallpaper']);
		const toggle = glass.querySelector('input[type="checkbox"]');
		function range(name, property) {
			const slider = glass.querySelector('[data-name="' + name + '"] input.cbi-input-text');
			const value = /^(?:[0-9]|[1-7][0-9]|8[0-5])$/.test(slider.value) ? slider.value : '55';
			const readonly = slider.disabled || slider.readOnly;
			slider.min = '0';
			slider.max = '85';
			slider.type = 'range';
			slider.value = value;
			slider.parentElement.classList.add('dm-glass-range');
			const output = E('output', { 'for': slider.id });
			slider.parentElement.appendChild(output);
			function preview() {
				document.body.style.setProperty(property, slider.value + '%');
				slider.disabled = readonly || !toggle.checked;
				output.value = slider.value + '%';
				slider.setAttribute('aria-valuetext', output.value);
			}
			toggle.addEventListener('change', preview);
			slider.addEventListener('input', preview);
			preview();
		}
		toggle.addEventListener('change', () => document.body.classList.toggle('dm-glass', toggle.checked));
		document.body.classList.toggle('dm-glass', toggle.checked);
		range('transparency', '--dm-transparency');
		range('sidebar_transparency', '--dm-sidebar-transparency');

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
		const top = document.getElementById('topmenu');
		if (top) top.addEventListener('dm-save-menu', event => {
			if (document.getElementById('dm-menu-scope').value === 'personal') {
				try {
					localStorage.setItem('dementre.menu.' + L.env.scriptname, event.detail);
				} catch {
					top.dispatchEvent(new Event('dm-reload-menu'));
					ui.addNotification(null, E('p', {}, ['Не удалось сохранить выбор в браузере.']));
				}
			} else {
				uci.set('dementre', 'main', 'sidebar_menu', event.detail);
				top.dataset.menu = event.detail;
				ui.addNotification(null, E('p', {}, ['Для сохранения общего меню нажмите «Сохранить и применить».']), 'info');
			}
		});
		const map = new SettingsMap('dementre', 'Настройки Dementre',
			'Оформление сохраняется на роутере. Для бокового меню можно выбрать персональный режим.');
		const section = map.section(form.NamedSection, 'main', 'theme');
		section.tab('appearance', 'Оформление');
		section.tab('sidebar', 'Боковое меню');
		const scope = section.taboption('sidebar', form.DummyValue, '_scope', 'Применять настройки меню',
			'Общий список сохранится после нажатия «Сохранить и применить». Личный список хранится в этом браузере и имеет приоритет над общим.');
		scope.renderWidget = function() {
			const nav = document.getElementById('topmenu');
			const key = 'dementre.personal.' + L.env.scriptname;
			const select = E('select', { id: 'dm-menu-scope', 'aria-label': 'Применять настройки меню' }, [
				E('option', { value: 'all' }, ['Для всех устройств']),
				E('option', { value: 'personal' }, ['Только для этого устройства'])
			]);
			try {
				if (localStorage.getItem(key) === '1') select.value = 'personal';
			} catch { select.disabled = true; }
			function sync() {
				if (!nav) return;
				nav.dataset.menu = uci.get('dementre', 'main', 'sidebar_menu') || '{}';
				nav.dispatchEvent(new Event('dm-reload-menu'));
			}
			select.addEventListener('change', () => {
				try {
					localStorage.setItem(key, select.value === 'personal' ? '1' : '0');
					sync();
				} catch {
					select.value = 'all';
					ui.addNotification(null, E('p', {}, ['Браузер заблокировал сохранение настроек.']));
				}
			});
			sync();
			return select;
		};
		const services = section.taboption('sidebar', form.DummyValue, '_services', 'Службы в боковом меню',
			'Вынесите установленные службы с интерфейсом LuCI в отдельные пункты.');
		services.renderWidget = function() {
			const button = E('button', { type: 'button', class: 'btn', id: 'dm-services', 'aria-haspopup': 'dialog' }, ['Выбрать службы']);
			button.addEventListener('click', () => {
				const nav = document.getElementById('topmenu');
				if (nav.dispatchEvent(new Event('dm-pin-services', { cancelable: true })))
					ui.showModal('Службы в боковом меню', [
						E('p', {}, ['Нет доступных служб с интерфейсом LuCI.']),
						E('button', { type: 'button', class: 'btn', click: () => ui.hideModal() }, ['Закрыть'])
					]);
			});
			return button;
		};
		const menu = section.taboption('sidebar', form.DummyValue, '_sidebar', 'Видимость пунктов',
			'Выберите видимые разделы и подпункты для выбранного режима.');
		menu.renderWidget = function() {
			const button = E('button', { type: 'button', class: 'btn', id: 'dm-menu-settings', 'aria-haspopup': 'dialog' }, ['Настроить меню']);
			const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			icon.setAttribute('viewBox', '0 0 24 24');
			icon.setAttribute('aria-hidden', 'true');
			const path = document.createElementNS(icon.namespaceURI, 'path');
			path.setAttribute('d', 'M10 2h4l.5 2.4 1.7.7 2-1.3 2.9 2.9-1.3 2 .7 1.7L23 11v3l-2.5.5-.7 1.7 1.3 2-2.9 2.9-2-1.3-1.7.7L14 23h-4l-.5-2.5-1.7-.7-2 1.3-2.9-2.9 1.3-2-.7-1.7L1 14v-3l2.5-.6.7-1.7-1.3-2 2.9-2.9 2 1.3 1.7-.7ZM16 12.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0');
			icon.append(path);
			button.prepend(icon);
			button.addEventListener('click', () => document.getElementById('topmenu').dispatchEvent(new Event('dm-edit-menu')));
			return button;
		};
		choices(section, 'appearance', 'mode', 'Режим темы',
			'В режиме «Время суток» тема светлеет с 06:00 до 09:00 и темнеет с 18:00 до 21:00 по времени этого устройства.',
			modes, 'dark');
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
		const glass = section.taboption('appearance', form.Flag, 'glass', 'Включить эффект',
			'Добавить полупрозрачные панели, мягкое размытие фона и блики по краям.');
		glass.default = glass.disabled;
		glass.rmempty = false;
		const amount = section.taboption('appearance', form.Value, 'transparency', 'Прозрачность панелей',
			'Чем выше значение, тем лучше виден фон. Текст и значки остаются непрозрачными.');
		amount.default = '55';
		amount.datatype = 'range(0,85)';
		amount.rmempty = false;
		const sidebar = section.taboption('appearance', form.Value, 'sidebar_transparency', 'Прозрачность бокового меню',
			'Откройте меню, чтобы увидеть результат. На телефоне подложка плотнее для читаемости.');
		sidebar.default = '55';
		sidebar.datatype = 'range(0,85)';
		sidebar.rmempty = false;
		choices(section, 'appearance', 'wallpaper', 'Фон интерфейса',
			'Выберите фон для всех страниц LuCI, включая вход. Чтобы оставить его, нажмите «Сохранить и применить».',
			wallpapers, 'default');
		return map.render();
	}
});
