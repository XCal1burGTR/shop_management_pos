// Local crash and error log: <data folder>/logs/retailos-YYYY-MM-DD.log, kept 14 days.
// Nothing is sent anywhere. Support can ask the shop to send the file.
import fs from 'node:fs';
import path from 'node:path';

let dir = '';
const KEEP_DAYS = 14;

const fileFor = (d = new Date()) => path.join(dir, `retailos-${d.toISOString().slice(0, 10)}.log`);

export const initLogger = (logDir) => {
    dir = logDir;
    try {
        fs.mkdirSync(dir, { recursive: true });
        const cutoff = Date.now() - KEEP_DAYS * 86400000;
        for (const f of fs.readdirSync(dir)) {
            const full = path.join(dir, f);
            if (f.startsWith('retailos-') && fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
        }
    } catch { /* logging must never crash the app */ }
};

const clip = (v, n = 4000) => { const s = typeof v === 'string' ? v : (v?.stack || v?.message || JSON.stringify(v)); return String(s).slice(0, n); };

export const log = (level, source, message, extra) => {
    const line = `${new Date().toISOString()} [${level.toUpperCase()}] [${source}] ${clip(message)}${extra ? ` | ${clip(extra, 2000)}` : ''}\n`;
    if (level === 'error') console.error(line.trim()); else console.log(line.trim());
    if (!dir) return;
    try { fs.appendFileSync(fileFor(), line); } catch { /* ignore */ }
};

export const logDir = () => dir;
