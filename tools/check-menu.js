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
	if (!options.alone) services.dns = { title: 'DNS', children: { settings: { title: 'Настройки' } } };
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
	return { heading: elements['dm-path'].textContent, nav: elements.topmenu.children, tabs: elements.tabmenu.children[0]?.children.map(li => li.children[0]) || [] };
}

const main = render(managerPath);
const [manager, services] = main.nav;
assert.equal(manager.tag, 'details');
assert.equal(manager.open, true);
assert.equal(manager.children[0].tag, 'summary');
assert.deepEqual(manager.children.map(n => n.textContent), ['Zapret Manager', 'Дашборд', 'Система']);
assert.deepEqual(manager.children.slice(1).map(a => a.href), [managerPath + '/dashboard', managerPath + '/system']);
assert.equal(manager.children[1]['aria-current'], 'page');
assert.equal(main.heading, 'Zapret Manager   /   Дашборд');
assert.equal(main.tabs.length, 0);
assert.equal(services.open, false);
assert.deepEqual(services.children.map(n => n.textContent), ['Службы', 'DNS']);

const direct = render(managerPath + '/system', { alone: true });
assert.equal(direct.nav.length, 1);
assert.equal(direct.nav[0].children[2]['aria-current'], 'page');
assert.equal(direct.nav[0].children[1]['aria-current'], undefined);
assert.equal(direct.tabs.length, 0);

const dns = render('admin/services/dns/settings');
assert.equal(dns.nav[0].open, false);
assert.equal(dns.nav[1].open, true);
assert.equal(dns.tabs[0].href, 'admin/services/dns/settings');
assert.equal(dns.tabs[0]['aria-current'], 'page');
for (const options of [{ hidden: true }, { absent: true }]) {
	const { nav } = render('admin/services/dns', options);
	assert.deepEqual(nav.map(n => n.tag), ['details']);
}
console.log('Проверки меню Zapret Manager пройдены');
