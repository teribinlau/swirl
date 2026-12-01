// Tells the page it is running in the desktop app, and what that app can do (the page reads `window.swirlApp`; in a
// browser it is not there). It gives the page nothing else: no Node, no file system.
const { contextBridge } = require('electron');

const arg = process.argv.find(a => a.startsWith('--swirl-version='));
contextBridge.exposeInMainWorld('swirlApp', {
    platform: process.platform,                   // 'darwin', 'win32' or 'linux'
    systemAudio: process.platform === 'win32',    // "System audio" captures everything the computer plays (main.js)
    version: arg ? arg.split('=')[1] : '',
});
