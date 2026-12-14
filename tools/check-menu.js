// Проверка меню без роутера. Имитируем поведение псевдонимов в LuCI 24.10.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../htdocs/luci-static/resources/menu-dementre.js'), 'utf8');
const managerPath = 'admin/services/zapret-manager';

function element(tag, attrs, child) {
	return {
		tag, ...attrs, children: child ? [child] : [], style: {}, classList: { add() {} },
		append(item) { this.children.push(item); },
		prepend(item) { this.children.unshift(item); },
		setAttribute(name, value) { this[name] = value; }
	};
}

function render(route, options = {}) {
	const manager = {
		title: 'Zapret Manager', satisfied: !options.hidden,
		action: { type: 'alias', path: managerPath + '/dashboard' },
		children: {
			dashboard: { title: 'Дашборд' },
			hosts: { title: 'Hosts', satisfied: false },
			system: { title: 'Система' }
		}
	};
	const services = {};
	if (!options.absent) services['zapret-manager'] = manager;
	if (!options.alone) services.dns = { title: 'DNS' };
	const tree = { children: { admin: { title: 'Администрирование', children: {
		services: { title: 'Службы', children: services }
	} } } };
	const ui = { menu: { getChildren(parent) {
		return Object.entries(parent.children || {}).filter(([, n]) => n.satisfied !== false)
			.map(([name, n]) => n.action?.type === 'alias'
				? { name, title: n.title, children: n.children.dashboard.children } : { name, ...n });
	} } };
	const elements = { topmenu: element('nav'), tabmenu: element('div'), 'dm-path': element('span') };
	const document = {
		createElement: element, createElementNS: (_, tag) => element(tag),
		getElementById: id => elements[id]
	};
	const L = { env: { dispatchpath: route.split('/') }, url: (...parts) => parts.join('/') };
	const renderMenu = new Function('ui', 'document', 'L', 'E', '_',
		src.slice(0, src.indexOf('return baseclass.extend')) + 'return render;');
	renderMenu(ui, document, L, element, title => title)(tree);
	return { nav: elements.topmenu.children, tabs: elements.tabmenu.children[0]?.children.map(li => li.children[0]) || [] };
}

const main = render(managerPath);
assert.equal(main.nav[0].href, managerPath);
assert.equal(main.nav[0]['aria-current'], 'page');
assert.deepEqual(main.nav[1].children.map(n => n.textContent), ['Службы', 'DNS']);
assert.deepEqual(main.tabs.map(a => a.href), [managerPath + '/dashboard', managerPath + '/system']);
assert.equal(main.tabs[0]['aria-current'], 'page');
const direct = render(managerPath + '/system', { alone: true });
assert.equal(direct.nav.length, 1);
assert.equal(direct.tabs[1]['aria-current'], 'page');
assert.equal(render('admin/services/dns').tabs.length, 0);
for (const options of [{ hidden: true }, { absent: true }]) {
	const { nav } = render('admin/services/dns', options);
	assert.deepEqual(nav.map(n => n.tag), ['details']);
}
console.log('Проверки меню Zapret Manager пройдены');
