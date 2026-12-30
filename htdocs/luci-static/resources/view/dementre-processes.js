'use strict';
'require view';
'require poll';
'require dementre-taskmanager as manager';

return view.extend({
	load() { return manager.sample(); },
	render(initial) {
		const panel = manager.create(initial);
		poll.add(() => { if (!document.hidden) return panel.refresh(false); }, 5);
		return panel.root;
	},
	handleSave:null, handleSaveApply:null, handleReset:null
});
