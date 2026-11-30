const assert = require('node:assert/strict');
const fs = require('node:fs');

const appSource = fs.readFileSync(require.resolve('../client/app.js'), 'utf8');

// The installed PWA must keep parsing on older mobile WebViews that do not
// support optional chaining or nullish coalescing. A parse failure leaves the
// application shell completely empty.
assert.doesNotMatch(appSource, /\?\.|\?\?/);

const mountedCallbacks = [];
const intervalCallbacks = [];
const connectRequests = [];
const tvAppRequests = [];
const appSaveRequests = [];
const keyRequests = [];
const appDeleteRequests = [];
const companionActions = [];
let companionActionError = false;
const mockApps = [
    { id: 'youtube', name: 'YouTube', package_id: 'com.google.android.youtube.tv', icon: 'mdi-youtube' },
    { id: 'netflix', name: 'Netflix', package_id: 'com.netflix.ninja', icon: 'mdi-netflix' }
];
const mockTVs = [
    { id: 'living', name: 'Living Room', host: '192.168.1.10', app_ids: ['netflix'] },
    { id: 'bedroom', name: 'Bedroom', host: '192.168.1.11', app_ids: ['youtube'] }
];
let failNextStatus = false;
let exposed;

const storage = {
    getItem() { return 'bedroom'; },
    setItem() {},
    removeItem() {}
};

global.window = {
    location: { pathname: '/remote/', hostname: 'localhost' },
    localStorage: storage,
    matchMedia: () => ({ matches: false }),
    addEventListener(name, callback) { if (name === 'keydown') global.handleRemoteKey = callback; },
    removeEventListener() {},
    isSecureContext: true,
    navigator: null,
    confirm: () => true
};
global.document = { cookie: '', hidden: false };
global.navigator = {
    userAgent: 'node-test',
    standalone: false,
    vibrate: null
};
window.navigator = navigator;
global.setInterval = (callback) => {
    intervalCallbacks.push(callback);
    return intervalCallbacks.length;
};
global.clearInterval = () => {};
global.setTimeout = () => 1;

global.Vue = {
    ref: value => ({ value }),
    computed: getter => typeof getter === 'function'
        ? ({ get value() { return getter(); } })
        : ({ get value() { return getter.get(); }, set value(v) { getter.set(v); } }),
    nextTick: async () => {},
    onMounted: callback => mountedCallbacks.push(callback),
    onUnmounted() {},
    createApp: component => ({
        mount() {
            exposed = component.setup();
        }
    })
};

global.fetch = async (url, options = {}) => {
    if (url === 'api/admin/config') {
        if (options.method === 'PUT') {
            return response(JSON.parse(options.body));
        }
        return response({ public_url: '' });
    }
    if (url === 'api/admin/companion') {
        const payload = JSON.parse(options.body);
        if (payload.mode === 'open' || payload.mode === 'apk') {
            companionActions.push(payload);
            return companionActionError ? response({ error: 'Connect to the selected TV first' }, 409) : response({ status: 'sent' });
        }
        assert.deepEqual(payload, { tv_id: 'living', mode: 'diagnostics' });
        return { ok: true, blob: async () => new Blob(['{"mode":"diagnostics"}'], { type: 'application/json' }) };
    }
    if (url === 'api/tvs') {
        return response({ tvs: JSON.parse(JSON.stringify(mockTVs)) });
    }
    if ((url === 'api/apps' && options.method === 'POST') ||
        (url.startsWith('api/apps/') && options.method === 'PUT')) {
        const id = options.method === 'POST' ? 'plex' : url.split('/')[2];
        const app = { id, name: options.body.get('name'), package_id: options.body.get('package_id'),
            icon: options.body.get('icon_url') || options.body.get('icon_class'),
            icon_url: options.body.get('icon_url'), icon_class: options.body.get('icon_class') };
        appSaveRequests.push({ name: app.name, packageId: app.package_id });
        const index = mockApps.findIndex(item => item.id === id);
        if (index < 0) mockApps.push(app);
        else mockApps[index] = app;
        return response({ app }, options.method === 'POST' ? 201 : 200);
    }
    if (url.startsWith('api/apps/') && options.method === 'DELETE') {
        const id = url.split('/')[2];
        appDeleteRequests.push(id);
        mockApps.splice(mockApps.findIndex(app => app.id === id), 1);
        mockTVs.forEach(tv => { tv.app_ids = tv.app_ids.filter(appId => appId !== id); });
        return response({ status: 'deleted' });
    }
    if (url === 'api/apps') {
        return response({ apps: JSON.parse(JSON.stringify(mockApps)) });
    }
    if (url.startsWith('api/tvs/') && url.endsWith('/apps') && options.method === 'PUT') {
        const tvId = url.split('/')[2];
        const payload = JSON.parse(options.body);
        tvAppRequests.push({ tvId, ...payload });
        const tv = mockTVs.find(item => item.id === tvId);
        tv.app_ids = [...payload.app_ids];
        return response({ tv: JSON.parse(JSON.stringify(tv)) });
    }
    if (url.startsWith('api/status?')) {
        if (failNextStatus) {
            failNextStatus = false;
            throw new Error('Server unavailable');
        }
        const tvId = new URLSearchParams(url.split('?')[1]).get('tv_id');
        return response({
            tv_id: tvId,
            tv_name: tvId === 'bedroom' ? 'Bedroom' : 'Living Room',
            connected: false,
            connecting: false,
            pairing_in_progress: false,
            apps: [],
            version: 'test'
        });
    }
    if (url === 'api/send_key') {
        keyRequests.push(JSON.parse(options.body));
        return response({ status: 'ok' });
    }
    if (url === 'api/connect') {
        connectRequests.push(JSON.parse(options.body));
        return response({ status: 'connecting' });
    }
    throw new Error(`Unexpected fetch: ${url}`);
};

function response(body, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        async json() { return body; }
    };
}

async function flushPromises() {
    for (let index = 0; index < 8; index++) {
        await Promise.resolve();
    }
}

require('../client/app.js');
assert.equal(mountedCallbacks.length, 1);
mountedCallbacks[0]();

(async () => {
    await flushPromises();
    assert.equal(exposed.selectedTvId.value, 'bedroom');
    assert.deepEqual(connectRequests[0], { tv_id: 'bedroom' });

    await exposed.selectTv('living');
    assert.equal(exposed.selectedTvId.value, 'living');
    assert.deepEqual(connectRequests.at(-1), { tv_id: 'living' });

    let prevented = false;
    exposed.connectionStatus.value = true;
    global.handleRemoteKey({ key: 'AudioVolumeUp', target: { tagName: 'INPUT' }, preventDefault() { prevented = true; } });
    await flushPromises();
    assert.equal(prevented, true);
    assert.deepEqual(keyRequests.at(-1), { key: 'KEYCODE_VOLUME_UP', tv_id: 'living' });
    document.hidden = true;
    global.handleRemoteKey({ key: 'AudioVolumeDown', preventDefault() { throw new Error('hidden PWA intercepted volume'); } });
    assert.equal(keyRequests.length, 1);
    document.hidden = false;
    exposed.connectionStatus.value = false;

    await exposed.openLauncherView();
    exposed.adminURL.value = 'https://remote.example.com/remote/';
    await exposed.saveAdmin();
    assert.match(exposed.adminStatus.value, /Saved/);
    let downloaded = false;
    global.document.createElement = () => ({ click() { downloaded = true; }, remove() {} });
    global.document.body = { appendChild() {} };
    await exposed.downloadDiagnostics();
    assert.equal(downloaded, true);
    assert.match(exposed.adminStatus.value, /Diagnostics downloaded/);
    await exposed.launchCompanionAction('open');
    assert.deepEqual(companionActions, [{ tv_id: 'living', mode: 'open' }]);
    assert.match(exposed.adminStatus.value, /Companion launch request sent/);
    await exposed.launchCompanionAction('apk');
    assert.deepEqual(companionActions, [{ tv_id: 'living', mode: 'open' }, { tv_id: 'living', mode: 'apk' }]);
    assert.match(exposed.adminStatus.value, /APK URL sent/);
    exposed.selectConfiguredTv('bedroom');
    companionActionError = true;
    for (const mode of ['open', 'apk']) {
        await exposed.launchCompanionAction(mode);
        assert.deepEqual(companionActions.at(-1), { tv_id: 'bedroom', mode });
        assert.match(exposed.adminStatus.value, /Connect to the selected TV first/);
        assert.equal(exposed.companionBusy.value, '');
    }
    companionActionError = false;
    exposed.selectConfiguredTv('living');
    assert.equal(exposed.currentView.value, 'apps');
    assert.equal(exposed.allApps.value.length, 2);
    assert.equal(exposed.configuredTvId.value, 'living');
    assert.deepEqual(exposed.orderedTvApps.value.map(row => [row.app.id, row.enabled]), [['netflix', true], ['youtube', false]]);
    assert.equal(exposed.tvAppsDirty.value, false);
    exposed.toggleTvApp('youtube', true);
    assert.deepEqual(exposed.configuredAppIds.value, ['netflix', 'youtube']);
    exposed.moveTvAppUp('youtube');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube', 'netflix']);
    assert.equal(exposed.tvAppsDirty.value, true);

    exposed.selectConfiguredTv('bedroom');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube']);
    exposed.toggleTvApp('youtube', false);
    exposed.toggleTvApp('netflix', true);
    assert.equal(exposed.pendingTvCount.value, 2);
    await exposed.saveTvAppConfiguration();
    assert.deepEqual(tvAppRequests.at(-1), { tvId: 'bedroom', app_ids: ['netflix'] });
    assert.equal(exposed.tvAppsDirty.value, false);
    assert.equal(exposed.pendingTvCount.value, 1);

    exposed.selectConfiguredTv('living');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube', 'netflix']);
    assert.equal(exposed.tvAppsDirty.value, true);
    exposed.openAddApp();
    assert.equal(exposed.availablePresets.value.some(p => p.package_id === 'com.netflix.ninja'), false);
    assert.equal(exposed.availablePresets.value.some(p => p.name === 'Peacock'), true);
    assert.equal(exposed.availablePresets.value.some(p => p.name === 'HBO Max'), true);
    for (const name of ['Downloader', 'DAZN', 'ESPN', 'Jellyfin', 'Kodi', 'SmartTube', 'VLC', 'YouTube Music']) {
        const preset = exposed.availablePresets.value.find(p => p.name === name);
        assert.match(preset.icon_url, /^https:\/\//);
        assert.match(preset.icon_class, /^mdi-/);
    }
    exposed.chooseAppPreset('com.plexapp.android');
    assert.equal(exposed.appFormName.value, 'Plex');
    assert.equal(exposed.appFormPackageId.value, 'com.plexapp.android');
    assert.equal(exposed.appFormCompanion.value, true);
    assert.match(exposed.appFormIconURL.value, /^https:/);
    assert.equal(exposed.appFormIconClass.value, 'mdi-plex');
    exposed.chooseAppPreset('custom');
    assert.equal(exposed.appFormName.value, '');
    exposed.chooseAppPreset('com.plexapp.android');
    const iconApp = { id: 'sample', icon: 'icons/sample.png', has_uploaded_icon: true, icon_url: 'https://example.org/image?id=1', icon_class: 'mdi-plex' };
    assert.equal(exposed.iconImage(iconApp), 'icons/sample.png');
    exposed.iconFailed(iconApp, { target: { getAttribute: () => 'icons/sample.png' } });
    assert.equal(exposed.iconImage(iconApp), iconApp.icon_url);
    exposed.iconFailed(iconApp, { target: { getAttribute: () => iconApp.icon_url } });
    assert.equal(exposed.iconImage(iconApp), '');
    assert.equal(exposed.materialIcon(iconApp), 'mdi-plex');
    await exposed.saveApp();
    assert.deepEqual(appSaveRequests.at(-1), { name: 'Plex', packageId: 'com.plexapp.android' });
    assert.equal(exposed.availablePresets.value.some(p => p.package_id === 'com.plexapp.android'), false);
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'plex'));
    assert.match(exposed.appFormIconURL.value, /^https:/);
    assert.equal(exposed.appFormIconClass.value, 'mdi-plex');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube', 'netflix']);
    assert.deepEqual(exposed.orderedTvApps.value.map(row => row.app.id), ['youtube', 'netflix', 'plex']);
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'youtube'));
    exposed.appFormName.value = 'YouTube TV';
    await exposed.saveApp();
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube', 'netflix']);
    assert.equal(exposed.orderedTvApps.value[0].app.name, 'YouTube TV');

    exposed.toggleTvApp('netflix', false);
    exposed.toggleTvApp('youtube', false);
    assert.deepEqual(exposed.orderedTvApps.value.map(row => row.app.id), ['netflix', 'plex', 'youtube']);
    exposed.toggleTvApp('plex', true);
    exposed.toggleTvApp('youtube', true);
    exposed.moveTvAppDown('plex');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube', 'plex']);
    exposed.selectConfiguredTv('bedroom');
    exposed.toggleTvApp('plex', true);
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'plex'));
    await exposed.deleteEditingApp();
    assert.deepEqual(appDeleteRequests, ['plex']);
    assert.deepEqual(exposed.configuredAppIds.value, ['netflix']);
    assert.equal(exposed.tvAppsDirty.value, false);
    exposed.selectConfiguredTv('living');
    assert.deepEqual(exposed.configuredAppIds.value, ['youtube']);
    assert.equal(exposed.tvAppsDirty.value, true);
    await exposed.saveTvAppConfiguration();
    assert.deepEqual(tvAppRequests.at(-1), { tvId: 'living', app_ids: ['youtube'] });
    assert.equal(exposed.pendingTvCount.value, 0);
    assert.equal(exposed.moveAppDown, undefined);
    assert.equal(exposed.saveAppOrder, undefined);

    // Existing package IDs use companion routing and keep optional install URLs.
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'youtube'));
    assert.equal(exposed.appFormCompanion.value, true);
    exposed.appFormInstallURL.value = 'none';
    await exposed.saveApp();
    assert.equal(appSaveRequests.at(-1).packageId, 'droidtv://launch?id=com.google.android.youtube.tv&install=none');
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'youtube'));
    assert.equal(exposed.appFormInstallURL.value, 'none');
    exposed.appFormPackageId.value = 'netflix://';
    assert.equal(exposed.appFormCompanion.value, false);
    await exposed.saveApp();
    assert.equal(appSaveRequests.at(-1).packageId, 'netflix://');

    // Raw deep links must survive editing without losing the data parameter.
    const liveLink = 'droidtv://launch?id=com.google.android.apps.tv.launcherx&data=https%3A%2F%2Ftv.google.com%2Fdestination%2Flive&install=none';
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'youtube'));
    exposed.appFormPackageId.value = liveLink;
    await exposed.saveApp();
    exposed.openEditApp(exposed.allApps.value.find(app => app.id === 'youtube'));
    assert.equal(exposed.appFormPackageId.value, liveLink);
    assert.equal(exposed.appFormCompanion.value, false);
    await exposed.saveApp();
    assert.equal(appSaveRequests.at(-1).packageId, liveLink);

    exposed.openRemoteView();
    assert.equal(exposed.currentView.value, 'remote');

    const requestCountBeforeRestart = connectRequests.length;
    failNextStatus = true;
    const originalConsoleError = console.error;
    console.error = () => {};
    await intervalCallbacks.at(-1)();
    console.error = originalConsoleError;
    await intervalCallbacks.at(-1)();
    await flushPromises();
    assert.equal(connectRequests.length, requestCountBeforeRestart + 1);
    assert.deepEqual(connectRequests.at(-1), { tv_id: 'living' });
    console.log('PWA selection, launcher management, and automatic connection tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
