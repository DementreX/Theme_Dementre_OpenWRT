'use strict';
'require baseclass';

const styles = {
	classic:'Контур', bold:'Жирный', duo:'Двухтонный', colors:'Разноцветный', tiles:'Плитки', neon:'Неон',
	circles:'Круги', glass:'Стекло', retro:'Ретро', frames:'Рамки', gradient:'Градиент', stickers:'Наклейки'
};

const tones = new Map([
	['status',0], ['system',1], ['network',2], ['services',3], ['logout',4],
	['zapret-manager',5], ['dementre',0], ['dementre-resources',4], ['dementre-stats',1], ['install',5]
]);

const paths = {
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
	'channel-analysis': 'M3 20v-4m5 4v-8m5 8V8m5 12V4',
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

	// Состояние, система, сеть.
	interfaces: 'M3 4h18v13h-5v3H8v-3H3zM7 4v5m5-5v5m5-5v5',
	acl: 'M5 10V7a7 5 0 0 1 14 0v3M3 10h18v11H3zM9 15l2 2 4-4',
	'advanced-reboot': 'M4 12a8 8 0 1 0 3-6L3 9m0-6v6h6M12 8v5l3 2',
	attendedsysupgrade: 'M3 5h18v11H3zM8 20h8m-4-4v4M9 11l3-3 3 3m-3-3v5',
	filebrowser: 'M2 19V5h7l3 3h10v3M2 20l4-9h16l-4 9Z',
	filemanager: 'M2 20V4h7l3 3h10v13zM7 12h10M7 16h6',
	dsl: 'M2 12h4l3-7 5 14 3-7h5M4 5h1m14 14h1',
	wifihistory: 'M3 9q8-9 18-2M5 13q3-4 7-4M7 17l1-1M22 16a6 6 0 1 1-12 0 6 6 0 1 1 12 0M16 13v3l2 1',
	babeld: 'M3 7l5 4 4-7 4 7 5-4M3 7l3 12h12l3-12M6 16h12',
	keepalived: 'M12 21C9 18 2 13 2 7a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 6-7 11-10 14M5 12h4l2-4 3 8 2-4h3',
	vnstat2: 'M3 3v18h18M7 16v-4h4v4m3 0V6h4v10',
	dawn: 'M2 18h20M6 18a6 6 0 1 1 12 0M12 3v4M3 8l3 3M21 8l-3 3M6 21h12',
	cloudshark: 'M2 17c5-3 7-8 6-14 6 3 10 8 11 14M2 20q3-3 6 0t6 0 6 0',
	mwan3: 'M2 5h5v5H2zm15 0h5v5h-5zM9 16h6v5H9zM5 10v3h14v-3m-7 3v3',
	qos: 'M4 19V5m-3 3 3-3 3 3M10 18h11m-11-6h8m-8-6h5',
	sqm: 'M3 18h18M3 12h13M3 6h7M16 5l2 2 4-5',
	librespeed: 'M3 18a10 10 0 0 1 13-13M19 8q4 4 2 10H3M12 14l9-11M6 12h1m4-4v1',
	'lorawan-basicstation': 'M9 21l3-12 3 12M6 14a8 8 0 0 1 0-11m12 0a8 8 0 0 1 0 11M9 6q-3 3 0 5m6-5q3 3 0 5M8 21h8',
	bmx7: 'M4 4h16L10 21M5 11h10M4 4l4 4M20 17l-3 3-3-3',
	dcwapd: 'M2 7q4-5 9 0M4 10q2-3 5 0M13 7q5-5 9 0M15 10q3-3 5 0M6 14v4h12v-4M12 18v4',
	usteer: 'M2 7q10-9 20 0M6 11q6-6 12 0M2 18h20m-16-4-4 4 4 4m12-8 4 4-4 4',
	eoip: 'M2 8h6v8H2zm14 0h6v8h-6zM8 12h8M5 5q7-6 14 0M5 19q7 6 14 0',
	siitwizard: 'M4 21l15-15-2-2L2 19zM5 3v6m-3-3h6m10 8v6m-3-3h6',
	sshnpd: 'M3 5h18v14H3zM7 9l3 3-3 3m7-5 4 4m0-4-4 4',

	// Службы и приложения LuCI.
	acme: 'M6 14H4V3h16v11h-2M8 6h8M16 14a4 4 0 1 1-8 0 4 4 0 1 1 8 0M9 17l-1 5 4-2 4 2-1-5',
	'adblock-fast': 'M7 3h10l4 5v8l-4 5H7l-4-5V8zM13 6l-4 7h6l-3 5',
	adguardhome: 'M3 5l9-3 9 3v6q0 6-9 11-9-5-9-11ZM7 13l5-5 5 5M10 11v5h4v-5',
	antiblock: 'M19 7a5 5 0 0 0-10 0v3M4 10h15v11H4zM8 16h7l-3-3m3 3-3 3',
	apinger: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 12l7-7M7 12a5 5 0 0 1 5-5m5 5a5 5 0 0 1-5 5',
	aria2: 'M7 4v11m-4-4 4 4 4-4M17 4v11m-4-4 4 4 4-4M3 20h18',
	banip: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M5.5 5.5l13 13',
	chrony: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5H8M12 3v1m0 16v1M3 12h1m16 0h1',
	clamav: 'M7 9h10v7a5 5 0 0 1-10 0zM9 9V7a3 3 0 1 1 6 0v2M5 5l2 4m10 0 2-4M3 13h4m10 0h4M4 20l3-3m10 0 3 3M12 13v6',
	coovachilli: 'M2 6q10-8 20 0M6 10q6-5 12 0M5 15h14v6H5zM9 18h.1m3 0h.1m3 0h.1',
	ddns: 'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6M9 12h6',
	dns: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
	dump1090: 'M12 2q2 0 2 6l8 6v2l-8-3v5l3 2v2l-5-1-5 1v-2l3-2v-5l-8 3v-2l8-6q0-6 2-6Z',
	dynapoint: 'M9 20v-6m6 6V7M3 20v-2M21 20V3M3 10l4-4 3 3 5-6',
	email: 'M2 5h20v14H2zM3 6l9 7 9-7M3 18l6-6m6 0 6 6',
	frpc: 'M3 5h12v4M3 5v14h12v-4M8 12h14l-4-4m4 4-4 4',
	frps: 'M10 4h11v16H10v-4M10 4v4M2 12h14l-4-4m4 4-4 4',
	xfrpc: 'M3 5h5v14H3zM21 7h-5a5 5 0 0 0 0 10h5m-3-3 3 3-3 3',
	fwknopd: 'M5 21V4l12-2v19ZM17 5h3v16H3M13 12h.2M2 9l2 1m-2 5 2-1',
	'hd-idle': 'M2 12l3-8h6M2 12h19v8H2zM6 16h2M15 3h6l-6 6h6',
	'https-dns-proxy': 'M10 20a9 9 0 1 1 10-12M2 11h9M11 2q-7 8-1 17M13 13h9v8h-9zM15 13v-2a2.5 2.5 0 0 1 5 0v2',
	irqbalance: 'M3 4h6v6H3zm12 10h6v6h-6zM4 14v4h7m-3-3 3 3-3 3M20 10V6h-7m3-3-3 3 3 3',
	ksmbd: 'M2 18V5h7l3 3h10v10M4 15h16M12 15v6M7 21h10',
	lldpd: 'M3 5h13v6H3zM7 8h2M19 17a5 5 0 1 1-10 0 5 5 0 1 1 10 0M18 20l3 2M3 15v4h3',
	lxc: 'M12 2l9 5v10l-9 5-9-5V7zM8 9v6l4 2 4-2V9l-4-2z',
	minidlna: 'M2 15v-10h20v14H11m-9-6q7 0 7 7m-7-3q3 0 3 3m-3 0v.2M11 9l5 3-5 3z',
	'mjpg-streamer': 'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
	ustreamer: 'M2 6h13v12H2zM15 10l7-4v12l-7-4z',
	mosquitto: 'M4 19v.2M3 14q7 0 7 7M3 8q13 0 13 13M3 2q19 0 19 19',
	natmap: 'M3 5h5v5H3zM16 14h5v5h-5zM8 7h10v4m-2 6H5v-4',
	nextdns: 'M4 18V6l10 12V6M17 8l4 4-4 4',
	'nft-qos': 'M3 4h18v5H3zM3 14h10m-10 5h6M16 16l2 2 4-5',
	nlbw: 'M3 6h18M3 12h18M3 18h18M7 4v4m9 2v4m-6 2v4',
	nut: 'M3 6h16v12H3zM19 10h3v4h-3M12 9l-3 4h4l-2 3',
	olsr: 'M12 3l9 16H3zM3 19l9-5 9 5M12 3v11',
	omcproxy: 'M4 9h6v6H4zM10 12h4l5-7m-5 7 5 7m-3-7h5M17 5h3m-3 14h3',
	openlist: 'M3 19V6h7l3 3h8v10zM7 13h10M7 16h6',
	openwisp: 'M6 9a5 5 0 0 0 0 10h12a4 4 0 0 0 0-8A6 6 0 0 0 6 9M8 12q4-4 8 0m-6 3q2-2 4 0',
	p910nd: 'M6 7V3h12v4M6 17H2V8h20v9h-4M6 14h12v7H6zM17 11h1',
	pagekitec: 'M4 6l16-3-3 16-9-4zM4 6l13 13M8 15 20 3M8 15l-4 2 3 2-4 3',
	pbr: 'M5 21V4m-3 3 3-3 3 3M5 16h7l8-8m-6 0h6v6',
	privoxy: 'M2 7l10 2 10-2-2 10-5 1-3-4-3 4-5-1zM6 12h2m8 0h2',
	radicale3: 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M7 14h2m4 0h2m-8 3h2',
	'rp-pppoe-relay': 'M3 4v6h6V4M6 10v4q0 6 6 6t6-6v-4M15 4v6h6V4M6 4v2m12-2v2',
	'rp-pppoe-server': 'M5 4h14v8H5zM9 8h2M12 12v5M3 17h18M4 17v4m8-4v4m8-4v4',
	'rustdesk-server': 'M2 4h20v13H2zM7 21h10m-5-4v4M8 8l4 6 4-6z',
	samba4: 'M3 6h8l2 3h8v10H3zM7 14h10m-3-3 3 3-3 3',
	ser2net: 'M3 4h18l-3 9H6zM8 8h.1m4 0h.1m4 0h.1M12 13v5h7l-3-3m3 3-3 3',
	smartdns: 'M2 12l5-8h10l5 8-5 8H7zM13 7l-4 6h6l-3 4',
	snmpd: 'M3 4h18v13H3zM8 21h8m-4-4v4M7 13v-2m5 2V7m5 6V9',
	splash: 'M12 2c-2 4-8 9-8 13a8 7 0 1 0 16 0c0-4-6-9-8-13M8 15q0 3 3 3',
	squid: 'M5 14Q5 6 12 2q7 4 7 12zM9 10h.2m5.6 0h.2M8 14l-3 6m7-6v8m4-8 3 6',
	sshtunnel: 'M3 20v-8a9 9 0 0 1 18 0v8M7 20v-8a5 5 0 0 1 10 0v8M10 12l3 3-3 3',
	tinyproxy: 'M3 6h10v12H3zM8 12h13m-4-4 4 4-4 4',
	tor: 'M13 2q-1 4 4 7c9 7 1 14-6 13-10-1-11-10-4-14L5 4l6 3zM11 8q-8 11 1 14 8-4-1-14Z',
	transmission: 'M3 15a9 9 0 1 1 18 0M8 9h8m-4 0v8M3 19h18',
	travelmate: 'M2 8h20v12H2zM9 8V4h6v4M6 13q6-6 12 0M9 16q3-3 6 0',
	udpxy: 'M3 12l7-6v12zM13 12l7-6v12z',
	uhttpd: 'M3 4h18v16H3zM3 9h18M7 6.5h.2m3 0h.2M9 13l-2 2 2 2m6-4 2 2-2 2',
	unbound: 'M3 4v9a9 9 0 0 0 18 0V4M8 4v9a4 4 0 0 0 8 0V4',
	upnp: 'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4',
	v2raya: 'M2 5l6 14h3l6-14M13 19h8l-4-6',
	watchcat: 'M4 4l5 4h6l5-4v10a8 7 0 1 1-16 0zM8 13h1m6 0h1m-5 4h2',
	weechat: 'M3 4h18v13H9l-6 4zM7 10h.1m4.9 0h.1m4.9 0h.1',
	wifischedule: 'M2 7q10-9 20 0M6 11q6-6 12 0M17 17a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 14v3h2',
	wol: 'M12 2v9M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 1 0 8 0',
	xinetd: 'M3 5h18v5H3zM7 7h.2M5 15h14m-7-5v10M5 15v5m14-5v5',

	// VPN, контейнеры, телеметрия и дочерние страницы закреплённых служб.
	cloudflared: 'M6 17a5 5 0 0 1 0-10 7 7 0 0 1 13 3 4 4 0 0 1-1 8M9 15h6v6H9zM10 15v-2a2 2 0 0 1 4 0v2',
	openvpn: 'M7 20a9 9 0 1 1 10 0M9 21l2-7a3 3 0 1 1 2 0l2 7z',
	ocserv: 'M18 5a9 9 0 1 0 0 14M13 8l-4 4 4 4M9 12h13',
	strongswan: 'M4 5l8-3 8 3v6q0 7-8 11-8-4-8-11ZM8 10h8v6H8zM10 10V8a2 2 0 0 1 4 0v2',
	libreswan: 'M12 2l8 3v7q0 6-8 10-8-4-8-10V5zM10 7v9h5',
	softether: 'M3 8q5-6 10 0t9 0M3 13q5-6 10 0t9 0M3 18q5-6 10 0t9 0',
	wireguard: 'M3 6l9-4 9 4v6q0 6-9 10-9-4-9-10ZM7 9l2 6 3-4 3 4 2-6',
	docker: 'M2 12h16l4-3q-1 11-12 11-6 0-8-8M5 12V8h12v4M9 12V4h4v8',
	containers: 'M2 5h20v14H2zM7 9v6m5-6v6m5-6v6',
	images: 'M2 4h20v16H2zM2 17l6-6 6 6 3-3 5 5M16 8h.3',
	networks: 'M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M15 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 5h8M6 8l5 7m7-7-5 7',
	volumes: 'M4 6a8 3 0 1 1 16 0 8 3 0 1 1-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
	events: 'M2 3h20v18H2zM6 8h6M5 14h3l2-3 3 6 2-3h4',
	collectd: 'M3 4h18v16H3zM7 16v-3m5 3V8m5 8v-6',
	statistics: 'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8Z',
	telephony: 'M4 3h5l2 5-3 3 5 5 3-3 5 2v5q-5 4-14-4T4 3Z',
	contact: 'M5 3h15v18H5zM3 7h3m-3 5h3m-3 5h3M15 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 17q4-7 8 0',
	example: 'M8 7l-6 5 6 5M16 7l6 5-6 5M14 3l-4 18',
	hna: 'M3 12l9-9 9 9M6 9v11h12V9M10 20v-6h4v6',
	mid: 'M3 4h18v16H3zM7 9h10M7 13h3M7 16h6',
	smartgw: 'M3 21V5h18v16M7 21V9h10v12M12 21v-8m-3 3 3-3 3 3',
	neighbours: 'M10 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M2 19q5-11 10 0M14 5a3 3 0 0 1 0 6m1 3q5 0 6 5',
	allowlist: 'M3 5h18M3 12h9M3 19h6m4-3 3 3 5-7',
	blocklist: 'M3 5h18M3 12h7m-7 7h7m4-7 7 7m-7-7-7 7',
	feeds: 'M4 4h16v16H4zM8 8q8 0 8 8M8 12q4 0 4 4m-4 0h.1',
	report: 'M5 3h14v18H5zM9 16v-3m3 3V7m3 9v-6',
	alarm: 'M4 17h16l-2-4V9a6 6 0 1 0-12 0v4zM10 21h4',
	targets: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12l9-9',
	plugins: 'M3 5h6a3 3 0 1 1 6 0h5v5a3 3 0 1 1 0 6v5H3v-6a3 3 0 1 0 0-6Z',
	link: 'M10 7l3-3a5 5 0 0 1 7 7l-3 3M7 10l-3 3a5 5 0 0 0 7 7l3-3M8 16l8-8',
	backup: 'M3 3h14l4 4v14H3zM7 3v6h9V3M7 21v-8h10v8',
	stations: 'M2 5h13v11H2zM8 16v4m-4 0h8M17 10h5v11h-5z',
	zones: 'M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2ZM9 3v15m6-12v15',
	startstop: 'M4 5l9 7-9 7zM16 6v12m4-12v12',
	// Распространённые пакеты из дополнительных репозиториев.
	podkop: 'M5 3l16 16M5 8l5-5M9 13l6-6M11 16l5-5 5 5 1 6-6-1zM2 21h10',
	modem: 'M4 5h16v14H4zM8 15v-2m4 2v-5m4 5V7',
	sim: 'M5 3h9l5 5v13H5zM9 11h6v6H9z',
	speedtest: 'M3 18a9 9 0 1 1 18 0H3zM12 14l4-6M7 11h1',
	zerotier: 'M12 3 2 20h20zM7 12h10l-5 8z',
	usb: 'M12 20V3m-3 3 3-3 3 3M12 16l-6-5V8m6 5 6-5V6M10 20h4',
	passwall: 'M3 4h18v16H3zM3 9h18M3 15h8m7 0h3M9 4v5m6 0v3M7 12h10l-3-3m3 3-3 3',
	openclash: 'M3 5h4l10 14h4m-4-4 4 4-4 3M3 19h4l4-5m3-5 3-4h4m-4-3 4 3-4 4',
	proxy: 'M7 4h10l5 8-5 8H7l-5-8zM7 12h10l-4-4m4 4-4 4',
	palette: 'M12 2a10 10 0 1 0 0 20q4 0 3-4-1-3 3-3 4 0 4-4a10 9 0 0 0-10-9M7 10h.3m4-4h.3m5 3h.3M7 15h.3',
	fan: 'M12 10C3 8 7 1 12 3q3 1 2 7 7-5 8 1 0 5-8 3 3 8-3 8-5-1-1-8-8 4-8-2 1-5 8 0Z',
};

// В LuCI один пакет может иметь разные имена в разных ветках.
// Ключ — идентификатор маршрута, он не зависит от языка интерфейса.
const aliases = new Map();
for (const [key, names] of Object.entries({
	'package-manager':'opkg apk software packages', settings:'config configuration configure general globals advanced args user-config extended custom',
	system:'base uci', logs:'log syslog dmesg logread logview processing-log firewall-log clamav-log history',
	routes:'route routesj forwards snats relay', firewall:'iptables nftables crowdsec-firewall-bouncer bcp38',
	interfaces:'interface track-interface', wireless:'wifi radio', 'channel-analysis':'spectrum hearing-map',
	network:'topology nodes mesh olsr-viz batman-adv', vpn:'strategy vpn-policy-routing', admin:'account member enroll',
	'advanced-reboot':'autoreboot reboot-schedule', flash:'upload upgrade sysupgrade', update:'download freshclam',
	diagnostics:'test troubleshooting', status:'monitor main detail startstop-status', overview:'network-overview display',
	realtime:'graphs load rate rate-status container-stats', statistics:'stats bandwidth', neighbours:'peers users',
	dhcp:'ipaddress ipsets server servers dhcpv6', smartdns:'mosdns dnsmasq dnscrypt-proxy', dns:'domains',
	doh:'password https-dns doh-proxy', awg:'ssh-keys sshkeys repokeys amneziawg', terminal:'commands ttyd shell script dropbear webshell',
	link:'url connections', openlist:'alist', filebrowser:'files localdata localzone', docker:'dockerman',
	lxc:'lxccm container', report:'setreport dnsreport dumpcache proposals', hosts:'rules rule policy', alarm:'notification notify alarm-down alarm-delay alarm-loss',
	keepalived:'vrrp-instance vrrp-sync-group', nut:'nut-cgi-admin nut-cgi-main nut-monitor-admin nut-monitor-main nut-server-admin nut-server-main',
	olsr:'olsrd olsrd6', tor:'tor-hs', travelmate:'travelmate-wifi', snmpd:'snmp', uhttpd:'cgi nginx webadmin',
	sshtunnel:'ssh-tunnels tunnels tunnel', frps:'ssh-servers', contact:'ssh-hosts', splash:'splashtext',
	strongswan:'strongswan-swanctl ipsec', example:'html rpc-array rpc-jsonmap-table rpc-jsonmap-typed', mid:'form',
	clamav:'clamav-milter', pbr:'policy-routing', stations:'clients devices connected-devices', logout:'disconnect logout-client',
	samba4:'samba wsdd2 nfs', nlbw:'nlbwmon wrtbwmon bandwidthd', vnstat2:'vnstat traffic-monitor',
	chrony:'ntp ntpd sysntpd', crontab:'cron scheduled-tasks', mounts:'diskman disks storage mount',
	xinetd:'inetd', tailscale:'tailscale-community', adguardhome:'adguard-home', 'hd-idle':'hdidle',
	'lorawan-basicstation':'lorawan', 'mjpg-streamer':'mjpg-stream', radicale3:'radicale', wireguard:'wg wireguard-status',
	passwall:'passwall2', openclash:'clash mihomo', proxy:'proxies shadowsocks shadowsocks-libev sing-box singbox xray v2ray homeproxy dae naiveproxy trojan',
	v2raya:'v2ray-a', tgproxy:'tg-ws-proxy', podkop:'podkoplite podkapot', zapret2:'zapret zapret-ui',
	zerotier:'zerotier-one', modem:'3ginfo-lite 3ginfo 5gmodem qmodem modemmanager quectel lte 4g 5g qmi mbim',
	email:'sms sms-tool sms-tool-js', speedtest:'speedtest-web speedtest-go netspeedtest iperf3',
	palette:'argon-config theme themes appearance', fan:'fancontrol cpu-status', usb:'usbip usb-printer'
})) {
	for (const name of names.split(' ')) aliases.set(name, key);
}

const byRoute = new Map([
	['system/system','settings'], ['network/network','interfaces'], ['services/zapret-manager/system','processes'],
	['services/zapret-manager/monitor','dementre-resources'], ['services/zapret-manager/strategy','vpn'],
	['services/nut/monitor','status'], ['services/nut/server','dhcp']
]);

function lookup(name) {
	const id = name.toLowerCase().replace(/^luci[-_]app[-_]/,'').replace(/_/g,'-');
	return Object.prototype.hasOwnProperty.call(paths,id) ? id : aliases.get(id);
}

function resolve(name, path) {
	const exact = byRoute.get(path.slice(1).join('/')) || lookup(name);
	if (exact) return exact;
	// Например, vendor-wifi-tools и luci-app-my-dns.
	for (const token of name.split(/[-_.]/)) {
		const key = lookup(token);
		if (key) return key;
	}
	return null;
}

// На неизвестных расширениях показываем первую букву имени пакета.
// Контуры не добавляют текст в название ссылки или подсказку индикатора.
const initials = [
	'M8 17l4-10 4 10M10 14h4','M9 17V7h4a2.5 2.5 0 0 1 0 5H9h4a2.5 2.5 0 0 1 0 5z',
	'M16 8a5 5 0 1 0 0 8','M9 7v10h2a5 5 0 0 0 0-10z','M15 7H9v10h6M9 12h5','M9 17V7h6M9 12h5',
	'M16 8a5 5 0 1 0 0 8v-4h-3','M9 7v10M15 7v10M9 12h6','M9 7h6M12 7v10m-3 0h6',
	'M15 7v7a3 3 0 0 1-6 0','M9 7v10M16 7l-7 6m2-2 5 6','M9 7v10h6','M8 17V7l4 5 4-5v10',
	'M8 17V7l8 10V7','M16 12a4 5 0 1 1-8 0 4 5 0 1 1 8 0','M9 17V7h4a3 3 0 1 1 0 6H9',
	'M16 12a4 5 0 1 1-8 0 4 5 0 1 1 8 0M13 14l4 4','M9 17V7h4a3 3 0 1 1 0 6H9m4 0 3 4',
	'M15 8q-5-3-6 1-1 2 3 3 4 1 3 3-1 4-6 1','M8 7h8m-4 0v10','M8 7v6a4 4 0 1 0 8 0V7',
	'M8 7l4 10 4-10','M7 7l2 10 3-6 3 6 2-10','M8 7l8 10M16 7 8 17','M8 7l4 5 4-5m-4 5v5','M8 7h8L8 17h8'
];
function create(name, path = []) {
	const key = resolve(name, path);
	const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	icon.setAttribute('viewBox','0 0 24 24');
	icon.setAttribute('aria-hidden','true');
	icon.setAttribute('data-dm-icon',key || 'extension');
	const group = path[1] === 'services' ? path[2] || 'services' : path[1] || name;
	const tone = tones.get(group) ?? Array.from(group).reduce((n,c) => n+c.codePointAt(0),0)%6;
	icon.setAttribute('data-dm-tone',String(tone));
	if (key === 'dementre') icon.setAttribute('class','dm-logo');
	const shape = document.createElementNS(icon.namespaceURI,'path');
	const initial = name.replace(/^luci[-_]app[-_]/i,'').toUpperCase().match(/[A-Z]/)?.[0];
	shape.setAttribute('d',key ? paths[key] : initial ?
		'M7 2h10q5 0 5 5v10q0 5-5 5H7q-5 0-5-5V7q0-5 5-5Z' + initials[initial.charCodeAt(0)-65] : paths.plugins);
	icon.append(shape);
	return icon;
}

return baseclass.extend({ create, styles });
