'use strict';
// Проверяем логику уведомления без сети, реальной установки и браузерных таймеров.
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(
	require('node:path').join(__dirname, '../htdocs/luci-static/resources/dementre-release.js'), 'utf8');

function scenario(status, writable = true, update = 'updated') {
	const calls = [], timers = [], buttons = {}, items = [], data = {};
	const state = { calls, timers, buttons, items, visible: false, reloads: 0 };
	function element(tag, attributes = {}, children = []) {
		const node = {
			dataset: {},
			append() {}, replaceChildren() {}, replaceWith() {},
			remove() { state.visible = false; },
			addEventListener(event, callback) { this[event] = callback; }
		};
		if (tag === 'button') buttons[children[0]] = node;
		if (tag === 'li') items.push(node);
		return node;
	}
	const globals = {
		baseclass: { extend: obj => obj },
		fs: { async exec_direct(path, [action]) {
			calls.push(action);
			if (status === 'offline') throw Error();
			return { status: action === 'check' ? status : update, installed: '1', latest: '2',
				changes: [null, '', '<b>Описание</b>'] };
		} },
		rpc: { declare: () => async () => writable },
		session: { getLocalData: key => data[key], setLocalData: (key, value) => data[key] = value },
		L: { resolveDefault: (p, fallback) => p.catch(() => fallback), url: path => path },
		E: element,
		document: { getElementById: () => ({ prepend() { state.visible = true; } }) },
		window: {
			location: { reload() { state.reloads++; } },
			setTimeout(callback, ms) { timers.push({ callback, ms }); }
		}
	};
	state.release = new Function(...Object.keys(globals), source)(...Object.values(globals));
	return state;
}

async function test() {
	for (const status of ['offline', 'network', 'current', 'metadata']) {
		const s = scenario(status);
		await s.release.login();
		assert.equal(s.visible, false);
		assert.deepEqual(s.calls, ['check']);
	}
	const read = scenario('available', false);
	await read.release.login();
	assert.equal(read.visible, true);
	assert.equal(read.buttons['Обновить'], undefined);
	assert.deepEqual(read.items.map(item => item.textContent), ['<b>Описание</b>']);
	read.buttons['Позже'].click();
	await read.release.login();
	assert.equal(read.visible, false);
	assert.deepEqual(read.calls, ['check']);

	for (const status of ['busy', 'checksum', 'install_error', 'unconfirmed', 'cleanup_error', 'updated']) {
		const s = scenario('available', true, status);
		await s.release.login();
		assert.deepEqual(s.calls, ['check']);
		const pending = s.buttons['Обновить'].click();
		assert.ok(s.buttons['Обновить'].disabled && s.buttons['Позже'].disabled);
		await pending;
		assert.deepEqual(s.calls, ['check', 'update']);
		assert.equal(s.reloads, 0);
		assert.equal(s.timers.length, status === 'updated' ? 1 : 0);
		if (status === 'updated') {
			assert.equal(s.timers[0].ms, 3000);
			s.timers[0].callback();
			assert.equal(s.reloads, 1);
		}
	}
	console.log('Уведомление при входе и обновление страницы проверены');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
