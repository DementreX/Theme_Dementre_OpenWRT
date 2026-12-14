'use strict';
'require view';
'require form';

return view.extend({
	async render() {
		const map = new form.Map('dementre', 'Настройки Dementre',
			'Настройки действуют на всех устройствах, с которых вы открываете LuCI этого роутера.');
		const section = map.section(form.NamedSection, 'main', 'theme', 'Оформление');
		for (const [key, title, description, enabled = true] of [
			['icons', 'Значки подменю', 'Показывать значки слева от названий страниц.'],
			['indicators', 'Индикаторы Zapret Manager', 'Показывать состояние компонентов в боковом меню.'],
			['dashboard', 'Панель мониторинга', 'Показывать графики и показатели сети на странице «Статус → Обзор».'],
			['snow', 'Снегопад', 'Показывать падающие снежинки на фоне страниц LuCI.', false],
			['snowdrifts', 'Сугробы', 'Накапливать снег внизу экрана. Проведите по нему мышью или пальцем, чтобы расчистить.', false]
		]) {
			const flag = section.option(form.Flag, key, title, description);
			flag.default = enabled ? flag.enabled : flag.disabled;
			flag.rmempty = false;
		}
		const element = await map.render();
		// В LuCI 24.10 у флажка и его контейнера разные идентификаторы.
		for (const row of element.querySelectorAll('.cbi-value')) {
			const input = row.querySelector('input[type="checkbox"]');
			row.querySelector('.cbi-value-title').htmlFor = input.id;
		}
		return element;
	}
});
