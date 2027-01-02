'use strict';
'require baseclass';
'require ui';
'require rpc';
'require poll';
'require session';
'require dementre-icons as navicons';

// Меню Dementre основано на модуле menu-bootstrap.js из LuCI (Apache-2.0).
// Имена страниц LuCI и ключи общего ответа zapret-manager.health (5.115–5.155).
const components = new Map([
	['strategy', 'zapret'], ['zapret2', 'zapret2'], ['steer', 'steer'],
	['forkozz', 'forkop'], ['bytetube', 'bytetube'], ['tgproxy', 'tg'],
	['podkoplite', 'podkop'], ['mixomo', 'mixomo'], ['hosts', 'hosts'], ['adblock', 'adblock'],
	['doh', 'doh'], ['awg', 'awg'], ['tailscale', 'ts'], ['terminal', 'term']
]);

const statusLabels = {
	running: 'Работает',
	stopped: 'Установлено, но не запущено',
	warning: 'Ошибка или частичная работа'
};

function componentState(health, key) {
	// В dots код 2 означает сбой, а 4 — выключенный или ненастроенный компонент.
	// Поля верхнего уровня некоторых версий объединяют оба случая под кодом 2.
	const dot = health.dots?.[key];
	const status = dot ?? health[key === 'ts' ? 'tsc' : key];
	if (![1, 2, 3, 4, 5].includes(status)) return null;
	if (status === 3 || (key === 'ts' && health.tsc === 3) ||
		(key === 'steer' && health.steer_fail)) return 'warning';
	if (status === 4 || status === 5 || (key === 'steer' && health.steer_off) ||
		(key === 'awg' && status === 1 && health.awg_total === 0)) return 'stopped';
	if (status === 2) return dot == null && ['zapret', 'zapret2'].includes(key) ? 'stopped' : 'warning';
	if ((key === 'steer' && health.steer_flow_warn) ||
		(key === 'zapret' && health.ipv6_warn) ||
		((key === 'zapret' || key === 'zapret2') && health.flow_warn)) return 'warning';
	return 'running';
}

function watchManager(nav) {
	let section = null, links = [];
	const getHealth = rpc.declare({ object: 'zapret-manager', method: 'health', expect: { '': {} } });
	let pending = false, revision = 0, lastUpdate = 0;

	function paint(health) {
		for (const link of links) {
			const state = componentState(health, link.dataset.dmComponent);
			if (state) {
				link.dataset.dmState = state;
				link.title = statusLabels[state];
				link.setAttribute('aria-label', link.textContent + ' — ' + statusLabels[state]);
			} else {
				delete link.dataset.dmState;
				link.removeAttribute('title');
				link.removeAttribute('aria-label');
			}
		}
	}

	function visible() {
		return section?.open && links.length && section.clientHeight > 0 && !document.hidden;
	}

	async function refresh() {
		if (!visible() || pending || Date.now() - lastUpdate < 3000) return;
		pending = true;
		const request = ++revision;
		try {
			const health = await L.resolveDefault(getHealth(), {});
			if (request !== revision || !visible()) return;
			paint(health && !health.error ? health : {});
			lastUpdate = Date.now();
		} finally {
			pending = false;
			// Если меню заменили во время запроса, обновляем уже новые ссылки.
			if (request !== revision) refresh();
		}
	}

	// Дашборд публикует свежий снимок при собственном опросе.
	window.addEventListener('zm:health', event => {
		if (!visible() || !event.detail || event.detail.error) return;
		revision++;
		lastUpdate = Date.now();
		paint(event.detail);
	});
	function syncVisibility() {
		if (visible()) refresh();
		else {
			lastUpdate = 0;
			paint({});
		}
	}

	// При загрузке настроек, смене профиля и закреплении служб LuCI
	// заменяет весь раздел. Опрос и события дашборда общие для всех его версий.
	const size = new ResizeObserver(syncVisibility);
	function bind() {
		const next = nav.dataset.indicators === '0' ? null : nav.querySelector('#dm-zapret-menu');
		if (next === section) return;
		revision++;
		lastUpdate = 0;
		size.disconnect();
		section?.removeEventListener('toggle', syncVisibility);
		paint({});
		section = next;
		links = section?.querySelectorAll('a[data-dm-component]') || [];
		if (section) {
			section.addEventListener('toggle', syncVisibility);
			size.observe(section);
			syncVisibility();
		}
	}
	new MutationObserver(bind).observe(nav, { childList: true, attributeFilter: ['data-indicators'] });
	document.addEventListener('visibilitychange', syncVisibility);
	poll.add(refresh, 10);
	bind();
}

function link(tag, node, path) {
	const el = document.createElement(tag);
	el.textContent = _(node.title);
	if (tag === 'a') el.href = L.url(...path);
	return el;
}

function menuRow(tag, node, path) {
	const row = link(tag, node, path);
	if (path.length) row.setAttribute('data-dm-route', path.join('/'));
	row.prepend(navicons.create(node.name,path));
	return row;
}

function tabs(parent, path, activePath = L.env.dispatchpath) {
	const children = ui.menu.getChildren(parent);
	if (!children.length) return;
	const container = document.getElementById('tabmenu');
	const ul = E('ul', { class: 'tabs' });
	container.append(ul);
	container.style.display = '';
	for (const child of children) {
		const next = path.concat(child.name);
		const active = child.name === activePath[path.length];
		const item = link('a', child, next);
		if (active) item.setAttribute('aria-current', 'page');
		ul.append(E('li', { class: 'tabmenu-item-' + child.name + (active ? ' active' : '') }, item));
		if (active) tabs(child, next, activePath);
	}
}

// Для всех разделов используем одно и то же раскрывающееся меню.
// Путь Zapret Manager на один уровень глубже обычных разделов LuCI.
function addSection(nav, group, url, children, activePath) {
	if (!children.length) {
		const row = menuRow('a', group, url);
		if (activePath) row.setAttribute('aria-current', 'page');
		nav.append(row);
		return;
	}

	const section = document.createElement('details');
	const isManager = group.name === 'zapret-manager';
	if (isManager) section.id = 'dm-zapret-menu';
	section.open = !!activePath;
	section.append(menuRow('summary', group, url));
	for (const child of children) {
		const next = url.concat(child.name);
		const item = menuRow('a', child, next);
		if (isManager && components.has(child.name))
			item.setAttribute('data-dm-component', components.get(child.name));
		if (activePath?.[url.length] === child.name) {
			item.setAttribute('aria-current', 'page');
			document.getElementById('dm-path').textContent = _(group.title) + '   /   ' + _(child.title);
			tabs(child, next, activePath);
		}
		section.append(item);
	}
	nav.append(section);
}

// Храним пути, а не переведённые подписи. Новые плагины видны по умолчанию.
function decodeMenu(raw) {
	let value;
	try { value = JSON.parse(raw); } catch { value = null; }
	const items = list => new Set(Array.isArray(list) ? list.filter(id => typeof id === 'string') : []);
	const pins = items(value?.pins);
	// В старых раскладках менеджер всегда был отдельным пунктом.
	if (value?.version !== 2) pins.add('zapret-manager');
	return { hidden: items(value?.hidden), pins };
}

function readMenu(nav) {
	const shared = decodeMenu(nav.dataset.menu);
	try {
		const suffix = L.env.scriptname;
		if (localStorage.getItem('dementre.personal.' + suffix) === '1') {
			const raw = localStorage.getItem('dementre.menu.' + suffix);
			if (raw) return decodeMenu(raw);
			// Старый персональный список доступен при первом выборе режима устройства.
			const legacy = localStorage.getItem('dementre.hidden.' + suffix);
			if (legacy) return decodeMenu(JSON.stringify({ version: 2, hidden: JSON.parse(legacy), pins: [...shared.pins] }));
		}
	} catch {
		// В приватном режиме используем настройки роутера.
	}
	return shared;
}

function setupVisibility(nav, pins, hidden) {
	function saveMenu() {
		const raw = JSON.stringify({ version: 2, hidden: [...hidden], pins: [...pins] });
		nav.dispatchEvent(new CustomEvent('dm-save-menu', { detail: raw }));
	}
	nav.addEventListener('dm-reload-menu', () => {
		const next = readMenu(nav);
		hidden = next.hidden;
		pins.clear();
		for (const name of next.pins) pins.add(name);
		nav.dispatchEvent(new Event('dm-redraw-services'));
		collect();
		apply();
	});

	const groups = [];
	function collect() {
		groups.length = 0;
		for (const section of nav.children) {
			const header = section.querySelector('summary') || section;
			const id = header.dataset.dmRoute;
			if (!id || id.endsWith('/logout')) continue;
			const links = Array.from(section.querySelectorAll('a[data-dm-route]'));
			// Прежние настройки не должны перекрывать путь к редактору меню.
			if (id === 'admin/dementre') {
				hidden.delete(id);
				hidden.delete(id + '/settings');
			}
			groups.push({ section, header, id, links });
		}
	}
	collect();
	nav.addEventListener('dm-services-changed', event => {
		for (const name of event.detail) {
			const id = 'admin/services/' + name;
			hidden.delete(id);
			if (!pins.has(name)) hidden.delete('admin/services');
			const links = Array.from(nav.querySelectorAll('a[data-dm-route]'))
				.filter(link => link.dataset.dmRoute.startsWith(id + '/'));
			if (links.every(link => hidden.has(link.dataset.dmRoute)))
				for (const link of links) hidden.delete(link.dataset.dmRoute);
		}
		collect();
		apply();
		saveMenu();
	});
	function apply() {
		for (const { section, id, links } of groups) {
			for (const item of links) item.hidden = hidden.has(item.dataset.dmRoute);
			section.hidden = hidden.has(id) || (links.length > 0 && links.every(item => item.hidden));
		}
	}
	apply();

	nav.addEventListener('dm-edit-menu', () => {
		const draft = new Set(hidden);
		const list = E('div', { class: 'dm-menu-list' });
		const rows = [];
		function option(container, item) {
			const box = E('input', { type: 'checkbox' });
			const label = E('label', {}, [box, document.createTextNode(item.textContent)]);
			container.append(label);
			return box;
		}
		function refresh() {
			for (const { id, parent, children } of rows) {
				parent.disabled = id === 'admin/dementre';
				parent.checked = !draft.has(id) && (!children.length || children.some(child => !draft.has(child.route)));
				for (const { route, box } of children) {
					box.checked = parent.checked && !draft.has(route);
					box.disabled = !parent.checked || route === 'admin/dementre/settings';
				}
			}
		}
		for (const { id, header, links } of groups) {
			const group = E('div', { class: 'dm-menu-group' });
			const parent = option(group, header);
			const children = links.map(item => {
				const route = item.dataset.dmRoute;
				const box = option(group, item);
				box.addEventListener('change', () => {
					if (box.checked) draft.delete(route);
					else draft.add(route);
					refresh();
				});
				return { route, box };
			});
			parent.addEventListener('change', () => {
				if (parent.checked) {
					draft.delete(id);
					if (children.every(child => draft.has(child.route)))
						for (const child of children) draft.delete(child.route);
				} else draft.add(id);
				refresh();
			});
			rows.push({ id, parent, children });
			list.append(group);
		}
		refresh();
		const reset = E('button', { type: 'button', class: 'btn' }, ['Показать всё']);
		const cancel = E('button', { type: 'button', class: 'btn' }, ['Отмена']);
		const save = E('button', { type: 'button', class: 'btn cbi-button-apply' }, ['Сохранить']);
		reset.addEventListener('click', () => { draft.clear(); refresh(); });
		cancel.addEventListener('click', () => ui.hideModal());
		save.addEventListener('click', () => {
			hidden = draft;
			apply();
			ui.hideModal();
			saveMenu();
		});
		ui.showModal('Видимость пунктов меню', [
			E('p', {}, ['Отметьте пункты, для выбранного режима. Доступ к настройкам темы и выходу сохраняется всегда.']),
			list, E('div', { class: 'dm-menu-actions' }, [reset, cancel, save])
		]);
	});
}

function render(tree, pins = new Set()) {
	const path = L.env.dispatchpath;
	const modes = ui.menu.getChildren(tree);
	const mode = modes.find(item => item.name === path[0]) || modes[0];
	if (!mode) return;
	if (modes.length > 1) {
		const list = document.getElementById('modemenu');
		for (const item of modes)
			list.append(E('li', {}, link('a', item, [item.name])));
		list.style.display = '';
	}
	const nav = document.getElementById('topmenu');
	// Держим раздел темы перед выходом даже при установке новых приложений.
	const groups = ui.menu.getChildren(mode);
	const last = ['dementre-resources', 'dementre-stats', 'dementre', 'logout'];
	const ordered = groups.filter(group => !last.includes(group.name));
	for (const name of last) {
		const group = groups.find(item => item.name === name);
		if (group) ordered.push(group);
	}
	for (const group of ordered) {
		const url = [mode.name, group.name];
		const children = ui.menu.getChildren(group);
		const current = path[1] === group.name;
		if (group.name !== 'services' || !children.length) {
			addSection(nav, group, url, children, current ? path : null);
			continue;
		}

		// В LuCI псевдоним может указывать на дашборд без собственных вкладок.
		function separate(target, service) {
			const original = group.children[service.name];
			const route = url.concat(service.name);
			const active = path.length === route.length && original.action?.type === 'alias'
				? original.action.path.split('/') : path;
			addSection(target, service, route, ui.menu.getChildren(original),
				current && path[2] === service.name ? active : null);
		}
		const manager = children.find(child => child.name === 'zapret-manager');
		const available = manager ? [manager, ...children.filter(child => child !== manager)] : children;
		function draw(target) {
			const rest = [];
			let active = current && !pins.has(path[2]) ? path : null;
			for (const service of available) {
				if (pins.has(service.name)) separate(target, service);
				else if (service === manager) {
					// Для обычного пункта «Служб» восстанавливаем вкладки исходного узла LuCI.
					const original = group.children[service.name];
					rest.push({ ...service, children: original.children });
					if (active?.[2] === service.name && active.length === 3 && original.action?.type === 'alias')
						active = original.action.path.split('/');
				} else rest.push(service);
			}
			if (rest.length) addSection(target, group, url, rest, active);
		}
		const start = nav.children.length;
		draw(nav);
		if (path[1] === 'dementre' && available.length) {
			let nodes = Array.from(nav.children).slice(start);
			nav.addEventListener('dm-redraw-services', () => {
				const fragment = document.createDocumentFragment();
				draw(fragment);
				const next = Array.from(fragment.children);
				nodes[0].before(fragment);
				for (const node of nodes) node.remove();
				nodes = next;
			});
			nav.addEventListener('dm-pin-services', event => {
				event.preventDefault();
				const list = E('div', { class: 'dm-menu-list' });
				const choices = available.map(service => {
					const box = E('input', { type: 'checkbox' });
					box.checked = pins.has(service.name);
					const label = E('label', {}, [box, document.createTextNode(_(service.title))]);
					list.append(E('div', { class: 'dm-menu-group' }, [label]));
					return { box, name: service.name };
				});
				const cancel = E('button', { type: 'button', class: 'btn' }, ['Отмена']);
				const save = E('button', { type: 'button', class: 'btn cbi-button-apply' }, ['Сохранить']);
				cancel.addEventListener('click', () => ui.hideModal());
				save.addEventListener('click', () => {
					const changed = [];
					for (const { box, name } of choices) {
						if (box.checked === pins.has(name)) continue;
						if (box.checked) pins.add(name);
						else pins.delete(name);
						changed.push(name);
					}
					ui.hideModal();
					if (!changed.length) return;
					nav.dispatchEvent(new Event('dm-redraw-services'));
					nav.dispatchEvent(new CustomEvent('dm-services-changed', { detail: changed }));
				});
				ui.showModal('Службы в меню', [
					E('p', {}, ['Отметьте службы для отдельных пунктов. Снимите отметку, чтобы вернуть службу в раздел «Службы».']),
					list, E('div', { class: 'dm-menu-actions' }, [cancel, save])
				]);
			});
		}
	}
}

// В LuCI вкладки появляются и в уже открытых диалогах. Zapret Manager
// при переключении может заменить как отдельные кнопки, так и всю панель.
// Показываем левую часть готового кадра без отдельной симуляции частиц.
function sideLayer(source) {
	const side=document.getElementById('dm-side');
	if (!side) return ()=>{};
	let holder=side.querySelector('.dm-side-fx');
	if (!holder) {
		holder=E('div',{class:'dm-side-fx','aria-hidden':'true'});
		side.prepend(holder);
	}
	const layer=E('canvas',{'data-layer':source.id});
	holder.append(layer);
	const ctx=layer.getContext('2d');
	let width=0, height=0;
	function paint() {
		if (!width || !height || !source.width || !source.height || !source.clientWidth || !source.clientHeight) return;
		const crop=Math.min(source.width,Math.round(source.width*width/source.clientWidth));
		if (layer.width!==crop) layer.width=crop;
		// Верхняя панель показывает верхнюю полосу эффекта в исходном масштабе.
		const rows=Math.min(source.height,Math.round(source.height*height/source.clientHeight));
		if (layer.height!==rows) layer.height=rows;
		ctx.clearRect(0,0,crop,layer.height);
		ctx.drawImage(source,0,0,crop,rows,0,0,crop,rows);
	}
	new ResizeObserver(()=>{
		width=side.clientWidth;
		height=side.clientHeight;
		holder.style.setProperty('--dm-side-height',height+'px');
		paint();
	}).observe(side);
	return paint;
}

function watchTabs(path) {
	const rows = ['ul.tabs', 'ul.cbi-tabmenu'];
	if (path.slice(0, 3).join('/') === 'admin/services/zapret-manager') {
		rows.push('.zm-tabsplit', '.zm-s2-nav', '.zm-tt-tabs > .zm-seg', '.zm-mp-tabs', '.zm-mon-tabs',
			'.zm-seg-3', '.zm-tg-x-seg', '.zm-ow-grid3 .zm-seg',
			':is(.zm-list-auto-row, .zm-tg-auto-row, .zm-rm-auto-row, .zm-ow-rbrow) > .zm-seg');
		// В этих трёх разделах для вкладок и обычных действий используется общий класс.
		if (path[3] === 'strategy') rows.push('.zm-wrap > div:not([class]) > .zm-actions');
		if (path[3] === 'mixomo' || path[3] === 'bytetube') rows.push('.zm-wrap > .zm-actions:first-child');
	}
	const selector = rows.join(',');
	const seen = new WeakSet();

	function attach(bar) {
		if (seen.has(bar) || bar.querySelector('.dropdown-menu, .menu-dropdown')) return;
		if (bar.matches('.zm-actions') && (!bar.querySelector(':scope > .cbi-button-positive') ||
			bar.querySelector(':scope > :not(button.cbi-button)'))) return;
		seen.add(bar);
		bar.dataset.dmTabs = '';
		let selected;
		function reveal(resized) {
			const active = bar.querySelector(':scope > :is(.active, .cbi-tab, .zm-active, .cbi-button-positive), :scope > .zm-tabgrp > .cbi-button-positive');
			if (!active || !bar.clientWidth) return;
			// Обновление данных не должно отменять ручную прокрутку.
			if (!resized && selected === active.textContent) return;
			selected = active.textContent;
			const row = bar.getBoundingClientRect();
			const tab = active.getBoundingClientRect();
			if (tab.left < row.left) bar.scrollLeft += tab.left - row.left - 8;
			else if (tab.right > row.right) bar.scrollLeft += tab.right - row.right + 8;
		}
		new MutationObserver(() => reveal(false)).observe(bar, {
			childList: true, subtree: true, attributes: true, attributeFilter: ['class']
		});
		new ResizeObserver(() => reveal(true)).observe(bar);
	}

	// Проверяем только добавленные элементы, без повторного обхода всей страницы.
	new MutationObserver(changes => {
		for (const change of changes) {
			for (const node of change.addedNodes) {
				if (node.nodeType !== 1 || !node.isConnected) continue;
				if (node.matches(selector)) attach(node);
				if (node.childElementCount) node.querySelectorAll(selector).forEach(attach);
			}
		}
	}).observe(document.body, { childList: true, subtree: true });
	document.querySelectorAll(selector).forEach(attach);
}

// Обе раскладки используют одни ссылки, права доступа, закрепления и статусы.
function setupNavigation(nav, side, toggle) {
	const desktop = matchMedia('(min-width:1021px)');
	const horizontal = () => desktop.matches && document.body.dataset.dmMenu === 'top';
	const header = toggle.closest('header');
	const scrollButton = (step, label) => {
		const button = E('button', { type:'button', class:'dm-menu-scroll', 'aria-label':label,
			click:() => nav.scrollBy({left:step * Math.max(140, nav.clientWidth * .65)}) }, [step < 0 ? '‹' : '›']);
		button.hidden = true;
		return button;
	};
	const prev = scrollButton(-1,'Прокрутить меню влево'), next = scrollButton(1,'Прокрутить меню вправо');
	nav.before(prev);
	nav.after(next);
	const sections = () => nav.querySelectorAll('details');
	function close(except) {
		for (const section of sections()) if (section !== except) section.open = false;
	}
	function position() {
		if (!horizontal()) return;
		prev.disabled = nav.scrollLeft <= 1;
		next.disabled = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 1;
		const section = nav.querySelector('details[open]:not([hidden])');
		const box = section?.querySelector('.dm-submenu');
		if (!box) return;
		const bounds = nav.getBoundingClientRect();
		const item = section.querySelector('summary').getBoundingClientRect();
		if (item.right < bounds.left || item.left > bounds.right) {
			section.open = false;
			return;
		}
		box.style.left = Math.max(8, Math.min(item.left, side.clientWidth - box.offsetWidth - 8)) + 'px';
	}
	function measure() {
		if (header && !desktop.matches && document.body.dataset.dmMenuMobile === 'top')
			side.style.setProperty('--dm-header-height',header.offsetHeight+'px');
		const fullWidth = nav.clientWidth + prev.offsetWidth + next.offsetWidth;
		prev.hidden = next.hidden = !horizontal() || nav.scrollWidth <= fullWidth + 1;
		position();
	}
	function layout() {
		const row = horizontal();
		for (const section of sections()) {
			const box = section.querySelector('.dm-submenu');
			if (row && !box) {
				const group = E('div',{class:'dm-submenu'});
				group.append(...section.querySelectorAll('a'));
				section.append(group);
				section.open = false;
			} else if (!row && box) {
				box.replaceWith(...box.children);
				section.open = !!section.querySelector('[aria-current]');
			}
		}
		measure();
		const active = nav.querySelector('a[aria-current]');
		if (row && active) {
			const target = active.closest('details') || active;
			const rect = target.getBoundingClientRect(), bounds = nav.getBoundingClientRect();
			if (rect.right > bounds.right || rect.left < bounds.left)
				nav.scrollLeft += rect.left - bounds.left - 10;
		}
	}
	nav.addEventListener('toggle', e => {
		if (!e.target.open) return;
		if (!desktop.matches && document.body.dataset.dmMenuMobile === 'top' && side.clientHeight) {
			// Прокручиваем только выпадающее меню, чтобы были видны заголовок и начало раздела.
			const bounds = side.getBoundingClientRect();
			const section = e.target.getBoundingClientRect();
			if (section.bottom > bounds.bottom)
				side.scrollTop += Math.max(0, section.top - bounds.top - 8);
			return;
		}
		if (!horizontal()) return;
		close(e.target);
		position();
	},true);
	nav.addEventListener('scroll',position,{passive:true});
	document.addEventListener('click', e => {
		if (horizontal() && !nav.contains(e.target)) close();
	});
	document.addEventListener('focusin', e => {
		if (horizontal() && !nav.contains(e.target)) close();
	});
	document.addEventListener('keydown', e => {
		if (!horizontal() || e.key !== 'Escape') return;
		const summary = nav.querySelector('details[open] summary');
		close();
		summary?.focus({preventScroll:true});
	});
	nav.addEventListener('keydown', e => {
		if (!horizontal() || !['ArrowLeft','ArrowRight','ArrowDown'].includes(e.key)) return;
		const item = e.target.closest('summary,a,button');
		if (!item || item.closest('.dm-submenu')) return;
		e.preventDefault();
		if (e.key === 'ArrowDown') {
			if (item.matches('summary')) {
				item.parentElement.open = true;
				item.parentElement.querySelector('a:not([hidden])')?.focus();
			}
			return;
		}
		const items = [...nav.querySelectorAll(':scope > :not([hidden]) > summary, :scope > a:not([hidden]), :scope > button:not([hidden])')];
		close();
		items[(items.indexOf(item) + (e.key==='ArrowLeft' ? -1 : 1) + items.length) % items.length]?.focus();
	});
	function reset() {
		document.body.classList.remove('dm-open');
		toggle.setAttribute('aria-expanded','false');
		layout();
	}
	new MutationObserver(changes => {
		const active = desktop.matches ? 'data-dm-menu' : 'data-dm-menu-mobile';
		if (changes.some(change => change.attributeName === active)) reset();
	}).observe(document.body,{attributeFilter:['data-dm-menu','data-dm-menu-mobile']});
	new MutationObserver(layout).observe(nav,{childList:true});
	new MutationObserver(measure).observe(nav,{subtree:true,attributeFilter:['hidden','data-icon-style']});
	const size = new ResizeObserver(measure);
	size.observe(nav);
	if (header) size.observe(header);
	desktop.addEventListener('change',reset);
	layout();
}

return baseclass.extend({
	__init__() {
		const toggle = document.getElementById('dm-toggle');
		const side = document.getElementById('dm-side');
		function revealCurrent() {
			const current = side.querySelector('details[open] a[aria-current]');
			if (current && side.clientHeight)
				current.scrollIntoView({ block: 'nearest' });
		}
		function show(open) {
			document.body.classList.toggle('dm-open', open);
			toggle.setAttribute('aria-expanded', String(open));
			if (open) revealCurrent();
		}
		toggle.addEventListener('click', () => show(!document.body.classList.contains('dm-open')));
		document.addEventListener('click', e => {
			if (!side.contains(e.target) && !toggle.contains(e.target)) show(false);
		});
		document.addEventListener('keydown', e => {
			if (e.key === 'Escape') show(false);
		});
		const options = document.getElementById('topmenu').dataset;
		// В сеансе до обновления могла сохраниться старая ссылка в «Системе».
		const cached = session.getLocalData('menu')?.children?.admin?.children;
		const hadManager = !!cached?.services?.children?.['zapret-manager'];
		if ((cached && (!cached['dementre-resources'] || !cached['dementre-stats'])) || cached?.system?.children?.dementre?.title ||
			(cached && options.zm && hadManager !== (options.zm === 'present')))
			ui.menu.flushCache();
		ui.menu.load().then(tree => {
			const { pins, hidden } = readMenu(document.getElementById('topmenu'));
			render(tree, pins);
			const groups = tree.children?.admin?.children;
			// На странице обновления первая проверка выполняется самой формой.
			const page = L.env.dispatchpath.join('/');
			if (groups?.dementre?.children?.update?.satisfied && !session.getLocalData('dm-checked') &&
				page !== 'admin/dementre/update' && page !== 'admin/system/dementre') {
				L.require('dementre-release').then(release => release.login()).catch(() => {
					// Ошибки фоновой проверки не должны мешать работе LuCI.
				});
			}
			if (options.zm === 'install' && L.env.dispatchpath[0] === 'admin' &&
				!groups?.services?.children?.['zapret-manager']) {
				const nav = document.getElementById('topmenu');
				const button = menuRow('button', { name: 'install', title: 'Установить Zapret Manager' }, []);
				button.id = 'dm-install-zm';
				button.dataset.dmRoute = 'admin/dementre/install-zapret';
				button.type = 'button';
				button.addEventListener('click', async () => {
					show(false);
					try {
						const installer = await L.require('dementre-zapret');
						installer.open();
					} catch {
						ui.addNotification(null, E('p', {}, ['Не удалось открыть установку. Обновите страницу LuCI.']));
					}
				});
				const system = nav.querySelector('a[href*="/admin/system/"]')?.closest('details');
				nav.insertBefore(button, system?.nextElementSibling || nav.querySelector('a[href*="/admin/dementre/"]')?.closest('details') || nav.querySelector('a[href$="/logout"]'));
			}
			setupVisibility(document.getElementById('topmenu'), pins, hidden);
			setupNavigation(document.getElementById('topmenu'), side, toggle);
			revealCurrent();
			if (groups?.services?.children?.['zapret-manager']?.satisfied)
				watchManager(document.getElementById('topmenu'));
		});
		watchTabs(L.env.dispatchpath);
		window.dmMountEffects(sideLayer);
		if (options.dashboard !== '0' && L.env.dispatchpath.join('/') === 'admin/status/overview')
			L.require('dementre').then(dashboard => dashboard.mount());
	}
});
