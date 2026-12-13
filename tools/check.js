// Проверяем расчёты модуля LuCI, заменяя вызовы RPC заглушками.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../htdocs/luci-static/resources/dementre.js'), 'utf8');
const { rates, duration } = new Function('rpc', 'baseclass', src.replace('return baseclass.extend({ mount });', 'return { rates, duration };'))(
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
