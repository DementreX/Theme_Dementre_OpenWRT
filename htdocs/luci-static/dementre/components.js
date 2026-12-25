'use strict';

// Обычные компоненты LuCI оформляются через CSS. Здесь обрабатываем границы
// документов и открытые теневые деревья, через которые селекторы не проходят.
(() => {
	const root = document.documentElement;
	const sheet = document.getElementById('dm-components');
	if (!sheet) return;

	function syncMode() {
		if (root.classList.contains('zm-theme-dark') || document.querySelector('.zm-wrap,.zm-dlg'))
			root.classList.toggle('zm-theme-dark', root.dataset.darkmode === 'true');
	}
	new MutationObserver(syncMode).observe(root, { attributes:true, attributeFilter:['class','data-darkmode'] });

	function linkTo(parent) {
		const link = parent.ownerDocument.createElement('link');
		link.rel = 'stylesheet';
		link.href = sheet.href;
		link.id = sheet.id;
		parent.appendChild(link);
	}

	const tokens = [
		'--accent', '--ink', '--muted', '--line', '--panel', '--dm-text', '--dm-row', '--dm-page',
		'--dm-font', '--dm-radius', '--dm-style-edge', '--dm-inset', '--dm-button-text',
		'--dm-button-face', '--dm-button-ink', '--dm-title', '--dm-title-ink', '--dm-switch-off',
		'--dm-choice', '--dm-choice-ink', '--dm-control-toggleon', '--dm-control-toggleoff'
	];
	function syncFrame(frame) {
		// contentDocument закрыт для другого источника и изолированных sandbox.
		const doc = frame.contentDocument;
		if (!doc?.head || !doc.body || doc.contentType !== 'text/html' || doc.URL === 'about:blank') return;
		const html = doc.documentElement;
		if (doc.getElementById(sheet.id) && !html.hasAttribute('data-dm-embed')) return;
		if (!doc.getElementById(sheet.id)) linkTo(doc.head);
		html.dataset.dmEmbed = doc.body.dataset.dmEmbed = '';
		html.dataset.darkmode = root.dataset.darkmode;
		html.dataset.dmSkin = root.dataset.dmSkin;
		html.dataset.dmPalette = root.dataset.dmPalette || 'standard';
		const css = getComputedStyle(root);
		html.style.colorScheme = css.colorScheme;
		for (const token of tokens)
			html.style.setProperty(token, css.getPropertyValue(token));
	}

	function visit(element) {
		if (element.localName === 'iframe') syncFrame(element);
		if (element.classList.contains('zm-wrap') || element.classList.contains('zm-dlg')) syncMode();
		const shadow = element.shadowRoot;
		if (shadow && element.id !== 'dm-scene' && !shadow.getElementById(sheet.id))
			linkTo(shadow);
	}

	function scan(element) {
		if (element.nodeType !== 1 || element.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
		visit(element);
		for (const child of element.getElementsByTagName('*')) visit(child);
	}
	document.addEventListener('load', event => {
		if (event.target.localName === 'iframe') syncFrame(event.target);
	}, true);
	document.addEventListener('dm-palette', () => {
		for (const frame of document.querySelectorAll('iframe')) syncFrame(frame);
	});
	new MutationObserver(records => {
		for (const record of records)
			for (const node of record.addedNodes) scan(node);
	}).observe(document.body, { childList:true, subtree:true });
	scan(document.body);
	syncMode();
})();
