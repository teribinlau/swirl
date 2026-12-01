// SWIRL as a desktop app (Electron). It runs the site, copied in at build time (www/, see scripts/web.js), from
// inside the app, so it works offline, in a window of its own. What it does that a browser tab does not:
//   - "System audio" on Windows takes everything the computer plays, at once: no picker, no extra software.
//     (On a Mac no app can do that without a virtual audio device; the page says so, see `swirlApp` in preload.js.)
//   - The display does not go to sleep while SWIRL is open, and the picture keeps moving when the window is behind
//     another one: it is meant to run for hours on a second screen or a projector.
//   - Present goes full screen; Esc leaves it.
const { app, BrowserWindow, Menu, desktopCapturer, net, powerSaveBlocker, protocol, screen, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SCHEME = 'swirl';                       // the page is served as swirl://app/…: a secure origin of its own
const WEB = path.join(__dirname, 'www');
const SITE = 'https://swirl.ilililab.de';
const START = `${SCHEME}://app/index.html`;

protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

// ---------------------------------------------------------------- the page, from inside the app
function serveSite () {
    protocol.handle(SCHEME, req => {
        let rel = decodeURIComponent(new URL(req.url).pathname);
        if (rel === '/' || rel === '') rel = '/index.html';
        const file = path.normalize(path.join(WEB, rel));
        if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
        return net.fetch(pathToFileURL(file).toString());
    });
}

// ---------------------------------------------------------------- what the page may use
// The microphone and other audio inputs, MIDI instruments, full screen; never a camera.
function permissions (ses) {
    const ALLOW = new Set(['media', 'midi', 'midiSysex', 'fullscreen', 'display-capture', 'speaker-selection', 'clipboard-sanitized-write']);
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
        if (permission === 'media') return callback(!((details && details.mediaTypes) || []).includes('video'));
        callback(ALLOW.has(permission));
    });
    ses.setPermissionCheckHandler((wc, permission, origin, details) => {
        if (permission === 'media') return !details || details.mediaType !== 'video';
        return ALLOW.has(permission);
    });
    // "System audio": on Windows the whole screen's audio ("loopback"), without asking which window to share; the page
    // drops the picture at once and keeps the sound. Elsewhere there is nothing to give, and the page does not offer it.
    ses.setDisplayMediaRequestHandler((request, callback) => {
        if (process.platform !== 'win32') return callback(null);
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
            .then(sources => callback(sources.length ? { video: sources[0], audio: 'loopback' } : null))
            .catch(() => callback(null));
    });
}

// ---------------------------------------------------------------- the window, where it was last time
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function lastBounds () {
    try {
        const b = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
        // only if it is still on a screen (a projector it was on may be gone)
        const onScreen = screen.getAllDisplays().some(d => {
            const a = d.workArea;
            return b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 20 && b.y < a.y + a.height - 80;
        });
        return onScreen ? b : null;
    } catch (e) { return null; }
}
function keepBounds () {
    if (!win || win.isDestroyed()) return;
    try { fs.writeFileSync(boundsFile(), JSON.stringify(Object.assign(win.getNormalBounds(), { maximized: win.isMaximized() }))); } catch (e) {}
}

function createWindow () {
    const b = lastBounds();
    win = new BrowserWindow({
        width: 1280, height: 800, minWidth: 480, minHeight: 360,
        ...(b ? { x: b.x, y: b.y, width: b.width, height: b.height } : {}),
        title: 'SWIRL',
        backgroundColor: '#000000',
        darkTheme: true,
        autoHideMenuBar: true,            // Windows and Linux: the menu bar comes back with Alt
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            additionalArguments: [`--swirl-version=${app.getVersion()}`],
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            backgroundThrottling: false,  // keep drawing on a projector while another window is in front
            spellcheck: false,
        },
    });
    if (b && b.maximized) win.maximize();
    win.once('ready-to-show', () => win.show());
    win.on('page-title-updated', e => e.preventDefault());
    win.on('close', keepBounds);
    // links (the virtual audio cables in the device picker) open in the browser; the window never leaves the app
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
        if (url.startsWith(`${SCHEME}://`)) return;
        e.preventDefault();
        if (/^https?:\/\//.test(url)) shell.openExternal(url);
    });
    win.loadURL(START);
}

function menu () {
    const mac = process.platform === 'darwin';
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(mac ? [{ role: 'appMenu' }] : []),
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { label: 'View', submenu: [
            { role: 'togglefullscreen' },
            ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }]),
        ] },
        { role: 'windowMenu' },
        { role: 'help', submenu: [{ label: 'swirl.ilililab.de', click: () => shell.openExternal(SITE) }] },
    ]));
}

app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
});

app.whenReady().then(() => {
    app.setAboutPanelOptions({ applicationName: 'SWIRL', applicationVersion: app.getVersion(), website: SITE, copyright: 'ilililab' });
    serveSite();
    permissions(session.defaultSession);
    menu();
    powerSaveBlocker.start('prevent-display-sleep');
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
