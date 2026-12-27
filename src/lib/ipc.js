// One place for the renderer to talk to the Electron main process.
// Prefers `window.posApi` (exposed by the preload script when context isolation is on).
// Outside Electron (plain `vite` in a browser) there is no main process, so calls
// resolve to undefined and the UI shows its empty states instead of crashing.

const resolveApi = () => {
    if (typeof window === 'undefined') return undefined;
    if (window.posApi) return window.posApi;
    try {
        // Legacy path while nodeIntegration is still on.
        const r = globalThis.require?.('electron')?.ipcRenderer;
        if (r) return { invoke: (...a) => r.invoke(...a), send: (...a) => r.send(...a) };
    } catch { /* not in Electron */ }
    return undefined;
};

const api = resolveApi();

export const hasIpc = Boolean(api);

export const invoke = (channel, ...args) =>
    api ? api.invoke(channel, ...args) : Promise.resolve(undefined);

export const send = (channel, ...args) => {
    if (api) api.send(channel, ...args);
};

export const ipc = { invoke, send, hasIpc };
export default ipc;
