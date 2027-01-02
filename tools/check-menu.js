// Проверка меню без роутера. Имитируем поведение псевдонимов в LuCI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const glyphSource = fs.readFileSync(path.join(__dirname, '../htdocs/luci-static/resources/dementre-icons.js'),'utf8');
const loadIcons = new Function('document','baseclass',glyphSource);
const src = fs.readFileSync(path.join(__dirname, '../htdocs/luci-static/resources/menu-dementre.js'), 'utf8');
const menuSource = src.slice(0, src.indexOf('return baseclass.extend'));
const manifest = require('../root/usr/share/luci/menu.d/luci-theme-dementre.json');
const managerPath = 'admin/services/zapret-manager';

function element(tag, attrs, child) {
	return {
		tag, addEventListener() {}, ...attrs, children: child ? [child] : [], style: {}, classList: { add() {} },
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
			hosts: { title: 'Hosts', satisfied: !!options.hosts },
			system: { title: 'Система' }
		}
	};
	const services = {};
	if (!options.absent) services['zapret-manager'] = manager;
	if (!options.alone) services.dns = { title: 'DNS', children: { settings: { title: 'Настройки' } } };
	const tree = { children: { admin: { title: 'Администрирование', children: {
		services: { title: 'Службы', children: services }
	} } } };
	if (options.resources) tree.children.admin.children['dementre-stats'] = manifest['admin/dementre-stats'];
	if (options.resources) tree.children.admin.children['dementre-resources'] = manifest['admin/dementre-resources'];
	if (options.theme) {
		const groups = tree.children.admin.children;
		groups.logout = { title: 'Выйти' };
		groups.dementre = { ...manifest['admin/dementre'], children: {
			settings: { ...manifest['admin/dementre/settings'], satisfied: !options.noSettings },
			update: manifest['admin/dementre/update']
		} };
		groups.other = { title: 'Другой раздел' };
	}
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
	const renderMenu = new Function('navicons','ui', 'document', 'L', 'E', '_',
		menuSource + 'return render;');
	renderMenu(loadIcons(document,{extend:x=>x}), ui, document, L, element, title => title)(tree, new Set([...(options.nested ? [] : ['zapret-manager']), ...(options.pins || [])]));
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
assert.equal(manager.id, 'dm-zapret-menu');
assert.ok(manager.children.every(item => !item['data-dm-component']));
const withHosts = render(managerPath + '/hosts', { hosts: true });
assert.equal(withHosts.nav[0].children[2]['data-dm-component'], 'hosts');

const { componentState, components } = new Function(menuSource + 'return { componentState, components };')();
assert.equal(components.size, 14);
assert.equal(components.get('podkoplite'), 'podkop');
assert.equal(components.get('strategy'), 'zapret');
assert.equal(components.get('forkozz'), 'forkop');
assert.equal(components.get('tgproxy'), 'tg');
for (const key of components.values()) {
	for (const [code, expected] of [[0, null], [1, 'running'], [2, 'warning'], [3, 'warning'], [4, 'stopped'], [99, null]]) {
		assert.equal(componentState({ dots: { [key]: code }, [key]: 1 }, key), expected, key + ' ' + code);
	}
	assert.equal(componentState({}, key), null);
}
assert.equal(componentState({ zapret: 2 }, 'zapret'), 'stopped');
assert.equal(componentState({ steer: 5 }, 'steer'), 'stopped');
assert.equal(componentState({ steer: 1, steer_fail: true }, 'steer'), 'warning');
assert.equal(componentState({ steer: 1, steer_flow_warn: true }, 'steer'), 'warning');
assert.equal(componentState({ zapret: 1, ipv6_warn: true }, 'zapret'), 'warning');
assert.equal(componentState({ zapret2: 1, flow_warn: true }, 'zapret2'), 'warning');
assert.equal(componentState({ zapret2: 0, flow_warn: true }, 'zapret2'), null);
assert.equal(componentState({ dots: { ts: 4 }, tsc: 3 }, 'ts'), 'warning');
assert.equal(componentState({ awg: 1, awg_total: 0 }, 'awg'), 'stopped');
const theme = render('admin/dementre/settings', { theme: true });
const section = theme.nav.at(-2);
assert.equal(theme.nav.at(-1).textContent, 'Выйти');
assert.equal(section.open, true);
assert.deepEqual(section.children.map(row => row.textContent), ['Dementre', 'Настройки темы', 'Обновление темы']);
assert.equal(section.children[1]['aria-current'], 'page');
assert.equal(section.children[2].href, 'admin/dementre/update');
assert.equal(manifest['admin/system/dementre'].title, undefined);
assert.equal(manifest['admin/system/dementre'].action.path, section.children[2].href);
const restricted = render('admin/dementre/update', { theme: true, noSettings: true }).nav.at(-2);
assert.equal(restricted.children.length, 2);
assert.equal(restricted.children[1]['aria-current'], 'page');
for (const group of theme.nav.filter(item => item.tag === 'details')) {
	for (const item of group.children) {
		const icon = item.children[0];
		assert.equal(icon.tag, 'svg');
		assert.equal(icon['aria-hidden'], 'true');
		assert.match(icon['data-dm-tone'], /^[0-5]$/);
		assert.ok(icon.children[0].d.startsWith('M'));
	}
}
console.log('Проверки меню Dementre, значков и индикаторов Zapret Manager пройдены');

// Видимость запоминается по пути. Пустые разделы скрываем, выход оставляем.
const hidden = ['admin/dementre/settings', managerPath];

const setup = new Function(menuSource.slice(
	menuSource.indexOf('function setupVisibility'), menuSource.indexOf('function render(tree,')) +
	'\nreturn setupVisibility;')();
for (const node of theme.nav) {
	node.querySelector = () => node.tag === 'details' ? node.children[0] : null;
	node.querySelectorAll = () => node.children.filter(item => item.tag === 'a');
	for (const item of [node, ...node.children])
		item.dataset = { dmRoute: item['data-dm-route'] };
}
function applyVisibility() {
	setup({ children: theme.nav, addEventListener() {} }, new Set(), new Set(hidden));
}
applyVisibility();
assert.equal(section.hidden, false);
assert.equal(section.children[1].hidden, false);
assert.equal(section.children[2].hidden, false);
assert.equal(theme.nav.find(node => node.id === 'dm-zapret-menu').hidden, true);
hidden.push('admin/dementre/update', 'admin/logout');
applyVisibility();
assert.equal(section.hidden, false);
assert.equal(section.children[2].hidden, true);
assert.ok(!theme.nav.at(-1).hidden);
hidden.length = 0;
applyVisibility();
assert.equal(section.hidden, false);
assert.equal(section.children[1].hidden, false);
console.log('Скрытие и восстановление пунктов бокового меню проверены');

const pinned = render('admin/services/dns/settings', { pins: ['dns', 'missing'] });
assert.equal(pinned.nav.length, 2);
assert.equal(pinned.nav[1].children[0].textContent, 'DNS');
assert.equal(pinned.nav[1].children[1].href, 'admin/services/dns/settings');
assert.equal(pinned.nav[1].children[1]['aria-current'], 'page');
assert.equal(pinned.tabs.length, 0);
assert.equal(render('admin/services/dns', { absent: true, pins: ['dns'] }).nav.length, 1);

// Общий список по умолчанию, личный список и возврат к настройкам роутера.
const store = new Map();
const read = new Function('L', 'localStorage', menuSource + 'return readMenu;')(
	{ env: { scriptname: 'test' } }, { getItem: key => store.get(key) });
const nav = { dataset: { menu: JSON.stringify({ hidden: ['admin/system'], pins: ['dns'] }) } };
store.set('dementre.menu.test', JSON.stringify({ hidden: ['admin/network'], pins: [] }));
assert.ok(read(nav).pins.has('dns'));
store.set('dementre.personal.test', '1');
assert.ok(read(nav).hidden.has('admin/network'));
assert.ok(read(nav).pins.has('zapret-manager'));
store.set('dementre.menu.test', JSON.stringify({ version: 2, hidden: [], pins: [] }));
assert.equal(read(nav).pins.size, 0);
store.set('dementre.personal.test', '0');
assert.ok(read(nav).hidden.has('admin/system'));

const nested = render(managerPath, { nested: true, alone: true });
assert.equal(nested.nav.length, 1);
assert.deepEqual(nested.nav[0].children.map(n => n.textContent), ['Службы', 'Zapret Manager']);
assert.equal(nested.tabs[0].href, managerPath + '/dashboard');
assert.equal(nested.tabs[0]['aria-current'], 'page');
assert.equal(render(managerPath + '/system', { nested: true }).tabs[1]['aria-current'], 'page');
assert.ok(read(nav).pins.has('zapret-manager'));

const resources = render('admin/dementre-resources', { resources:true, absent:true }).nav.find(n => n.href === 'admin/dementre-resources');
assert.equal(resources.textContent, 'Мониторинг ресурсов');
assert.equal(resources['aria-current'], 'page');

const statsNav=render('admin/dementre-stats',{resources:true,theme:true,absent:true}).nav;
assert.equal(statsNav.at(-4).textContent,'Мониторинг ресурсов');
assert.equal(statsNav.at(-3).textContent,'Статистика');
assert.equal(statsNav.at(-3)['aria-current'],'page');

// Основные пакеты обеих веток, включая переименованные и закреплённые службы.
const gallery=loadIcons({createElementNS:(_,tag)=>element(tag)},{extend:x=>x});
const glyph=(id,route='admin/services/'+id)=>gallery.create(id,route.split('/'));
for (const name of (
	'status system services network vpn docker statistics dashboard logout telephony overview routes routesj iptables nftables logs processes channel_analysis realtime ' +
	'admin package-manager opkg apk startup crontab mounts leds flash reboot acl advanced_reboot attendedsysupgrade commands filebrowser filemanager ' +
	'babeld dawn dsl keepalived mwan3 softether splash strongswan vnstat2 wifihistory bmx7 cloudshark dcwapd dhcp diagnostics dns eoip firewall librespeed lorawan-basicstation qos siitwizard sqm sshnpd switch usteer wireless ' +
	'acme adblock adblock-fast adguardhome antiblock apinger aria2 banip chrony clamav coovachilli ddns dockerman dump1090 dynapoint email frpc frps fwknopd hd_idle https-dns-proxy irqbalance ksmbd lldpd lxc lxccm minidlna mjpg-streamer mosquitto natmap nextdns nft-qos nlbw nut olsr olsrd olsrd6 omcproxy openlist openwisp p910nd pagekitec pbr privoxy radicale3 rp-pppoe-relay rp-pppoe-server rustdesk-server samba4 ser2net smartdns snmpd squid sshtunnel tailscale tinyproxy tor transmission travelmate ttyd udpxy uhttpd unbound upnp ustreamer v2raya watchcat weechat wifischedule wol xfrpc xinetd ' +
	'cloudflared libreswan ocserv openvpn strongswan-swanctl wireguard zapret-manager podkoplite zerotier openclash passwall2'
).split(' ')) {
	const icon=glyph(name);
	assert.notEqual(icon['data-dm-icon'],'extension',name);
	assert.match(icon.children[0].d,/^M[\d. ,a-zA-Z-]+$/,name);
}
assert.equal(glyph('network','admin/network/network')['data-dm-icon'],'interfaces');
assert.equal(glyph('luci-app-ADGUARDHOME')['data-dm-icon'],'adguardhome');
assert.equal(glyph('vendor-wifi-tool')['data-dm-icon'],'wireless');
assert.notEqual(glyph('foobar').children[0].d,glyph('example-extension').children[0].d);
for (const id of ['__proto__','constructor','<img>','unknown-service']) {
	assert.match(glyph(id).children[0].d,/^M[\d. ,a-zA-Z-]+$/);
}
const header=fs.readFileSync(path.join(__dirname,'../ucode/template/themes/dementre/header.ut'),'utf8');
const allowed=header.match(/theme\?\.icon_style in \[([^\]]+)\]/)[1].replace(/'/g,'').split(',');
assert.deepEqual(allowed,Object.keys(gallery.styles));
console.log('Проверены значки компонентов и все варианты оформления меню');
