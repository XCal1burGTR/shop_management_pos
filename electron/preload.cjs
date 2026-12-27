// Runs before the app page loads, with context isolation on. Exposes a small, fixed API so the
// page never gets direct access to Node or Electron.
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
    'get-data', 'data:info',
    'licence:status', 'licence:activate', 'licence:deactivate',
    'auth:login', 'auth:admin-password', 'auth:has-admin-password', 'auth:create-users', 'auth:set-password',
    'backup:list', 'backup:now', 'backup:save-as', 'backup:pick', 'backup:inspect', 'backup:restore', 'backup:open-folder',
    'printers:list', 'print-receipt', 'download-pdf',
    'log:open-folder',
]);
const SEND = new Set(['save-data', 'log:renderer-error']);
const EVENTS = new Set(['data:save-error']);

contextBridge.exposeInMainWorld('posApi', {
    invoke: (channel, ...args) => (INVOKE.has(channel) ? ipcRenderer.invoke(channel, ...args) : Promise.reject(new Error(`Blocked channel ${channel}`))),
    send: (channel, ...args) => { if (SEND.has(channel)) ipcRenderer.send(channel, ...args); },
    on: (channel, cb) => {
        if (!EVENTS.has(channel)) return () => {};
        const handler = (_e, payload) => cb(payload);
        ipcRenderer.on(channel, handler);
        return () => ipcRenderer.removeListener(channel, handler);
    },
});
