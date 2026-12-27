import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { createLicenceService } from './licence.js';
import { openDatabase, createStore, migrateFromJson, backupTo, dailyBackup, listBackups, inspectBackup } from './db.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { initLogger, log, logDir } from './logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
    app.quit();
}

// ── Data ────────────────────────────────────────────────────────────────────
// POS_DATA_DIR lets tests and support staff point the app at another data folder.
const DATA_DIR = process.env.POS_DATA_DIR || 'C:\\ProgramData\\pos_data';
const DB_FILE = path.join(DATA_DIR, 'retailos.db');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const LEGACY_JSON = path.join(DATA_DIR, 'config.json');

initLogger(path.join(DATA_DIR, 'logs'));
process.on('uncaughtException', (e) => log('error', 'main', e));
process.on('unhandledRejection', (e) => log('error', 'main', e));
log('info', 'main', `RetailOS ${app.getVersion()} starting (Electron ${process.versions.electron})`);

let db = openDatabase(DB_FILE);
let store = createStore(db);
const migration = migrateFromJson(store, LEGACY_JSON);
if (migration) log(migration.ok ? 'info' : 'error', 'data', 'migrated config.json', migration);

// Keys the renderer may not read or write directly.
const SECRET_KEYS = new Set(['adminPasswordHash', 'licenceKey', 'trialStartedAt', 'licenceLastSeenAt']);

const sanitizeUser = (u) => { if (!u) return u; const { passwordHash, password, ...rest } = u; void passwordHash; void password; return rest; };

const runDailyBackup = () => {
    try { const f = dailyBackup(db, BACKUP_DIR); if (f) log('info', 'backup', `daily backup ${f}`); } catch (e) { log('error', 'backup', e); }
};

let mainWindow;

const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 360,
        minHeight: 560,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
        },
        autoHideMenuBar: true,
    });

    mainWindow.webContents.on('render-process-gone', (e, details) => {
        log('error', 'renderer', `screen process stopped: ${details.reason}`, details);
        if (details.reason !== 'clean-exit') setTimeout(() => mainWindow?.reload(), 500);
    });
    mainWindow.on('unresponsive', () => log('error', 'renderer', 'window not responding'));

    // Never open other windows or navigate away from the app.
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-navigate', (e, url) => {
        if (!url.startsWith('file://') && !url.startsWith('http://localhost:5173')) e.preventDefault();
    });

    const isDev = process.env.NODE_ENV === 'development';
    if (isDev) {
        mainWindow.loadURL('http://localhost:5173');
    } else {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
};

// ── Licence / trial ─────────────────────────────────────────────────────────
let licence;
const getLicence = () => {
    if (!licence) licence = createLicenceService({ get: (k) => store.get(k), set: (k, v) => store.set(k, v) }, app.getPath('userData'));
    return licence;
};
ipcMain.handle('licence:status', () => getLicence().status());
ipcMain.handle('licence:activate', (event, key) => getLicence().activate(key));
ipcMain.handle('licence:deactivate', () => getLicence().deactivate());

// ── Data IPC (same contract as before: whole lists by key) ──────────────────
ipcMain.handle('get-data', (event, key) => {
    if (SECRET_KEYS.has(key)) return undefined;
    const value = store.get(key);
    return key === 'users' && Array.isArray(value) ? value.map(sanitizeUser) : value;
});

ipcMain.on('save-data', (event, key, value) => {
    try {
        if (SECRET_KEYS.has(key)) return;
        if (key === 'users' && Array.isArray(value)) {
            // The renderer never sees password hashes; keep the stored ones.
            const existing = new Map((store.get('users') || []).map((u) => [String(u.id), u]));
            value = value.map((u) => ({ ...sanitizeUser(u), passwordHash: existing.get(String(u.id))?.passwordHash || null }));
        }
        store.set(key, value);
    } catch (e) {
        log('error', 'data', `save failed for ${key}`, e);
        event.sender.send('data:save-error', { key, message: e.message });
    }
});

ipcMain.handle('data:info', () => ({ dataDir: DATA_DIR, dbFile: DB_FILE, backupDir: BACKUP_DIR, migrated: Boolean(migration?.ok) }));

// ── Accounts (password checks happen here, never in the renderer) ───────────
const DEFAULT_ADMIN_PW = 'Password123';
const userStatus = (u) => {
    const now = Date.now();
    if (!u.isActive) return 'deactivated';
    if (u.deactivationDate && new Date(u.deactivationDate).getTime() <= now) return 'deactivated';
    if (u.expiryDate && new Date(u.expiryDate).getTime() <= now) return 'expired';
    return 'active';
};

ipcMain.handle('auth:login', (event, username, password) => {
    const name = String(username || '').trim();
    if (name === 'Administrator') {
        const hash = store.get('adminPasswordHash');
        const ok = hash ? verifyPassword(password, hash) : password === DEFAULT_ADMIN_PW;
        if (!ok) return { success: false, error: 'Invalid username or password.' };
        return { success: true, user: { id: 'administrator', username: 'Administrator', isAdmin: true, isActive: true, mustChangePassword: !hash } };
    }
    const user = (store.get('users') || []).find((u) => String(u.username || '').toLowerCase() === name.toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) return { success: false, error: 'Invalid username or password.' };
    const status = userStatus(user);
    if (status === 'deactivated') return { success: false, error: 'Your account has been deactivated. Contact the administrator.' };
    if (status === 'expired') return { success: false, error: 'Your account has expired. Contact the administrator.' };
    return { success: true, user: sanitizeUser(user) };
});

ipcMain.handle('auth:admin-password', (event, currentPassword, newPassword) => {
    if (String(newPassword || '').length < 8) return { success: false, error: 'Use at least 8 characters.' };
    if (newPassword === DEFAULT_ADMIN_PW) return { success: false, error: 'Choose a password other than the default one.' };
    const hash = store.get('adminPasswordHash');
    const ok = hash ? verifyPassword(currentPassword, hash) : currentPassword === DEFAULT_ADMIN_PW || currentPassword === null;
    if (!ok) return { success: false, error: 'Current password is incorrect.' };
    store.set('adminPasswordHash', hashPassword(newPassword));
    return { success: true };
});

ipcMain.handle('auth:has-admin-password', () => Boolean(store.get('adminPasswordHash')));

ipcMain.handle('auth:create-users', (event, list) => {
    const users = store.get('users') || [];
    const taken = new Set(users.map((u) => String(u.username).toLowerCase()));
    const now = new Date().toISOString();
    const created = [];
    for (const [i, u] of (Array.isArray(list) ? list : []).entries()) {
        const username = String(u.username || '').trim();
        if (!username || taken.has(username.toLowerCase()) || username === 'Administrator') continue;
        if (String(u.password || '').length < 6) continue;
        taken.add(username.toLowerCase());
        created.push({
            id: (Date.now() + i).toString(), username, email: u.email || null, name: u.name || null,
            role: u.role || 'cashier', isAdmin: false, isActive: true, createdAt: now,
            expiryDate: u.expiryDate || null, deactivationDate: u.deactivationDate || null,
            passwordHash: hashPassword(u.password),
        });
    }
    store.set('users', [...users, ...created]);
    return { created: created.map(sanitizeUser), users: (store.get('users') || []).map(sanitizeUser) };
});

ipcMain.handle('auth:set-password', (event, userId, newPassword, currentPassword) => {
    if (String(newPassword || '').length < 6) return { success: false, error: 'Password must be at least 6 characters.' };
    const users = store.get('users') || [];
    const user = users.find((u) => String(u.id) === String(userId));
    if (!user) return { success: false, error: 'User not found.' };
    if (currentPassword !== undefined && !verifyPassword(currentPassword, user.passwordHash)) {
        return { success: false, error: 'Current password is incorrect.' };
    }
    store.set('users', users.map((u) => (u === user ? { ...u, passwordHash: hashPassword(newPassword) } : u)));
    return { success: true };
});

// ── Error log ───────────────────────────────────────────────────────────────
ipcMain.on('log:renderer-error', (event, payload) => {
    log('error', 'screen', payload?.message || 'unknown error', payload?.stack || payload?.componentStack || '');
});
ipcMain.handle('log:open-folder', async () => {
    const err = await shell.openPath(logDir());
    return err ? { ok: false, error: err } : { ok: true };
});
app.on('child-process-gone', (e, details) => log('error', 'main', `helper process stopped: ${details.type} ${details.reason}`));

// ── Backups ─────────────────────────────────────────────────────────────────
ipcMain.handle('backup:list', () => listBackups(BACKUP_DIR));

ipcMain.handle('backup:now', () => {
    const stamp = new Date().toISOString().replaceAll(':', '-').slice(0, 19);
    return { ok: true, file: backupTo(db, path.join(BACKUP_DIR, `manual-${stamp}.db`)) };
});

ipcMain.handle('backup:save-as', async () => {
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save a backup copy',
        defaultPath: `RetailOS-backup-${new Date().toISOString().slice(0, 10)}.db`,
        filters: [{ name: 'RetailOS backup', extensions: ['db'] }],
    });
    if (canceled || !filePath) return { ok: false, cancelled: true };
    try { backupTo(db, filePath); return { ok: true, file: filePath }; } catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('backup:pick', async () => {
    const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose a backup to restore', properties: ['openFile'],
        filters: [{ name: 'RetailOS backup', extensions: ['db'] }],
    });
    if (canceled || !filePaths?.[0]) return { ok: false, cancelled: true };
    return { ok: true, file: filePaths[0], info: inspectBackup(filePaths[0]) };
});

ipcMain.handle('backup:inspect', (event, file) => inspectBackup(file));

ipcMain.handle('backup:restore', (event, file) => {
    const info = inspectBackup(file);
    if (!info.ok) return info;
    // Safety copy of what's there now, then swap the files and reopen.
    const stamp = new Date().toISOString().replaceAll(':', '-').slice(0, 19);
    const safety = path.join(BACKUP_DIR, `before-restore-${stamp}.db`);
    backupTo(db, safety);
    const tmp = path.join(DATA_DIR, 'restore-in-progress.db');
    fs.copyFileSync(file, tmp);
    db.close();
    for (const ext of ['-wal', '-shm']) { try { fs.unlinkSync(DB_FILE + ext); } catch { /* none */ } }
    fs.renameSync(tmp, DB_FILE);
    db = openDatabase(DB_FILE);
    store = createStore(db);
    licence = null;
    setTimeout(() => mainWindow?.webContents.reload(), 300);
    return { ok: true, safetyCopy: safety };
});

ipcMain.handle('backup:open-folder', async () => {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const err = await shell.openPath(BACKUP_DIR);
    return err ? { ok: false, error: err } : { ok: true };
});

// ── Printing ────────────────────────────────────────────────────────────────
// format: 'a4' | '80mm' | '58mm'. mode: 'silent' (straight to printer), 'dialog' (Windows
// print dialog) or 'pdf' (open a PDF, the old behaviour).
const PAPER_MICRONS = { '80mm': 80000, '58mm': 58000 };

const receiptHtml = (html, format) => {
    const thermal = format === '80mm' || format === '58mm';
    const pageCss = thermal
        ? `@page { size: ${format === '58mm' ? '58mm' : '80mm'} auto; margin: 0; } body { margin: 0; padding: 2mm ${format === '58mm' ? '3mm' : '4mm'}; }`
        : '@page { size: A4; margin: 10mm; } body { margin: 0; padding: 12mm 15mm; }';
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>* { box-sizing: border-box; } body { font-family: Arial, Helvetica, sans-serif; background: white; color: #111; } ${pageCss}</style>
</head><body>${html}</body></html>`;
};

const renderToHiddenWindow = async (html, format) => {
    const tmp = path.join(os.tmpdir(), `pos_receipt_${process.pid}_${Date.now()}.html`);
    fs.writeFileSync(tmp, receiptHtml(html, format), 'utf8');
    const win = new BrowserWindow({ show: false, width: 800, height: 1000, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
    try {
        await win.loadFile(tmp);
    } finally {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
    return win;
};

const thermalPageSize = async (win, format) => {
    // Roll paper: page as tall as the receipt. CSS px are 1/96 inch; Electron needs >= 353 microns.
    let px = 1200;
    try { px = await win.webContents.executeJavaScript('document.documentElement.scrollHeight', true); } catch { /* keep default */ }
    return { width: PAPER_MICRONS[format], height: Math.max(353, Math.ceil((px * 25400) / 96) + 5000) };
};

const toPdf = async (win, format) => {
    const thermal = Boolean(PAPER_MICRONS[format]);
    return win.webContents.printToPDF(thermal
        ? { printBackground: true, pageSize: { width: PAPER_MICRONS[format] / 25400, height: 11.7 }, margins: { marginType: 'none' } }
        : { printBackground: true, pageSize: 'A4' });
};

ipcMain.handle('printers:list', async () => {
    try {
        const list = await mainWindow.webContents.getPrintersAsync();
        return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: Boolean(p.isDefault) }));
    } catch {
        return [];
    }
});

ipcMain.handle('print-receipt', async (event, html, opts = {}) => {
    const format = ['a4', '80mm', '58mm'].includes(opts.format) ? opts.format : 'a4';
    const mode = ['silent', 'dialog', 'pdf'].includes(opts.mode) ? opts.mode : 'dialog';
    const win = await renderToHiddenWindow(String(html || ''), format);
    try {
        if (mode === 'pdf') {
            const pdf = await toPdf(win, format);
            const file = path.join(os.tmpdir(), 'pos_receipt_print.pdf');
            fs.writeFileSync(file, pdf);
            const err = await shell.openPath(file);
            return err ? { ok: false, error: `Couldn't open the PDF: ${err}` } : { ok: true };
        }
        const pageSize = PAPER_MICRONS[format] ? await thermalPageSize(win, format) : 'A4';
        return await new Promise((resolve) => {
            win.webContents.print({
                silent: mode === 'silent',
                printBackground: true,
                deviceName: opts.printerName || undefined,
                copies: Math.max(1, Math.min(5, Number(opts.copies) || 1)),
                margins: { marginType: PAPER_MICRONS[format] ? 'none' : 'default' },
                pageSize,
            }, (ok, reason) => resolve(ok ? { ok: true } : { ok: false, error: reason === 'cancelled' ? 'cancelled' : (reason || 'The printer didn’t respond.') }));
        });
    } finally {
        win.destroy();
    }
});

ipcMain.handle('download-pdf', async (event, { html, filename, format }) => {
    const fmt = ['a4', '80mm', '58mm'].includes(format) ? format : 'a4';
    const win = await renderToHiddenWindow(String(html || ''), fmt);
    let pdfData;
    try { pdfData = await toPdf(win, fmt); } finally { win.destroy(); }
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
        defaultPath: filename,
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
    });
    if (!canceled && filePath) {
        fs.writeFileSync(filePath, pdfData);
        return true;
    }
    return false;
});

app.on('ready', () => {
    runDailyBackup();
    setInterval(runDailyBackup, 6 * 60 * 60 * 1000);
    createWindow();
});

app.on('before-quit', () => {
    try { db.close(); } catch { /* already closed */ }
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
