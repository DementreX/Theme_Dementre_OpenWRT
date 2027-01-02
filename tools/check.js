// Проверяем расчёты модуля LuCI, заменяя вызовы RPC заглушками.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../htdocs/luci-static/resources/dementre.js'), 'utf8');
const { rates, duration, preferredInterface, interfaceAddress, memoryUsage, clients, layout, sensor, recordTemperature, pingStats, validHost } = new Function('rpc', 'baseclass', src.replace('return baseclass.extend({ mount, memoryUsage, preferredInterface, telemetry, sensor, duration });', 'return { rates, duration, preferredInterface, interfaceAddress, memoryUsage, clients, layout, sensor, recordTemperature, pingStats, validHost };'))(
	{ declare() {} }, { extend: () => ({}) }
);
const start = [100, 0, 0, 0, 0];
const next = [102, 250000, 88, 125000, 37];
assert.deepEqual(rates([start, next]), [[102, 1, 0.5]]);
assert.deepEqual(rates([start, next, next]), []);
assert.deepEqual(rates([start, next, [103, 1, 0, 1, 0]]), []);
assert.deepEqual(rates([start, [110, 5, 0, 4, 0]]), []);
assert.deepEqual(rates([]), []);
assert.equal(duration(90062), '1 д 1 ч 1 мин');
assert.equal(duration(undefined), '—');

// Различаем сетевое устройство, логический интерфейс и маршрут по умолчанию.
const wan = { interface: 'wan', device: 'eth0.2', up: true };
const lan = { interface: 'lan', device: 'br-lan', up: true };
const lte = { interface: 'modem', l3_device: 'wwan0', up: true,
	route: [{ target: '0.0.0.0', mask: 0, metric: 50 }] };
const ppp = { interface: 'internet', l3_device: 'pppoe-internet', up: true,
	route: [{ target: '0.0.0.0', mask: 0, metric: 10 }] };
const v6 = { interface: 'uplink6', l3_device: 'eth1', up: true,
	route: [{ target: '::', mask: 0 }], 'ipv6-address': [{ address: '2001:db8::1' }] };
assert.equal(preferredInterface([lan, wan, lte, ppp]), ppp);
assert.equal(preferredInterface([lan, { ...ppp, up: false }, lte]), lte);
assert.equal(preferredInterface([lan, wan, v6]), v6);
assert.equal(preferredInterface([lan, wan]), wan);
assert.equal(preferredInterface([lan, { ...wan, up: false }]), lan);
assert.equal(preferredInterface([{ ...wan, device: null }, lan]), lan);
assert.equal(preferredInterface([{ ...ppp, route: [{ target: '0.0.0.0', mask: 0, table: 99 }] }, lte]), lte);
assert.equal(preferredInterface([]), undefined);
assert.deepEqual(interfaceAddress(v6), ['IPv6', '2001:db8::1']);
assert.deepEqual(interfaceAddress({ ...v6, 'ipv4-address': [{ address: '192.0.2.1' }] }), ['IPv4', '192.0.2.1']);
assert.deepEqual(interfaceAddress({ 'ipv6-prefix-assignment': [
	{ 'local-address': { address: '2001:db8:1::1' } }
] }), ['IPv6', '2001:db8:1::1']);
assert.deepEqual(interfaceAddress(lan), ['IP', null]);
// На скриншоте Netis NX31 занято 194,59 из 234,63 МиБ.
assert.equal(memoryUsage({ total: 23463, free: 4004, available: 3402 }), 82);
assert.equal(memoryUsage({ total: 128, available: 32, free: 8, buffered: 8 }), 93);
assert.equal(memoryUsage({ total: 128, free: 16, buffered: 16 }), 87);
assert.equal(memoryUsage({ total: 128, free: 128 }), 0);
assert.equal(memoryUsage({ total: 128, free: 0 }), null);
assert.equal(memoryUsage({ total: 128, available: 32 }), null);
assert.equal(memoryUsage({ total: 0 }), null);
assert.equal(memoryUsage({ total: 128 }), null);
console.log('Проверки панели мониторинга и выбора интерфейса пройдены');

const mac = '00:11:22:33:44:AA';
const rows = clients({ [mac]: { ip6addrs: ['fd00::1'] } },
	{ dhcp_leases: [{ macaddr: mac.toLowerCase(), hostname: 'Ноутбук', ipaddr: '192.168.1.5' }] },
	[{ ap: 'Дом', list: [{ mac, signal: -50 }] }]);
assert.equal(rows.length, 1);
assert.deepEqual([...rows[0].addresses], ['192.168.1.5', 'fd00::1']);
assert.equal(rows[0].ap, 'Дом');
assert.equal(clients({ [mac]: {} }, null, [])[0].ap, undefined);
assert.deepEqual(layout({ order: ['map', 'map', 'unknown'] }).order.slice(0, 2), ['map', 'rx']);
assert.deepEqual(layout().hidden, ['storage', 'wifi']);
assert.equal(layout({ order: ['wifi'], hidden: [] }).order[0], 'wifi');

assert.equal(sensor('58000 wifi\n60400 cpu-thermal').value, 60.4);
assert.equal(sensor('200000 cpu'), null);
assert.equal(sensor(''), null);

const counters = new Function('baseclass', fs.readFileSync(path.join(__dirname,
	'../htdocs/luci-static/resources/dementre-counters.js'), 'utf8'))({ extend: module => module });
for (const [source, label] of [
	['mdio_bus:01','Чип Ethernet'], ['mdio-bus:1f','Чип Ethernet'],
	['cpu-thermal','Процессор'], ['coretemp Package id 0','Процессор'],
	['coretemp Core 0','Ядро процессора 1'], ['k10temp Tdie','Процессор · кристалл'],
	['soc_thermal','Системный чип'], ['board-sensor','Системная плата'],
	['gpu_thermal','Графический процессор'], ['ddr-thermal','Оперативная память'],
	['nvme','Накопитель SSD'], ['pmic_temp','Питание'],
	['Wi-Fi phy0','Wi-Fi'], ['Wi-Fi 2.4/5/6 GHz','Wi-Fi 2,4/5/6 ГГц'],
	['mt76','Wi-Fi'], ['temp3_input','Дополнительный датчик'], ['Корпус','Корпус']
]) {
	assert.equal(counters.describeSensor(source).label, label, source);
}
assert.equal(counters.snapshot('count 0\nmax 16384').count,0);
assert.equal(counters.snapshot('count 325\nmax 16384').max,16384);
assert.equal(counters.snapshot('count -1\ncount 2a\ncount').count,undefined);
assert.equal(counters.snapshot('max 0').max,undefined);
const ports = counters.snapshot('60500 mdio_bus:01\n61000 mdio_bus:02\n52000 Wi-Fi phy1');
assert.equal(ports.sensor, null);
assert.deepEqual([...ports.temps.keys()], [...counters.snapshot('52000 Wi-Fi phy1\n61000 mdio_bus:02\n60500 mdio_bus:01').temps.keys()].reverse());
assert.equal(counters.snapshot('60500 mdio_bus:01\n60000 soc-thermal\n63400 cpu-thermal').sensor.value,63.4);
assert.equal(counters.snapshot('60500 mdio_bus:01\n60000 soc-thermal').sensor.name,'Системный чип');

const sample = { [mac]: { ip6addrs: ['fd00::1/128', 'fd00::1', 'fd00::/62'] } };
assert.equal(clients(sample, null, [], 'own ' + mac).length, 0);
const host = clients(sample, null, [], 'port br-lan 2 lan2\nfdb ' + mac + ' br-lan 2 3')[0];
assert.deepEqual([...host.addresses], ['fd00::1']);
assert.ok(host.active && host.port === 'lan2');
assert.equal(clients(sample, null, [], 'neighbor fd00::1 br-lan - FAILED')[0].tone, 'failed');
assert.equal(clients(sample, null, [], 'neighbor fd00::1 br-lan ' + mac + ' REACHABLE')[0].active, true);

const readings = [];
const cpu = { name: 'cpu', value: 58 };
for (let i = 0; i <= 30; i++) recordTemperature(readings, cpu, i * 15000);
assert.equal(readings.length, 21);
assert.equal(readings[0].time, 150000);
recordTemperature(readings, cpu, 490000);
assert.equal(readings.length, 1);
recordTemperature(readings, { name: 'wifi', value: 44 }, 505000);
assert.equal(readings.length, 1);
recordTemperature(readings, null, 520000);
assert.equal(readings.length, 0);

assert.deepEqual(pingStats('5 packets transmitted, 4 packets received, 20% packet loss\nround-trip min/avg/max = 5.0/8.2/10.0 ms'), ['8,2 мс','20 %']);
assert.deepEqual(pingStats('100% packet loss'), ['—','100 %']);
assert.equal(pingStats(''), null);

for (const host of ['1.1.1.1', '2001:db8::1', 'router.lan']) assert.ok(validHost(host));
for (const host of ['-c', '1.1.1.256', ':::', 'a b', 'a;b', 'https://test', 'foo:80', '']) assert.ok(!validHost(host));
