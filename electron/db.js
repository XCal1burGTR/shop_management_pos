// SQLite data store (Node's built-in node:sqlite, no native add-on to rebuild).
//
// The renderer still reads and writes whole lists by key (same IPC contract as before), but on
// disk each product, bill, credit, stock entry and user is its own row. A save only writes the
// rows that changed, inside one transaction, with WAL journaling, so a power cut mid-save can't
// leave a half-written file the way one big JSON file could.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, isHashed } from './passwords.js';

export const SCHEMA_VERSION = 1;

// key -> { table, order }. 'desc' lists are kept newest-first in the app (new items prepended).
export const COLLECTIONS = {
    inventory: { table: 'inventory', order: 'asc' },
    users: { table: 'users', order: 'asc' },
    orders: { table: 'orders', order: 'desc' },
    credits: { table: 'credits', order: 'desc' },
    stockLogs: { table: 'stock_logs', order: 'desc' },
    purchases: { table: 'purchases', order: 'desc' },
    customers: { table: 'customers', order: 'asc' },
};

const nowIso = () => new Date().toISOString();

export const openDatabase = (file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;');
    db.exec(`
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT);
    `);
    for (const { table } of Object.values(COLLECTIONS)) {
        db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT)`);
        db.exec(`CREATE INDEX IF NOT EXISTS ${table}_seq ON ${table}(seq)`);
    }
    const ver = db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_version');
    if (!ver) db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('schema_version', String(SCHEMA_VERSION));
    return db;
};

const tx = (db, fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const itemId = (item, i) => (item && item.id !== undefined && item.id !== null ? String(item.id) : `auto-${Date.now()}-${i}`);

export const createStore = (db) => {
    const caches = {}; // key -> Map(id -> json)

    const loadCache = (key) => {
        if (caches[key]) return caches[key];
        const { table } = COLLECTIONS[key];
        const map = new Map();
        for (const row of db.prepare(`SELECT id, data FROM ${table}`).all()) map.set(row.id, row.data);
        caches[key] = map;
        return map;
    };

    const get = (key) => {
        const c = COLLECTIONS[key];
        if (c) {
            const rows = db.prepare(`SELECT data FROM ${c.table} ORDER BY seq ${c.order === 'desc' ? 'DESC' : 'ASC'}`).all();
            return rows.map((r) => JSON.parse(r.data));
        }
        const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
        return row ? JSON.parse(row.value) : undefined;
    };

    const setCollection = (key, list) => {
        const { table, order } = COLLECTIONS[key];
        const cache = loadCache(key);
        const items = Array.isArray(list) ? list : [];
        // Keep the app's order: assign new seq values only to rows that are new.
        const maxSeq = db.prepare(`SELECT COALESCE(MAX(seq), 0) AS m FROM ${table}`).get().m;
        const upsert = db.prepare(`INSERT INTO ${table} (id, seq, data, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`);
        const del = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
        let written = 0;
        tx(db, () => {
            const seen = new Set();
            // New items: for 'desc' lists they're at the front, newest first, so walk backwards.
            const ordered = order === 'desc' ? [...items].reverse() : items;
            let next = maxSeq;
            ordered.forEach((item, i) => {
                const id = itemId(item, i);
                if (seen.has(id)) return;
                seen.add(id);
                const json = JSON.stringify(item);
                if (cache.get(id) === json) return;
                const seq = cache.has(id) ? 0 : ++next; // seq ignored on update (ON CONFLICT keeps old)
                upsert.run(id, seq, json, nowIso());
                cache.set(id, json);
                written++;
            });
            for (const id of [...cache.keys()]) {
                if (!seen.has(id)) { del.run(id); cache.delete(id); written++; }
            }
        });
        return written;
    };

    const set = (key, value) => {
        if (COLLECTIONS[key]) return setCollection(key, value);
        if (value === undefined || value === null) {
            db.prepare('DELETE FROM kv WHERE key = ?').run(key);
        } else {
            db.prepare(`INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(key, JSON.stringify(value), nowIso());
        }
        return 1;
    };

    const isEmpty = () => {
        const kv = db.prepare('SELECT COUNT(*) AS n FROM kv').get().n;
        const rows = Object.values(COLLECTIONS).reduce((s, { table }) => s + db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0);
        return kv + rows === 0;
    };

    const resetCaches = () => { for (const k of Object.keys(caches)) delete caches[k]; };

    return { get, set, isEmpty, resetCaches, db };
};

/**
 * One-time move from the old electron-store JSON file (config.json) into SQLite.
 * Passwords are hashed on the way in. The old file is renamed, never deleted.
 * Returns a short summary, or null when there was nothing to migrate.
 */
export const migrateFromJson = (store, jsonFile) => {
    if (!fs.existsSync(jsonFile) || !store.isEmpty()) return null;
    let data;
    try { data = JSON.parse(fs.readFileSync(jsonFile, 'utf8')); } catch (e) {
        return { ok: false, error: `Old data file couldn't be read: ${e.message}` };
    }
    const summary = { ok: true, counts: {} };
    for (const [key, value] of Object.entries(data || {})) {
        if (key === 'users' && Array.isArray(value)) {
            const users = value.map((u) => {
                const { password, ...rest } = u || {};
                return { ...rest, passwordHash: isHashed(u?.passwordHash) ? u.passwordHash : (password ? hashPassword(password) : null) };
            });
            store.set('users', users);
            summary.counts.users = users.length;
        } else if (key === 'adminPassword') {
            if (value) store.set('adminPasswordHash', hashPassword(value));
        } else {
            store.set(key, value);
            if (Array.isArray(value)) summary.counts[key] = value.length;
        }
    }
    const stamp = new Date().toISOString().slice(0, 10);
    try { fs.renameSync(jsonFile, jsonFile.replace(/\.json$/, `.migrated-${stamp}.json`)); } catch { /* leave it */ }
    return summary;
};

// ── Backups ─────────────────────────────────────────────────────────────────

const q = (p) => `'${String(p).replaceAll("'", "''")}'`;

/** Consistent copy of the live database (safe while the app is running). */
export const backupTo = (db, file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) fs.unlinkSync(file);
    db.exec(`VACUUM INTO ${q(file)}`);
    return file;
};

export const listBackups = (dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter((f) => f.endsWith('.db'))
        .map((f) => { const st = fs.statSync(path.join(dir, f)); return { name: f, path: path.join(dir, f), size: st.size, modifiedAt: st.mtime.toISOString() }; })
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
};

/** Daily automatic backup; keeps the newest `keep` automatic ones. Returns the file or null. */
export const dailyBackup = (db, dir, { keep = 30, now = new Date() } = {}) => {
    const day = now.toISOString().slice(0, 10);
    const file = path.join(dir, `auto-${day}.db`);
    if (fs.existsSync(file)) return null;
    backupTo(db, file);
    const autos = listBackups(dir).filter((b) => b.name.startsWith('auto-'));
    for (const old of autos.slice(keep)) { try { fs.unlinkSync(old.path); } catch { /* ignore */ } }
    return file;
};

/** Checks that a file is a RetailOS backup and says what's in it. */
export const inspectBackup = (file) => {
    let db;
    try {
        db = new DatabaseSync(file, { readOnly: true });
        const ver = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
        if (!ver) return { ok: false, error: 'This file isn’t a RetailOS backup.' };
        if (Number(ver.value) > SCHEMA_VERSION) return { ok: false, error: 'This backup is from a newer version of RetailOS. Update the app first.' };
        const count = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
        const settings = db.prepare("SELECT value FROM kv WHERE key = 'settings'").get();
        return {
            ok: true,
            storeName: settings ? JSON.parse(settings.value).storeName || '' : '',
            products: count('inventory'), bills: count('orders'), credits: count('credits'),
        };
    } catch {
        return { ok: false, error: 'This file couldn’t be opened. It may be damaged or not a RetailOS backup.' };
    } finally {
        try { db?.close(); } catch { /* ignore */ }
    }
};
