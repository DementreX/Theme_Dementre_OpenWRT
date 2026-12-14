'use strict';
'require baseclass';
'require ui';

// Меню Dementre основано на модуле menu-bootstrap.js из LuCI (Apache-2.0).
const icons = {
	status: 'M3 12h4l3-9 4 18 3-9h4',
	network: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
	vpn: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM9 12l2 2 4-5',
	system: 'M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4h4V4zM7 10v4h4v-4zM14 16v4h4v-4z',
	'zapret-manager': 'M3 5h18v14H3zM6 12h3l2-4 3 8 2-4h2',
	logout: 'M10 4H4v16h6m-1-8h12l-5-5m5 5-5 5',
	default: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};

function link(tag, node, path) {
	const el = document.createElement(tag);
	el.textContent = _(node.title);
	if (tag === 'a') el.href = L.url(...path);
	return el;
}

function menuRow(tag, node, path) {
	const row = link(tag, node, path);
	const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	icon.setAttribute('viewBox', '0 0 24 24');
	icon.setAttribute('aria-hidden', 'true');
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

function addManager(nav, group, manager, url) {
	const route = url.concat(manager.name);
	const row = menuRow('a', manager, route);
	nav.append(row);
	const path = L.env.dispatchpath;
	if (!route.every((part, i) => path[i] === part)) return;

	// В LuCI 24.10 getChildren подставляет на место псевдонима узел
	// дашборда. Вкладки принадлежат исходному разделу Zapret Manager.
	const original = group.children[manager.name];
	const target = original.action?.type === 'alias' ? original.action.path.split('/') : [];
	const active = path.length > route.length ? path : target;
	row.setAttribute('aria-current', 'page');
	const title = ui.menu.getChildren(original).find(page => page.name === active[route.length])?.title;
	document.getElementById('dm-path').textContent = _(manager.title) + (title ? '   /   ' + _(title) : '');
	document.getElementById('tabmenu').classList.add('dm-manager-tabs');
	tabs(original, route, active);
}

function render(tree) {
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
	for (const group of ui.menu.getChildren(mode)) {
		const url = [mode.name, group.name];
		const visible = ui.menu.getChildren(group);
		const manager = group.name === 'services' && visible.find(child => child.name === 'zapret-manager');
		const children = manager ? visible.filter(child => child !== manager) : visible;
		const current = path[1] === group.name && (!manager || path[2] !== manager.name);
		if (manager) addManager(nav, group, manager, url);
		if (manager && !children.length) continue;

		const row = menuRow(children.length ? 'summary' : 'a', group, url);
		if (!children.length) {
			nav.append(row);
			continue;
		}
		const section = document.createElement('details');
		section.open = current;
		section.append(row);
		for (const child of children) {
			const next = url.concat(child.name);
			const item = link('a', child, next);
			if (current && path[2] === child.name) {
				item.setAttribute('aria-current', 'page');
				document.getElementById('dm-path').textContent = _(group.title) + '   /   ' + _(child.title);
				tabs(child, next);
			}
			section.append(item);
		}
		nav.append(section);
	}
}

return baseclass.extend({
	__init__() {
		const toggle = document.getElementById('dm-toggle');
		const side = document.getElementById('dm-side');
		function show(open) {
			document.body.classList.toggle('dm-open', open);
			toggle.setAttribute('aria-expanded', String(open));
		}
		toggle.addEventListener('click', () => show(!document.body.classList.contains('dm-open')));
		document.addEventListener('click', e => {
			if (!side.contains(e.target) && e.target !== toggle) show(false);
		});
		document.addEventListener('keydown', e => {
			if (e.key === 'Escape') show(false);
		});
		ui.menu.load().then(render);
		if (L.env.dispatchpath.join('/') === 'admin/status/overview')
			L.require('dementre').then(dashboard => dashboard.mount());
	}
});
