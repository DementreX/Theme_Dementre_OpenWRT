'use strict';
'require view';
'require ui';
'require uci';
'require form';
'require rpc';
'require dementre-icons as navicons';

// Не превышаем лимит HTTP ubus (64 КиБ) даже на штатном uhttpd.
const beginWallpaper = rpc.declare({ object: 'dementre.wallpaper', method: 'begin', expect: { '': {} } });
const appendWallpaper = rpc.declare({ object: 'dementre.wallpaper', method: 'append', params: ['token', 'index', 'image'], expect: { '': {} } });
const commitWallpaper = rpc.declare({ object: 'dementre.wallpaper', method: 'replace', params: ['token', 'color'], expect: { '': {} } });
const abortWallpaper = rpc.declare({ object: 'dementre.wallpaper', method: 'abort', params: ['token'], expect: { '': {} } });
async function replaceWallpaper(image, color) {
	const session = await beginWallpaper();
	const token = session?.token;
	if (session?.status !== 'ready' || !/^[0-9a-f]{32}$/.test(token || '')) throw new Error('Не удалось начать загрузку. Проверьте доступ к роутеру.');
	try {
		for (let offset=0,index=0; offset<image.length; offset+=32768,index++) {
			const result = await appendWallpaper(token,index,image.slice(offset,offset+32768));
			if (result?.status !== 'appended') throw new Error('Не удалось сохранить изображение. Проверьте свободное место и повторите попытку.');
		}
		const result = await commitWallpaper(token,color);
		if (result?.status !== 'saved') throw new Error('Не удалось сохранить изображение. Проверьте свободное место и повторите попытку.');
		return result;
	} catch (error) {
		try { await abortWallpaper(token); } catch {}
		throw error;
	}
}
const removeWallpaper = rpc.declare({ object: 'dementre.wallpaper', method: 'remove', expect: { '': {} } });

const styles=window.dmStyles || {};
const iconStyles = navicons.styles;

function iconPreviews(element) {
	const nav = document.getElementById('topmenu');
	const motion = element.querySelector('[data-name="icon_motion"] input[type=checkbox]');
	for (const radio of element.querySelectorAll('[data-name="icon_style"] input[type=radio]')) {
		const tile = radio.closest('.cbi-radio');
		if (!tile) continue;
		tile.parentElement.classList.add('dm-styles','dm-icon-styles');
		const label = iconStyles[radio.value];
		radio.setAttribute('aria-label',label);
		const preview = E('span',{class:'dm-icon-demo','aria-hidden':'true','data-icon-style':radio.value});
		for (const name of ['status','system','network']) preview.append(navicons.create(name));
		tile.append(preview,E('span',{class:'dm-style-name'},[label]));
		const apply = () => { if (radio.checked && nav) nav.dataset.iconStyle=radio.value; };
		radio.addEventListener('change',apply);
		apply();
	}
	function animate() {
		const mode = motion.checked ? '1' : '0';
		if (nav) nav.dataset.iconMotion = mode;
		for (const group of element.querySelectorAll('.dm-icon-styles')) group.dataset.iconMotion=mode;
	}
	motion.addEventListener('change',animate);
	animate();
}

const widgetStyles = { theme:'Как в панели', mist:'Пастель', slate:'Графит', paper:'Минимализм', oled:'AMOLED', console:'Терминал' };
const chartStyles = { theme:'Как в панели', line:'Линии', area:'С заливкой', steps:'Ступени', contrast:'Высокий контраст' };

// Обе группы показывают комбинацию с текущим выбором во второй группе.
function widgetPreviews(element) {
	const groups = [['widget_style',widgetStyles], ['chart_style',chartStyles]];
	const selected = [], previews = [];
	function render() {
		const [widgets,charts] = selected;
		document.documentElement.dataset.dmWidgets = widgets;
		document.documentElement.dataset.dmCharts = charts;
		for (const {sample,group,value} of previews) {
			sample.dataset.dmWidgets = group === 0 ? value : widgets;
			const kind = sample.dataset.dmCharts = group === 1 ? value : charts;
			const step = kind === 'steps';
			const rx = step ? 'M0 29H22V19H43V26H58V6H82V18H100V12H120' : 'M0 29L22 19 43 26 58 6 82 18 100 12 120 16';
			const tx = step ? 'M0 34H22V30H43V36H69V24H90V29H120' : 'M0 34L22 30 43 36 69 24 90 29 120 23';
			sample.querySelector('.dm-sample-fill').setAttribute('d',rx+'V40H0Z');
			sample.querySelector('.dm-sample-rx').setAttribute('d',rx);
			sample.querySelector('.dm-sample-tx').setAttribute('d',tx);
		}
	}
	groups.forEach(([key,options],group) => {
		selected[group] = 'theme';
		for (const radio of element.querySelectorAll('[data-name="'+key+'"] input[type=radio]')) {
			const tile = radio.closest('.cbi-radio'), value = radio.value;
			if (!tile) continue;
			tile.parentElement.classList.add('dm-styles','dm-widget-styles');
			radio.setAttribute('aria-label',options[value]);
			const sample = E('span',{class:'dm-sample','aria-hidden':'true'});
			sample.innerHTML = '<span>Приём</span><strong>42,8 <small>Мбит/с</small></strong>' +
				'<svg viewBox="0 0 120 40" preserveAspectRatio="none"><path class="dm-sample-fill"/>' +
				'<path class="dm-sample-rx"/><path class="dm-sample-tx"/></svg>';
			tile.append(sample,E('span',{class:'dm-style-name'},[options[value]]));
			previews.push({sample,group,value});
			if (radio.checked) selected[group] = value;
			radio.addEventListener('change', () => {
				if (radio.checked) { selected[group] = value; render(); }
			});
		}
	});
	render();
}

const positions = { side:'Слева', top:'Сверху' };
const modes = { light: 'Светлая', dark: 'Тёмная', auto: 'Время суток' };
const wallpaperKey = id => id==='classic' ? 'wallpaper' : 'wallpaper_'+id;
const wallpapers = {
	default: 'Фон стиля', aurora: 'Северное сияние', peaks: 'Лунные горы',
	eclipse: 'Затмение', forest: 'Тихий лес', waves: 'Волны',
	sunset: 'Закат', ocean: 'Глубина океана', desert: 'Песчаные дюны', sakura: 'Сакура', nebula: 'Космическая туманность', cyber: 'Киберпанк', glacier: 'Ледник', graphite: 'Графит', emerald: 'Изумруд', abstract: 'Абстрактные ленты', custom: 'Свой фон'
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
	return field;
}

// При сохранении и сбросе LuCI заново создаёт поля формы.
const SettingsMap = form.Map.extend({
	save(callback, silent) {
		// LuCI вызывает обработчик после успешной проверки всех полей.
		return form.Map.prototype.save.call(this, async () => {
			if (callback) await callback();
			if (this.processing) throw new Error('Дождитесь обработки изображения.');
			if (this.pendingPhoto === undefined) return;
			const photo = this.pendingPhoto;
			let result;
			if (photo) {
				if (!Object.values(this.pictures).includes('custom')) return;
				result = await replaceWallpaper(photo.encoded, photo.color);
			} else {
				result = await removeWallpaper();
				if (result?.status !== 'removed') throw new Error('Не удалось удалить фон с роутера.');
			}
			document.dispatchEvent(new CustomEvent('dm-appearance', { detail: {
				preview: undefined, customColor: result.color || '', customRevision: result.revision || ''
			} }));
			this.pendingPhoto = undefined;
		}, silent);
	},

	async renderContents() {
		this.pendingPhoto = undefined;
		this.processing = false;
		document.dispatchEvent(new CustomEvent('dm-appearance', { detail: { preview: undefined } }));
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
		for (const [option, attribute] of [['menu_position','dmMenu'], ['menu_position_mobile','dmMenuMobile']]) {
			const row = element.querySelector('[data-name="' + option + '"]');
			const device = row.querySelector('.cbi-value-title').textContent.trim();
			for (const radio of row.querySelectorAll('input[type=radio]')) {
				const tile = radio.closest('.cbi-radio');
				tile.parentElement.classList.add('dm-positions','dm-modes');
				radio.setAttribute('aria-label', device + ' — ' + positions[radio.value]);
				tile.dataset.position = radio.value;
				const apply = () => {
					if (radio.checked) document.body.dataset[attribute] = radio.value;
				};
				radio.addEventListener('change',apply);
				apply();
			}
		}
		widgetPreviews(element);
		iconPreviews(element);
		const nav = document.getElementById('topmenu');
		const indicators = element.querySelector('[data-name="indicators"] input[type=checkbox]');
		if (nav && indicators) {
			const sync = () => { nav.dataset.indicators = indicators.checked ? '1' : '0'; };
			indicators.addEventListener('change', sync);
			sync();
		}
		// В старых конфигурациях wallpaper остаётся фоном обычного Dementre.
		const gallery = element.querySelector('[data-name="wallpaper"]');
		const motionRow = element.querySelector('[data-name="wallpaper_motion"]');
		const motion = motionRow.querySelector('input[type="checkbox"]');
		const motionNote = motionRow.querySelector('.cbi-value-description');
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
		function previewMotion() {
			document.body.dataset.dmMotion = motion.checked ? '1' : '0';
			const animated = styles[activeStyle]?.motion;
			motionNote.textContent = pictures[activeStyle] !== 'default'
				? 'Для анимации выберите «Фон стиля». Другие изображения остаются неподвижными.'
				: reduced.matches ? 'На этом устройстве включено уменьшение движения. Фон останется неподвижным.'
				: animated ? 'Включает движение на штатных фонах с анимацией, в том числе в стиле «' + styles[activeStyle].name + '».'
				: 'У этого стиля неподвижный фон. Настройка действует на стили с анимацией.';
		}
		motion.addEventListener('change', previewMotion);
		const hasFile = /^[0-9a-f]{64}$/.test(document.documentElement.dataset.dmCustomRevision || '');
		const pictures = this.pictures = Object.create(null);
		const minis = new Map();
		let activeStyle='classic';
		for (const id of new Set(['classic',...Object.keys(styles)])) {
			const name=this.data.get('dementre','main',wallpaperKey(id));
			pictures[id]=Object.prototype.hasOwnProperty.call(wallpapers,name) && (name!=='custom' || hasFile) ? name : 'default';
		}
		function setBackground(id,name) {
			pictures[id]=name;
			const mini=minis.get(id);
			if (mini) mini.dataset.dmWallpaper=name;
		}
		this.clearCustom=()=>{
			for (const id of Object.keys(pictures))
				if (pictures[id]==='custom') setBackground(id,'default');
		};
		let group;
		for (const radio of element.querySelectorAll('[data-name="skin"] input[type="radio"]')) {
			const style=styles[radio.value], tile=radio.closest('.cbi-radio');
			if (!style || !tile) continue;
			const list=tile.parentElement;
			list.classList.add('dm-styles');
			if (group!==style.group) {
				group=style.group;
				tile.before(E('h4',{},[group]));
			}
			tile.dataset.skin=radio.value;
			radio.setAttribute('aria-label',style.name);
			tile.style.setProperty('--mini-radius',Math.round(style.radius/2)+'px');
			const mini=E('span',{class:'dm-mini','aria-hidden':'true'});
			// Миниатюра состоит из элементов интерфейса и двух графиков.
			mini.innerHTML='<i><b></b><em></em><em></em><em></em><em></em></i>'+
				'<strong>OpenWrt</strong><small>CPU 32%</small><small>RAM 58%</small>'+
				'<svg viewBox="0 0 120 34" preserveAspectRatio="none"><path d="M0 26L12 21 21 24 30 9 39 15 47 7 55 18 67 21 76 9 83 11 96 4 106 18 120 9"/>'+
				'<path d="M0 30L15 25 24 27 36 20 46 28 59 23 73 25 82 18 93 23 110 17 120 23"/></svg><b></b>';
			mini.querySelector('b').append(E('img',{alt:''}));
			tile.append(mini,E('span',{class:'dm-style-name'},[style.name]));
			minis.set(radio.value,mini);
			setBackground(radio.value,pictures[radio.value]);
			function selectStyle() {
				if (!radio.checked) return;
				activeStyle=radio.value;
				const name=pictures[activeStyle];
				gallery.querySelector('input[value="'+name+'"]').checked=true;
				document.documentElement.dataset.dmWallpaper=name;
				document.dispatchEvent(new CustomEvent('dm-skin',{detail:activeStyle}));
				previewMotion();
			}
			radio.addEventListener('change',selectStyle);
			selectStyle();
		}
		// В обеих вкладках меняется одно поле UCI. Не создаём вторую настройку режима.
		if (minis.size) {
			const bar=E('div',{class:'dm-skin-modes',role:'group','aria-label':'Режим стилей'});
			const radios=element.querySelectorAll('[data-name="mode"] input[type=radio]');
			const sync=()=>radios.forEach((radio,i)=>bar.children[i].setAttribute('aria-pressed',String(radio.checked)));
			for (const radio of radios) {
				const button=E('button',{type:'button',class:'btn',click:()=>radio.click()},[modes[radio.value]]);
				button.disabled=radio.disabled;
				bar.append(button);
				radio.addEventListener('change',sync);
			}
			sync();
			element.querySelector('[data-name="skin"] .dm-styles').before(bar);
			function refreshMinis() {
				for (const [id,mini] of minis) {
					for (const key of ['page','panel','sidebar','accent','ink','muted','tx','row'])
						mini.parentElement.style.setProperty('--mini-'+key,styles[id][key]);
					mini.querySelector('img').src=window.dmLogo(id);
				}
			}
			this.stopMiniPreview?.();
			document.addEventListener('dm-mode-changed',refreshMinis);
			this.stopMiniPreview=()=>document.removeEventListener('dm-mode-changed',refreshMinis);
			refreshMinis();
		}
		for (const radio of gallery.querySelectorAll('input[type="radio"]')) {
			const tile = radio.closest('.cbi-radio');
			tile.parentElement.classList.add('dm-wallpapers');
			tile.dataset.dmWallpaper = radio.value;
			radio.setAttribute('aria-label', wallpapers[radio.value]);
			radio.addEventListener('change', () => {
				if (!radio.checked) return;
				setBackground(activeStyle,radio.value);
				previewMotion();
				previewPalette();
			});
		}
		this.customRadio = gallery.querySelector('input[value="custom"]');
		if (!hasFile) this.customRadio.disabled=true;
		this.removePhoto.disabled = this.readonly || !hasFile;
		const paletteRadios = element.querySelectorAll('[data-name="palette"] input[type="radio"]');
		// Ввод HEX остаётся штатным полем LuCI с проверкой перед сохранением.
		const editor = (field, key) => {
			const option = this.lookupOption(key, 'main')[0];
			const picker = E('input', { type: 'color', 'aria-label': option.title });
			const reset = E('button', { type: 'button', class: 'btn', title: option.default,
				'aria-label': 'Сбросить цвет «' + option.title + '»' }, ['Сбросить']);
			const group = E('div', { class: 'dm-hex' });
			field.before(group);
			group.append(picker, field, reset);
			field.maxLength = 7;
			field.placeholder = '#RRGGBB';
			field.setAttribute('aria-label', option.title + ' HEX');
			picker.disabled = reset.disabled = field.disabled || field.readOnly || !!this.readonly;
			const sync = () => {
				if (/^#[0-9a-f]{6}$/i.test(field.value)) {
					picker.value = field.value;
					previewPalette();
				}
			};
			const set = value => {
				field.value = value;
				field.dispatchEvent(new Event('input', { bubbles: true }));
				field.dispatchEvent(new Event('change', { bubbles: true }));
			};
			picker.value = field.value;
			picker.addEventListener('input', () => set(picker.value));
			picker.addEventListener('change', () => {
				if (field.value !== picker.value) set(picker.value);
			});
			field.addEventListener('input', sync);
			field.addEventListener('change', sync);
			reset.addEventListener('click', () => set(option.default));
			return picker;
		};
		const colors = {};
		for (const name of ['accent','surface','sidebar']) {
			const field = element.querySelector('[data-name="palette_'+name+'"] input.cbi-input-text');
			if (!field) continue;
			colors[name] = editor(field, 'palette_' + name);
		}
		const controlModes = {};
		for (const name of ["buttons","toggles","selectors"]) {
			const radios=element.querySelectorAll('[data-name="control_'+name+'"] input[type="radio"]');
			controlModes[name]=radios;
			for(const radio of radios) radio.addEventListener("change",previewPalette);
		}
		const controls = {};
		for (const name of ["button","secondary","toggleon","toggleoff","selector"]) {
			const field=element.querySelector('[data-name="control_'+name+'"] :is(input.cbi-input-text,select)');
			if (!field) continue;
			controls[name] = editor(field, 'control_' + name);
		}
		function previewPalette() {
			const selected = gallery.querySelector('input:checked');
			const mode = Array.from(paletteRadios).find(r=>r.checked)?.value || 'standard';
			const detail = { wallpaper:selected?.value || 'default', palette:mode };
			for (const [name,field] of Object.entries(colors)) detail[name]=field.value;
			for (const [name,field] of Object.entries(controls)) detail['control'+name]=field.value;
			for (const [name,radios] of Object.entries(controlModes)) detail['control'+name]=Array.from(radios).find(r=>r.checked)?.value || (name==='buttons'?'standard':'auto');
			document.dispatchEvent(new CustomEvent('dm-appearance',{detail}));
		}
		for (const radio of paletteRadios) radio.addEventListener('change',previewPalette);
		previewPalette();
		function block(title, names) {
			const rows = names.map(name => element.querySelector('[data-name="' + name + '"]').closest('.cbi-value'));
			const group = E('section', { class: 'dm-appearance-block' }, [E('h3', {}, [title])]);
			rows[0].before(group);
			group.append(...rows);
			return group;
		}
		const controlsBlock = block('Интерфейс', ['icons', 'indicators', 'dashboard', 'footer']);
		const footer = controlsBlock.querySelector('[data-name="footer"] input[type="checkbox"]');
		function previewFooter() {
			document.body.dataset.dmFooter = footer.checked ? '1' : '0';
		}
		footer.addEventListener('change', previewFooter);
		previewFooter();
		block('Расположение меню', ['menu_position', 'menu_position_mobile']);
		block('Визуальные эффекты', ['snow', 'snowdrifts', 'aurora', 'stars', 'rain', 'web', 'leaves', 'fireflies', 'flows']);
		const glass = block('Жидкое стекло', ['glass', 'transparency', 'sidebar_transparency']);
		block('Фоны', ['wallpaper_motion', 'wallpaper', '_own_wallpaper']);
		previewMotion();
		block('Цветовая гамма', ['palette', 'palette_accent', 'palette_surface', 'palette_sidebar']);
		block('Кнопки', ["control_buttons","control_button","control_secondary"]);
		block('Тумблеры', ["control_toggles","control_toggleon","control_toggleoff"]);
		block('Переключатели вариантов', ["control_selectors","control_selector"]);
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
			'Оформление и расположение меню сохраняются на роутере. Список пунктов можно настроить для отдельного браузера.');
		const section = map.section(form.NamedSection, 'main', 'theme');
		section.tab('appearance', 'Оформление');
		if (styles.classic) section.tab('styles','Стили');
		section.tab('widgets', 'Виджеты');
		section.tab('graphics', 'Графика');
		choices(section,'widgets','widget_style','Карточки виджетов',
			'Для обзора сети, мониторинга ресурсов и статистики. Стиль панели и расположение виджетов не изменятся.',
			widgetStyles,'theme');
		choices(section,'widgets','chart_style','Графики',
			'Выберите вид линий независимо от карточек. На миниатюрах показаны примеры данных. Выбор сохраняется на роутере.',
			chartStyles,'theme');
		section.tab('sidebar', 'Меню');
		const desktopMenu = choices(section,'sidebar','menu_position','На ПК',
			'Ширина окна от 1021 пикселя.', positions,'side');
		const mobileMenu = choices(section,'sidebar','menu_position_mobile','На телефоне',
			'До 1020 пикселей. Кнопка меню открывает список слева или под шапкой.', positions,'side');
		mobileMenu.load = function(sectionId) {
			// До разделения настроек обе раскладки определял menu_position.
			// При первой записи закрепляем прежний выбор и при смене только меню ПК.
			const stored = uci.get('dementre', sectionId, this.option);
			this.forcewrite = !Object.hasOwn(positions, stored);
			return this.forcewrite ? desktopMenu.load(sectionId) : stored;
		};
		if (styles.classic) choices(section,'styles','skin','Стиль панели',
			'Выберите стиль для предпросмотра. Изменить его фон можно в разделе «Графика → Фоны». Чтобы сохранить выбор, нажмите «Сохранить и применить».',
			Object.fromEntries(Object.entries(styles).map(([id,item])=>[id,item.name])),'classic');
		choices(section,'sidebar','icon_style','Стиль значков',
			'Выберите оформление для всех устройств. Результат сразу виден в меню. Для сохранения нажмите «Сохранить и применить».',
			iconStyles,'classic');
		const iconMotion = section.taboption('sidebar', form.Flag, 'icon_motion', 'Анимация значков',
			'При наведении значки слегка покачиваются, а активный плавно пульсирует. Учитывается настройка уменьшения движения на устройстве.');
		iconMotion.default=iconMotion.disabled;
		iconMotion.rmempty=false;
		const scope = section.taboption('sidebar', form.DummyValue, '_scope', 'Видимость пунктов и закрепление служб',
			'Общий список сохранится после нажатия «Сохранить и применить». Личный список хранится в этом браузере и имеет приоритет над общим.');
		scope.renderWidget = function() {
			const nav = document.getElementById('topmenu');
			const key = 'dementre.personal.' + L.env.scriptname;
			const select = E('select', { id: 'dm-menu-scope', 'aria-label': 'Видимость пунктов и закрепление служб' }, [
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
		const services = section.taboption('sidebar', form.DummyValue, '_services', 'Службы в меню',
			'Вынесите установленные службы с интерфейсом LuCI в отдельные пункты.');
		services.renderWidget = function() {
			const button = E('button', { type: 'button', class: 'btn', id: 'dm-services', 'aria-haspopup': 'dialog' }, ['Выбрать службы']);
			button.addEventListener('click', () => {
				const nav = document.getElementById('topmenu');
				if (nav.dispatchEvent(new Event('dm-pin-services', { cancelable: true })))
					ui.showModal('Службы в меню', [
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
			['indicators', 'Индикаторы Zapret Manager', 'Показывать состояние компонентов в меню.'],
			['dashboard', 'Панель мониторинга', 'Показывать графики и показатели сети на странице «Статус → Обзор».'],
			['footer', 'Нижний бар', 'Показывать версии OpenWrt и LuCI внизу страниц, включая экран входа.'],
			['aurora', 'Северное сияние', 'Мягкие переливы зелёного, синего и фиолетового света.', false],
			['stars', 'Звёздное небо', 'Мерцающие звёзды и пролетающие метеоры.', false],
			['rain', 'Дождь', 'Падающие струи и капли на стекле.', false],
			['web', 'Интерактивная нейросеть', 'Движущиеся точки соединяются между собой и с указателем.', false],
			['leaves', 'Листопад', 'Проведите мышью или пальцем, чтобы разогнать листья.', false],
			['fireflies', 'Светлячки', 'Мерцающие огоньки разлетаются от указателя.', false],
			['flows', 'Потоки трафика', 'На страницах «Обзор» и «Мониторинг ресурсов» скорость движения зависит от трафика выбранного интерфейса. Бирюзовый — приём, фиолетовый — передача. До входа потоки движутся с постоянной скоростью без замеров сети.', false],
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
		const sidebar = section.taboption('appearance', form.Value, 'sidebar_transparency', 'Прозрачность меню',
			'Откройте меню, чтобы увидеть результат. На телефоне подложка плотнее для читаемости.');
		sidebar.default = '55';
		sidebar.datatype = 'range(0,85)';
		sidebar.rmempty = false;
		const motion = section.taboption('graphics', form.Flag, 'wallpaper_motion', 'Анимация фона',
			'Действует на штатные фоны с анимацией.');
		motion.default = motion.disabled;
		motion.rmempty = false;
		const background=choices(section, 'graphics', 'wallpaper', 'Фон интерфейса',
			'Выбор сохраняется отдельно для каждого стиля и действует на всех страницах, включая вход. «Фон стиля» возвращает исходное оформление.',
			wallpapers, 'default');
		// Одна галерея для всех стилей. Сохраняем и те, которые настроили до переключения.
		background.forcewrite=true;
		background.write=function(sid) {
			for (const [id,name] of Object.entries(this.map.pictures)) {
				const key=wallpaperKey(id);
				const old=this.map.data.get('dementre',sid,key);
				if ((old || 'default')!==name) this.map.data.set('dementre',sid,key,name);
			}
		};

		const own = section.taboption('graphics', form.DummyValue, '_own_wallpaper', 'Своё изображение',
			'JPG, PNG или WebP до 15 МБ. Сжимается до JPEG не более 256 КиБ и сохраняется на роутере для всех устройств. Файл общий для всех стилей со своим фоном. Замена и удаление выполняются при сохранении. «Сброс» отменяет предпросмотр. Фон доступен на странице входа, не используйте личные изображения.');
		own.renderWidget = function() {
			const input = E('input', { type:'file', accept:'image/jpeg,image/png,image/webp', 'aria-label':'Выбрать свой фон' });
			const status = E('span', { role:'status' });
			const remove = E('button', { type:'button', class:'btn' }, ['Удалить своё изображение']);
			if (this.map.readonly || this.readonly) { input.disabled = true; remove.disabled = true; }
			const readonly = input.disabled;
			map.removePhoto = remove;
			const active = () => map.removePhoto === remove && input.isConnected;
			input.addEventListener('change', async () => {
				const file = input.files[0];
				if (!file) return;
				if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 15*1024*1024) { status.textContent = 'Допустимы JPG, PNG и WebP до 15 МБ.'; return; }
				map.processing = input.disabled = remove.disabled = true;
				status.textContent = 'Обработка изображения…';
				const url = URL.createObjectURL(file);
				try {
					const img = new Image();
					await new Promise((resolve,reject) => { img.onload=resolve; img.onerror=reject; img.src=url; });
					if (!active()) return;
					if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth*img.naturalHeight > 50000000) throw new Error('size');
					const scale = Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
					const canvas = document.createElement('canvas');
					canvas.width = Math.max(1,Math.round(img.naturalWidth*scale)); canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
					const ctx = canvas.getContext('2d'); ctx.fillStyle='#182234';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
					let image = canvas.toDataURL('image/jpeg',.78);
					for (let quality = .65; image.length > 349450 && quality >= .20; quality -= .10)
						image = canvas.toDataURL('image/jpeg',quality);
					if (image.length > 349450) {
						const small = document.createElement('canvas');
						small.width = Math.max(1,Math.round(canvas.width*.6)); small.height = Math.max(1,Math.round(canvas.height*.6));
						small.getContext('2d').drawImage(canvas,0,0,small.width,small.height);
						image = small.toDataURL('image/jpeg',.45);
					}
					const encoded = image.slice('data:image/jpeg;base64,'.length);
					if (!image.startsWith('data:image/jpeg;base64,') || encoded.length > 349450) throw new Error('size');
					const sample = document.createElement('canvas'); sample.width=32;sample.height=32;
					const c = sample.getContext('2d'); c.drawImage(canvas,0,0,32,32);
					const pixels=c.getImageData(0,0,32,32).data, bins = Array.from({length:24},()=>({w:0,r:0,g:0,b:0}));
					for(let i=0;i<pixels.length;i+=4) {
						const r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
						if(d<.09 || l<.09 || l>.94) continue;
						const h=((max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)+6)%6;
						const bucket=bins[Math.min(23,Math.floor(h*4))], w=d*(1-Math.abs(l-.5));
						bucket.w+=w;bucket.r+=r*w;bucket.g+=g*w;bucket.b+=b*w;
					}
					const best=bins.reduce((a,b)=>a.w>b.w?a:b);
					const color=best.w?'#'+[best.r,best.g,best.b].map(v=>Math.round(v/best.w*255).toString(16).padStart(2,'0')).join(''):'#8c99aa';
					map.pendingPhoto = { encoded, color };
					map.customRadio.disabled = false;
					map.customRadio.click();
					document.dispatchEvent(new CustomEvent('dm-appearance', { detail: { preview: { color, image } } }));
					status.textContent = 'Предпросмотр. Для замены сохраните настройки с выбранным пунктом «Свой фон».';
				} catch {
					status.textContent = 'Не удалось обработать изображение. Проверьте формат и размер файла.';
				} finally {
					URL.revokeObjectURL(url);
					if (active()) {
						map.processing = false;
						input.value = '';
						input.disabled = readonly;
						remove.disabled = readonly || map.customRadio.disabled;
					}
				}
			});
			remove.addEventListener('click', () => {
				if (readonly || !active()) return;
				map.pendingPhoto = null;
				map.clearCustom();
				if (map.customRadio.checked)
					document.querySelector('[data-name="wallpaper"] input[value="default"]').click();
				map.customRadio.disabled = remove.disabled = true;
				document.dispatchEvent(new CustomEvent('dm-appearance', { detail: { preview: null } }));
				status.textContent = 'Свой фон будет удалён при сохранении. Для отмены нажмите «Сброс».';
			});
			return E('div', {class:'dm-own-wallpaper'}, [input,remove,status]);
		};
		choices(section, 'graphics', 'palette', 'Цветовая гамма',
			'Стандартная схема восстанавливает исходное оформление Dementre независимо от изображения. Автоматические группы используют стандартные цвета, ручные настройки отдельных элементов сохраняют приоритет.',
			{ standard:'По стандарту (Dementre)', auto:'По фону', manual:'Вручную' }, 'standard');
		for (const [key,label,value] of [
			['palette_accent','Общий акцент: ссылки и выделение','#40bfa5'],
			['palette_surface','Панели, поля, таблицы и текст','#526b8b'],
			['palette_sidebar','Меню и шапка','#526b8b']
		]) {
			const field=section.taboption('graphics',form.Value,key,label,'В ручном режиме используется точный цвет #RRGGBB.');
			field.default=value;field.rmempty=false;
			field.validate = (sectionId, color) => /^#[0-9a-f]{6}$/i.test(color || '') || 'Нужен цвет #RRGGBB.';
		}

		{
			choices(section,'graphics','control_buttons','Цветовая схема кнопок','Стандартные цвета Dementre, оттенок выбранного фона или собственные цвета. При общей стандартной схеме автоматический режим кнопок также использует стандартные цвета; ручной сохраняет приоритет.',{standard:'По стандарту',auto:'По фону',manual:'Вручную'},'standard');
			{
				const field=section.taboption('graphics',form.Value,'control_button','Основные кнопки','Применяется в ручном режиме этой группы.');
				field.default='#40bfa5'; field.rmempty=false;
				field.validate=(sid,color)=>/^#[0-9a-f]{6}$/i.test(color||'')||'Нужен цвет #RRGGBB.';
			}
			{
				const field=section.taboption('graphics',form.Value,'control_secondary','Второстепенные кнопки','Применяется в ручном режиме этой группы.');
				field.default='#526b8b'; field.rmempty=false;
				field.validate=(sid,color)=>/^#[0-9a-f]{6}$/i.test(color||'')||'Нужен цвет #RRGGBB.';
			}
		}
		{
			choices(section,'graphics','control_toggles','Режим: тумблеры','Независимо от общей палитры.',{auto:'По общей палитре',manual:'Вручную'},'auto');
			{
				const field=section.taboption('graphics',form.Value,'control_toggleon','Включено','Применяется в ручном режиме этой группы.');
				field.default='#40bfa5'; field.rmempty=false;
				field.validate=(sid,color)=>/^#[0-9a-f]{6}$/i.test(color||'')||'Нужен цвет #RRGGBB.';
			}
			{
				const field=section.taboption('graphics',form.Value,'control_toggleoff','Выключено','Применяется в ручном режиме этой группы.');
				field.default='#526b8b'; field.rmempty=false;
				field.validate=(sid,color)=>/^#[0-9a-f]{6}$/i.test(color||'')||'Нужен цвет #RRGGBB.';
			}
		}
		{
			choices(section,'graphics','control_selectors','Режим: переключатели вариантов','Независимо от общей палитры.',{auto:'По общей палитре',manual:'Вручную'},'auto');
			{
				const field=section.taboption('graphics',form.Value,'control_selector','Активный вариант, радиокнопки и вкладки','Применяется в ручном режиме этой группы.');
				field.default='#40bfa5'; field.rmempty=false;
				field.validate=(sid,color)=>/^#[0-9a-f]{6}$/i.test(color||'')||'Нужен цвет #RRGGBB.';
			}
		}
		return map.render();
	}
});
