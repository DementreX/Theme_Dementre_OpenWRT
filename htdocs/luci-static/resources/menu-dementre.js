'use strict';
'require baseclass';
'require ui';
'require rpc';
'require poll';
'require session';

// Меню Dementre основано на модуле menu-bootstrap.js из LuCI (Apache-2.0).
const icons = {
	'dementre-stats': 'M3 3v18h18M6 15l4-5 4 3 6-8',
	'dementre-resources': 'M3 3v18h18M7 16v-5m5 5V5m5 11V8',
	install: 'M12 5v14M5 12h14',
	status: 'M3 12h4l3-9 4 18 3-9h4',
	network: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
	vpn: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM9 12l2 2 4-5',
	system: 'M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4h4V4zM7 10v4h4v-4zM14 16v4h4v-4z',
	'zapret-manager': 'M3 5h18v14H3zM6 12h3l2-4 3 8 2-4h2',
	logout: 'M10 4H4v16h6m-1-8h12l-5-5m5 5-5 5',
	dementre: 'M2 3h10a9 9 0 1 1 0 18H2l3.5-4H12a5 5 0 1 0 0-10H5.5ZM2.5 8l8 4-8 4 2-4Z',
	services: 'M4 3h6v6H4zM14 3h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
	overview: 'M3 19a10 10 0 1 1 18 0ZM12 15l5-6M6 13h1m5-6v1m5 5h1',
	routes: 'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
	firewall: 'M2 4h20v16H2zM2 9h20M2 15h20M7 4v5m10-5v5m-5 0v6m-5 0v5m10-5v5',
	logs: 'M5 2h10l4 4v16H5zM14 2v5h5M9 11h6m-6 4h6m-6 4h3',
	processes: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
	channel_analysis: 'M3 20v-4m5 4v-8m5 8V8m5 12V4',
	realtime: 'M3 3v18h18M6 15l5-6 4 4 6-8',
	admin: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
	'package-manager': 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
	startup: 'M4 5l10 7-10 7zM18 5v14',
	crontab: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
	mounts: 'M2 14l4-10h12l4 10v6H2zM2 14h20M6 17h1m3 0h1',
	leds: 'M9 17c0-3-4-4-4-9a7 7 0 0 1 14 0c0 5-4 6-4 9zM10 21h4',
	flash: 'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
	reboot: 'M12 2v10M6 5a9 9 0 1 0 12 0',
	wireless: 'M2 9q10-10 20 0M5 13q7-7 14 0M8 17q4-4 8 0M12 20v.2',
	switch: 'M2 6h20v12H2zM6 11v3m4-3v3m4-3v3m4-3v3',
	dhcp: 'M3 3h18v7H3zM3 14h18v7H3zM7 6.5h2M7 17.5h2',
	diagnostics: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
	dashboard: 'M3 3h7v10H3zM14 3h7v6h-7zM3 17h7v4H3zM14 13h7v8h-7z',
	zapret2: 'M14 2 4 14h7l-1 8 10-12h-7Z',
	steer: 'M6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M6 6h10a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h10M22 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
	forkozz: 'M2 4l6 4h8l6-4-2 10-8 7-8-7zM7 12l2 1m8-1-2 1m-4 3h2',
	hosts: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
	adblock: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM7 12h10',
	doh: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
	awg: 'M21 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0M11 12l-9 9m2-2 2 2m1-5 2 2M16 7h.2',
	tailscale: 'M2 4h20v13H2zM12 17v4m-5 0h10M8 10h8l-3-3m3 3-3 3',
	terminal: 'M2 4h20v16H2zM6 9l3 3-3 3m6 0h5',
	tgproxy: 'M2 11 22 3l-5 18-6-6-3 3v-5zM8 13l9-6-6 8',
	mixomo: 'M2 8l10-6 10 6-10 6zM2 12l10 6 10-6M2 16l10 6 10-6',
	bytetube: 'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4ZM10 9l5 3-5 3z',
	openwrt: 'M2 13h20v7H2zM6 13V4m12 9V4M6 16.5h1m4 0h1',
	thanks: 'M12 21 4 13C-3 6 6-1 12 6c6-7 15 0 8 7Z',
	settings: 'M10 2h4l1 3 3 1 3 4-2 2 2 2-3 4-3 1-1 3h-4l-1-3-3-1-3-4 2-2-2-2 3-4 3-1ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
	update: 'M12 3v13m-5-5 5 5 5-5M3 15v5h18v-5',
	default: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};

Object.assign(icons, {
	iptables: icons.firewall, nftables: icons.firewall, opkg: icons['package-manager'],
	wifi: icons.wireless, dns: icons.dhcp, strategy: icons.vpn, monitor: icons.status,
	wireguard: icons.vpn, wg: icons.vpn
});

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

// Цвет раздела сохраняется у его дочерних страниц и закреплённых служб.
const tones = new Map([
	['status',0], ['system',1], ['network',2], ['services',3], ['logout',4],
	['zapret-manager',5], ['dementre',0], ['dementre-resources',4], ['dementre-stats',1], ['install',5]
]);
function menuRow(tag, node, path) {
	const row = link(tag, node, path);
	if (path.length) row.setAttribute('data-dm-route', path.join('/'));
	const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	icon.setAttribute('viewBox', '0 0 24 24');
	icon.setAttribute('aria-hidden', 'true');
	const group = path[1] === 'services' ? path[2] || 'services' : path[1] || node.name;
	const tone = tones.get(group) ?? Array.from(group).reduce((n,c) => n+c.codePointAt(0),0)%6;
	icon.setAttribute('data-dm-tone', String(tone));
	if (node.name === 'dementre') icon.setAttribute('class', 'dm-logo');
	const shape = document.createElementNS(icon.namespaceURI, 'path');
	shape.setAttribute('d', Object.prototype.hasOwnProperty.call(icons, node.name) ? icons[node.name] : icons.default);
	icon.append(shape);
	row.prepend(icon);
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
		ui.showModal('Боковое меню', [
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
				ui.showModal('Службы в боковом меню', [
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
	let width=0;
	function paint() {
		if (!width || !source.width || !source.height) return;
		const crop=Math.min(source.width,Math.round(source.width*width/source.clientWidth));
		if (layer.width!==crop) layer.width=crop;
		if (layer.height!==source.height) layer.height=source.height;
		ctx.clearRect(0,0,crop,layer.height);
		ctx.drawImage(source,0,0,crop,source.height,0,0,crop,layer.height);
	}
	new ResizeObserver(()=>{
		width=side.clientWidth;
		holder.style.setProperty('--dm-side-height',side.clientHeight+'px');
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
