'use strict';

// Применяем режим до отрисовки страницы, в том числе на экране входа.
(() => {
	const root = document.documentElement;
	let timer, preview;

	// Палитра вычисляется локально; цвета статусов и графиков сохраняют смысл.
	const seeds = {"aurora":"#43b9a2","peaks":"#7a9bc9","eclipse":"#e49b66","forest":"#6ba77d","waves":"#649cdb","sunset":"#e97c59","ocean":"#29a9c7","desert":"#c18a57","sakura":"#ce739f","nebula":"#946de2","cyber":"#d750e2","glacier":"#82bde0","graphite":"#8c99aa","emerald":"#39ad83","abstract":"#8470db"};
	const hex = value => /^#[0-9a-f]{6}$/i.test(value || '');
	const defaults = { accent: '#40bfa5', surface: '#526b8b', sidebar: '#526b8b' };
	// Чёрный и белый сравниваем по относительной яркости WCAG.
	function rgb(value) {
		return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
	}
	function foreground(value) {
		const [r, g, b] = rgb(value).map(n => n / 255).map(v =>
			v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
		const y = .2126 * r + .7152 * g + .0722 * b;
		return (y + .05) ** 2 >= .0525 ? '#000000' : '#ffffff';
	}
	function custom() {
		if (preview !== undefined) return preview;
		const { dmCustomColor: color, dmCustomRevision: revision } = root.dataset;
		if (hex(color) && /^[0-9a-f]{64}$/.test(revision || ''))
			return { color, image: '/luci-static/dementre/custom-wallpaper.jpg?v=' + revision };
		return null;
	}
	function hsl(value) {
		const [r,g,b] = [1,3,5].map(i => parseInt(value.slice(i,i+2),16)/255);
		const max = Math.max(r,g,b), min = Math.min(r,g,b), d = max-min, l = (max+min)/2;
		let h = 0;
		if (d) h = max === r ? (g-b)/d : max === g ? (b-r)/d+2 : (r-g)/d+4;
		return [(h*60+360)%360, d ? d/(1-Math.abs(2*l-1))*100 : 0];
	}

	// Each control group can override the general palette even on the default wallpaper.
	function controlPalette() {
		const d=root.dataset, dark=d.darkmode==='true';
		const groups={"buttons":{"button":"#40bfa5","secondary":"#526b8b"},"toggles":{"toggleon":"#40bfa5","toggleoff":"#526b8b"},"selectors":{"selector":"#40bfa5"}};
		function luminance(h,s,l) {
			const a=s/100*Math.min(l/100,1-l/100), f=n=>{
				const k=(n+h/30)%12, v=l/100-a*Math.max(-1,Math.min(k-3,9-k,1));
				return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
			};
			return .2126*f(0)+.7152*f(8)+.0722*f(4);
		}
		function color(key,seed,fromWallpaper=false) {
			const raw=fromWallpaper?seed:d['dmControl'+key];
			const p = '--dm-control-' + key;
			if (!fromWallpaper) {
				const exact = hex(raw) ? raw : seed;
				root.style.setProperty(p, exact);
				root.style.setProperty(p + '-text', foreground(exact));
				root.style.setProperty(p + '-hover', exact);
				return;
			}
			const [h,s0]=hsl(raw),s=Math.min(82,s0);
			const css=l=>'hsl('+h.toFixed(1)+' '+s.toFixed(1)+'% '+l+'%)';
			// Conservative lightness bounds for readable labels in both modes.
			let l=dark?76:31;
			if(key==='toggleoff'||key==='secondary') l=dark?43:48;
			const lum=()=>luminance(h,s,l);
			const ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
			const background=dark?.055:.78;
			while(l>0&&l<100&&ratio(lum(),background)<3) l+=dark?1:-1;
			const text=ratio(lum(),0)>=ratio(lum(),1)?'#000000':'#ffffff';
			const hover=Math.max(0,Math.min(100,l+(text==='#000000'?8:-8)));
			root.style.setProperty(p,css(l));
			root.style.setProperty(p+'-text',text);
			root.style.setProperty(p+'-hover',css(hover));
		}
		// Button modes are independent of the global palette. No wallpaper seed means classic.
		const wallpaperSeed=d.dmWallpaper==='custom'?custom()?.color:seeds[d.dmWallpaper];
		const buttonMode=['manual','auto'].includes(d.dmControlbuttons)?d.dmControlbuttons:'standard';
		const globalStandard=!['auto','manual'].includes(d.dmPalette);
		const fromWallpaper=buttonMode==='auto'&&!globalStandard&&hex(wallpaperSeed);
		const standard=buttonMode==='standard'||(buttonMode==='auto'&&!fromWallpaper);
		root.setAttribute('data-dm-buttons-standard',standard?'1':'0');
		for(const [group,fields] of Object.entries(groups)) {
			const manual=d['dmControl'+group]==='manual';
			const automatic=group==='buttons'&&fromWallpaper;
			root.setAttribute('data-dm-control-'+group+'-active',manual||automatic?'1':'0');
			for(const [key,seed] of Object.entries(fields)) {
				if(automatic) color(key,wallpaperSeed,true);
				else if(manual) color(key,seed);
				else for(const suffix of ['','-text','-hover']) root.style.removeProperty('--dm-control-'+key+suffix);
			}
		}
	}
	// Эти же цвета используются в миниатюрах настроек.
	const styles=window.dmStyles={
		classic: {"name":"Dementre","group":"Стандартный","radius":14,"page":"#0c1320","panel":"#131e2f","sidebar":"#101927","accent":"#40e3bb","ink":"#edf3fd","muted":"#9cacc1","tx":"#9584eb","row":"#162235"},
		win98: {"name":"Windows 98","group":"Ретро","radius":0,"page":"#008080","panel":"#c0c0c0","sidebar":"#c0c0c0","accent":"#000080","ink":"#101010","muted":"#303030","tx":"#800040","row":"#e2e2e2"},
		mac9: {"name":"Mac OS 9","group":"Ретро","radius":3,"page":"#71849b","panel":"#dddddd","sidebar":"#e8e8e8","accent":"#343478","ink":"#161620","muted":"#444451","tx":"#8e2356","row":"#c8c8ce"},
		xp: {"name":"Windows XP Luna","group":"Ретро","radius":9,"page":"#759cd9","panel":"#ece9d8","sidebar":"#e3ebfc","accent":"#0649ae","ink":"#102750","muted":"#334e74","tx":"#307612","row":"#ffffff"},
		matrix: {"name":"Матрица","group":"Ретро","radius":2,"page":"#020805","panel":"#07170f","sidebar":"#041009","accent":"#51ff89","ink":"#d3ffe1","muted":"#85cda1","tx":"#a4f9d6","row":"#0b2918"},
		amber: {"name":"Янтарный терминал","group":"Ретро","radius":4,"page":"#100a04","panel":"#211506","sidebar":"#171006","accent":"#ffb848","ink":"#ffecc0","muted":"#d2af7d","tx":"#ff794f","row":"#35240e"},
		fluent: {"name":"Windows 11 Fluent","group":"Современные","radius":8,"page":"#e4edfa","panel":"#f9fbff","sidebar":"#eff4fc","accent":"#005fb8","ink":"#16273c","muted":"#445977","tx":"#7c47b3","row":"#e6eef7"},
		sonoma: {"name":"macOS Sonoma","group":"Современные","radius":15,"page":"#e9e2f6","panel":"#fbfaff","sidebar":"#eee8f8","accent":"#075bc8","ink":"#242239","muted":"#544e70","tx":"#a72d88","row":"#e9e6f4"},
		material: {"name":"Material You","group":"Современные","radius":26,"page":"#f6f1fc","panel":"#fffbff","sidebar":"#eaddff","accent":"#63429d","ink":"#271d35","muted":"#594869","tx":"#875625","row":"#eee5f8"},
		paper: {"name":"Электронная бумага","group":"Современные","radius":0,"page":"#efefeb","panel":"#fffffe","sidebar":"#f6f6f2","accent":"#181818","ink":"#141414","muted":"#494949","tx":"#616161","row":"#eaeae6"},
		solarized: {"name":"Solarized","group":"Цветовые схемы","radius":6,"page":"#002b36","panel":"#073642","sidebar":"#032f3a","accent":"#75c4ff","ink":"#fdf6e3","muted":"#a2b6b8","tx":"#eeb950","row":"#104651"},
		synthwave: {"name":"Synthwave","group":"Цветовые схемы","radius":12,"page":"#110a29","panel":"#241339","sidebar":"#190f32","accent":"#ff79da","ink":"#f9edff","muted":"#c8afeb","tx":"#58ecff","row":"#351c50"},
		nord: {"name":"Nord","group":"Цветовые схемы","radius":9,"page":"#2e3440","panel":"#3b4252","sidebar":"#333a48","accent":"#8fdfeb","ink":"#eceff4","muted":"#c4cddd","tx":"#ebcb8b","row":"#434c5e"},
		dracula: {"name":"Dracula","group":"Цветовые схемы","radius":10,"page":"#20212b","panel":"#282a36","sidebar":"#22232e","accent":"#bd93f9","ink":"#f8f8f2","muted":"#c4c7e2","tx":"#ff79c6","row":"#383a4c"},
		catppuccin: {"name":"Catppuccin","group":"Цветовые схемы","radius":18,"page":"#181825","panel":"#1e1e2e","sidebar":"#11111b","accent":"#cba6f7","ink":"#cdd6f4","muted":"#bac2de","tx":"#a6e3a1","row":"#313244"},
		gruvbox: {"name":"Gruvbox","group":"Цветовые схемы","radius":5,"page":"#1d2021","panel":"#282828","sidebar":"#232323","accent":"#fabd2f","ink":"#ebdbb2","muted":"#ccb990","tx":"#8ec07c","row":"#3c3836"},
		andromeda: {"name":"Андромеда","group":"Галактические","radius":18,"page":"#090820","panel":"#1d1738","sidebar":"#120f2b","accent":"#d4adff","ink":"#faf4ff","muted":"#c3b9df","tx":"#ff8bc1","row":"#2b214a"},
		orbit: {"name":"Орбита","group":"Галактические","radius":10,"page":"#040e1e","panel":"#0c2036","sidebar":"#08182b","accent":"#6deaff","ink":"#eefaff","muted":"#a3c6dc","tx":"#839dff","row":"#12314b"},
		horizon: {"name":"Горизонт событий","group":"Галактические","radius":6,"page":"#09050b","panel":"#21151b","sidebar":"#160e16","accent":"#ffae60","ink":"#fff7e8","muted":"#dbbbaf","tx":"#ff7286","row":"#342026"}
	};
	function currentStyle() {
		const id=root.dataset.dmSkin;
		return id!=='classic' && Object.prototype.hasOwnProperty.call(styles,id) ? styles[id] : null;
	}
	function stylePalette(style) {
		const {page,panel,sidebar,accent,ink,muted,tx,row}=style;
		const dark=foreground(panel)==='#ffffff';
		const mix=(a,b,k)=>'rgb('+rgb(a).map((v,i)=>Math.round(v*(1-k)+rgb(b)[i]*k)).join(' ')+')';
		const vars={page,panel,sidebar,accent,ink,muted,tx,row,header:sidebar,
			nav:ink,text:ink,label:muted,load:tx,temp:accent,ram:tx,
			hover:mix(sidebar,accent,.12),selected:mix(sidebar,accent,.16),
			line:mix(panel,ink,.23),track:mix(panel,ink,.19),glass:rgb(panel).join(' '),
			'button-text':foreground(accent),'accent-hover':mix(accent,dark?'#ffffff':'#000000',.16),
			tint:page+'70, '+page+'44 62%, '+page+'66'};
		root.dataset.dmPaletteActive='1';
		root.setAttribute('data-dm-buttons-standard','0');
		for (const group of ['buttons','toggles','selectors']) root.setAttribute('data-dm-control-'+group+'-active','0');
		for (const [k,v] of Object.entries(vars)) root.style.setProperty('--dm-palette-'+k,v);
		root.style.setProperty('--dm-radius',style.radius+'px');
	}

	function palette() {
		controlPalette();
		const data = root.dataset, dark = data.darkmode === 'true';
		const saved = custom();
		const name = data.dmWallpaper || 'default';
		const picture = name === 'custom' && saved ? saved.image : null;
		if (picture) root.style.setProperty('--dm-user-picture', 'url("' + picture + '")');
		else if (saved) root.style.setProperty('--dm-user-picture', 'url("' + saved.image + '")');
		else root.style.removeProperty('--dm-user-picture');
		const seed = name === 'custom' ? saved?.color : seeds[name];
		const manual = data.dmPalette === 'manual';
		const enabled = manual || (data.dmPalette === 'auto' && !!seed);
		root.dataset.dmPaletteActive = enabled ? '1' : '0';
		if (document.body) document.body.dataset.dmWallpaper = name === 'custom' && !saved ? 'default' : name;
		if (currentStyle()) return stylePalette(currentStyle());
		root.style.removeProperty('--dm-radius');
		if (!enabled) {
			// The original stylesheet supplies every classic token. Drop stale dynamic tokens.
			for (const key of ['accent','accent-hover','page','panel','sidebar','header','row','hover','selected','line','track','ink','text','muted','nav','label','button-text','glass','tint','tx','load','temp','ram'])
				root.style.removeProperty('--dm-palette-'+key);
			return;
		}
		const pick = (key) => manual ? (hex(data['dm' + key[0].toUpperCase() + key.slice(1)]) ? data['dm' + key[0].toUpperCase() + key.slice(1)] : defaults[key]) : seed;
		const [ah,as] = hsl(pick('accent')), [sh,ss] = hsl(pick('surface')), [nh,ns] = hsl(pick('sidebar'));
		const s = Math.min(42, ss*.48), n = Math.min(42, ns*.48);
		const a = Math.min(82, Math.max(as, 5));
		const col = (h,s,l) => 'hsl(' + h.toFixed(1) + ' ' + s.toFixed(1) + '% ' + l + '%)';
		const surface = l => col(sh,s,l), nav = l => col(nh,n,l);
		// WCAG: проверяем акцент на светлых/тёмных поверхностях, а не только HSL-светлоту.
		function relativeLuminance(h,s,l) {
		 const a=s/100*Math.min(l/100,1-l/100), f=n=>{const k=(n+h/30)%12;const v=l/100-a*Math.max(-1,Math.min(k-3,9-k,1));return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
		 return .2126*f(0)+.7152*f(8)+.0722*f(4);
		}
		function ratio(x,y){return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
		function readableLightness(h,s,start,dark,backgrounds){
		 const text=dark?0:1;
		 let l=start;
		 while(l>0&&l<100){
		  const value=relativeLuminance(h,s,l);
		  if(backgrounds.every(bg=>ratio(value,bg)>=4.5)&&ratio(value,text)>=4.5)break;
		  l+=dark?1:-1;
		 }
		 return l;
		}
		const backgrounds = [relativeLuminance(sh,s,dark?16:98),relativeLuminance(sh,s,dark?23:89),relativeLuminance(nh,n,dark?14:97),relativeLuminance(ah,Math.min(a,38),dark?24:87)];
		const accent = l => col(ah,a,readableLightness(ah,a,l,dark,backgrounds));
		const series = shift => {
			const hue = (ah + shift) % 360, sat = Math.max(a, 60);
			return col(hue, sat, readableLightness(hue, sat, dark ? 73 : 33, dark, backgrounds));
		};
		const vars = {
			tx: series(115), load: series(55), temp: series(205), ram: series(265),
			accent: accent(dark?76:31), 'accent-hover': accent(dark?84:24),
			page: surface(dark?10:94), panel: surface(dark?16:98), sidebar: nav(dark?14:97),
			header: nav(dark?13:96), row: surface(dark?19:93), hover: surface(dark?23:89),
			selected: col(ah,Math.min(a,38),dark?24:87), line: surface(dark?29:82),
			track: surface(dark?27:86), ink: surface(dark?96:12), text: surface(dark?88:20),
			muted: surface(dark?76:34), nav: nav(dark?86:23), label: surface(dark?79:32),
			'button-text': dark?'#000000':'#ffffff',
			'glass': (() => { const sat=s/100,l=(dark?13:96)/100,c=(1-Math.abs(2*l-1))*sat,x=c*(1-Math.abs((sh/60)%2-1)),m=l-c/2;
				const rgb=sh<60?[c,x,0]:sh<120?[x,c,0]:sh<180?[0,c,x]:sh<240?[0,x,c]:sh<300?[x,0,c]:[c,0,x];
				return rgb.map(v=>Math.round((v+m)*255)).join(' '); })(),
			tint: dark ? surface(7).replace(')', ' / .69)') + ', ' + surface(9).replace(')', ' / .40)') + ' 62%, ' + surface(8).replace(')', ' / .57)') :
				surface(96).replace(')', ' / .86)') + ', ' + surface(96).replace(')', ' / .70)') + ' 62%, ' + surface(94).replace(')', ' / .63)')
		};
		if (manual) {
			const panel = pick('surface'), sidebar = pick('sidebar'), exact = pick('accent');
			const text = foreground(panel), navText = foreground(sidebar);
			const shade = amount => 'rgb(' + rgb(panel).map(n =>
				Math.round(n + ((text === '#000000' ? 255 : 0) - n) * amount)).join(' ') + ')';
			Object.assign(vars, {
				accent: exact, 'accent-hover': exact, 'button-text': foreground(exact),
				panel, sidebar, header: sidebar, nav: navText, glass: rgb(panel).join(' '),
				ink: text, text, label: text, muted: text, page: shade(.16), row: shade(.06),
				hover: shade(.12), track: shade(.2), line: shade(.26), selected: foreground(exact)
			});
		}
		for (const [k,v] of Object.entries(vars)) root.style.setProperty('--dm-palette-' + k,v);
	}
	document.addEventListener('dm-appearance', event => {
		const d = event.detail || {};
		if ('preview' in d) preview = d.preview;
		for (const key of ['Wallpaper','Palette','Accent','Surface','Sidebar'])
			if (typeof d[key.toLowerCase()] === 'string') root.dataset['dm'+key] = d[key.toLowerCase()];
		if (typeof d.controlbuttons === 'string') root.dataset.dmControlbuttons = d.controlbuttons;
		if (typeof d.controlbutton === 'string') root.dataset.dmControlbutton = d.controlbutton;
		if (typeof d.controlsecondary === 'string') root.dataset.dmControlsecondary = d.controlsecondary;
		if (typeof d.controltoggles === 'string') root.dataset.dmControltoggles = d.controltoggles;
		if (typeof d.controltoggleon === 'string') root.dataset.dmControltoggleon = d.controltoggleon;
		if (typeof d.controltoggleoff === 'string') root.dataset.dmControltoggleoff = d.controltoggleoff;
		if (typeof d.controlselectors === 'string') root.dataset.dmControlselectors = d.controlselectors;
		if (typeof d.controlselector === 'string') root.dataset.dmControlselector = d.controlselector;
		if (typeof d.customColor === 'string') root.dataset.dmCustomColor = d.customColor;
		if (typeof d.customRevision === 'string') root.dataset.dmCustomRevision = d.customRevision;
		palette();
		document.dispatchEvent(new Event('dm-palette'));
	});
	document.addEventListener('DOMContentLoaded', palette);


	function update() {
		clearTimeout(timer);
		const mode = currentStyle() ? (foreground(currentStyle().panel)==='#ffffff'?'dark':'light') : root.dataset.dmMode;
		let light = mode === 'light' ? 1 : 0;
		if (mode === 'auto') {
			const now = new Date();
			const minute = now.getHours() * 60 + now.getMinutes();
			// Рассвет с 06 до 09, закат с 18 до 21 по часам браузера.
			light = Math.max(0, Math.min(1, (minute - 360) / 180, (1260 - minute) / 180));
			if (!document.hidden)
				timer = setTimeout(update, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
		}

		const dark = light < 0.5;
		const changed = root.dataset.darkmode !== String(dark);
		root.dataset.darkmode = String(dark);
		// В сумерках сближаем оттенки фона, сохраняя контраст текста.
		root.style.setProperty('--dm-twilight', (Math.min(light, 1 - light) * 200).toFixed(2) + '%');
		palette();
		if (changed) {
			if (document.querySelector('.zm-wrap')) root.classList.toggle('zm-theme-dark', dark);
			document.dispatchEvent(new Event('dm-palette'));
		}
	}

	document.addEventListener('dm-skin',event=>{
		root.dataset.dmSkin=event.detail;
		update();
		document.dispatchEvent(new Event('dm-palette'));
	});
	document.addEventListener('dm-mode', event => {
		root.dataset.dmMode = event.detail;
		update();
	});
	// На скрытой вкладке оставляем только статичный рисунок.
	document.addEventListener('visibilitychange', () => {
		root.dataset.dmHidden = document.hidden ? '1' : '0';
		update();
	});
	window.addEventListener('pageshow', update);
	update();
})();
