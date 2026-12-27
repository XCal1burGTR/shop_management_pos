import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import Store from 'electron-store';
import { createLicenceService } from './licence.js';

// POS_DATA_DIR lets tests and support staff point the app at another data folder.
const DATA_DIR = process.env.POS_DATA_DIR || 'C:\\ProgramData\\pos_data';
const store = new Store({ cwd: DATA_DIR });
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
    app.quit();
}

let mainWindow;

const createWindow = () => {
    // Create the browser window.
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        webPreferences: {
            nodeIntegration: true, // For simplicity in this POS app
            contextIsolation: false, // For simplicity to access Electron APIs directly
            webSecurity: false // Sometimes needed for local file access if any
        },
        autoHideMenuBar: true, // Clean look
    });

    // Check if we are in development mode
    const isDev = process.env.NODE_ENV === 'development';

    if (isDev) {
        mainWindow.loadURL('http://localhost:5173');
        // mainWindow.webContents.openDevTools();
    } else {
        // In production, load the index.html from the dist folder
        // 'npm run build' outputs React to 'dist'
        // This file is in 'electron/main.js', so we need to go up one level to find 'dist'
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
};

// Licence / trial
let licence;
const getLicence = () => {
    if (!licence) licence = createLicenceService({ get: (k) => store.get(k), set: (k, v) => store.set(k, v) }, app.getPath('userData'));
    return licence;
};
ipcMain.handle('licence:status', () => getLicence().status());
ipcMain.handle('licence:activate', (event, key) => getLicence().activate(key));
ipcMain.handle('licence:deactivate', () => getLicence().deactivate());

// IPC Handlers for Data Persistence
ipcMain.handle('get-data', (event, key) => {
    return store.get(key);
});

ipcMain.on('save-data', (event, key, value) => {
    store.set(key, value);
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

app.on('ready', createWindow);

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
