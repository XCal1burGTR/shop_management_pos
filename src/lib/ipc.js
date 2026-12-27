// One place for the renderer to talk to the Electron main process, through the small API
// the preload script exposes (window.posApi). Outside Electron (plain `vite` in a browser)
// there is no main process: calls resolve to undefined and screens show their empty states.

const api = typeof window !== 'undefined' ? window.posApi : undefined;

export const hasIpc = Boolean(api);

export const invoke = (channel, ...args) =>
    api ? api.invoke(channel, ...args) : Promise.resolve(undefined);

export const send = (channel, ...args) => {
    if (api) api.send(channel, ...args);
};

/** Subscribe to an event from the main process. Returns an unsubscribe function. */
export const on = (channel, cb) => (api?.on ? api.on(channel, cb) : () => {});

export const ipc = { invoke, send, on, hasIpc };
export default ipc;
