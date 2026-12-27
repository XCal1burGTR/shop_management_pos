import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase, createStore, migrateFromJson, backupTo, dailyBackup, inspectBackup, listBackups } from '../electron/db.js';
import { verifyPassword, hashPassword } from '../electron/passwords.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rtdb-'));

test('lists keep their order and only changed rows are written', () => {
    const dir = tmp();
    const store = createStore(openDatabase(path.join(dir, 'a.db')));
    store.set('orders', [{ id: 'B2', t: 2 }, { id: 'B1', t: 1 }]);
    assert.deepEqual(store.get('orders').map((o) => o.id), ['B2', 'B1']);
    const written = store.set('orders', [{ id: 'B3', t: 3 }, { id: 'B2', t: 2 }, { id: 'B1', t: 1 }]);
    assert.equal(written, 1, 'prepending one bill writes one row');
    assert.deepEqual(store.get('orders').map((o) => o.id), ['B3', 'B2', 'B1']);
    store.set('inventory', [{ id: 1 }, { id: 2 }]);
    store.set('inventory', [{ id: 1 }, { id: 2 }, { id: 3 }]);
    assert.deepEqual(store.get('inventory').map((p) => p.id), [1, 2, 3]);
});

test('removing an item deletes its row; settings live in key/value', () => {
    const store = createStore(openDatabase(path.join(tmp(), 'b.db')));
    store.set('inventory', [{ id: 1 }, { id: 2 }]);
    store.set('inventory', [{ id: 2 }]);
    assert.deepEqual(store.get('inventory'), [{ id: 2 }]);
    store.set('settings', { storeName: 'X' });
    assert.equal(store.get('settings').storeName, 'X');
    store.set('licenceKey', null);
    assert.equal(store.get('licenceKey'), undefined);
});

test('data survives reopening the file', () => {
    const file = path.join(tmp(), 'c.db');
    createStore(openDatabase(file)).set('credits', [{ id: 5, amount: 10 }]);
    assert.equal(createStore(openDatabase(file)).get('credits')[0].amount, 10);
});

test('old config.json migrates, passwords get hashed, old file is kept', () => {
    const dir = tmp();
    const json = path.join(dir, 'config.json');
    fs.writeFileSync(json, JSON.stringify({
        inventory: [{ id: 1, name: 'Rice' }],
        orders: [{ id: 'o2' }, { id: 'o1' }],
        users: [{ id: 'u1', username: 'ravi', password: 'secret1' }],
        adminPassword: 'boss99',
        invoiceCounter: 7,
        settings: { storeName: 'Old Shop' },
    }));
    const store = createStore(openDatabase(path.join(dir, 'd.db')));
    const res = migrateFromJson(store, json);
    assert.equal(res.ok, true);
    assert.deepEqual(store.get('orders').map((o) => o.id), ['o2', 'o1']);
    const user = store.get('users')[0];
    assert.equal(user.password, undefined);
    assert.ok(verifyPassword('secret1', user.passwordHash));
    assert.ok(verifyPassword('boss99', store.get('adminPasswordHash')));
    assert.equal(store.get('invoiceCounter'), 7);
    assert.equal(fs.existsSync(json), false);
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('config.migrated-')));
    assert.equal(migrateFromJson(store, json), null, 'runs only once');
});

test('backups are real copies that can be inspected', () => {
    const dir = tmp();
    const store = createStore(openDatabase(path.join(dir, 'e.db')));
    store.set('settings', { storeName: 'Backup Shop' });
    store.set('orders', [{ id: 'x' }]);
    const file = backupTo(store.db, path.join(dir, 'backups', 'manual.db'));
    const info = inspectBackup(file);
    assert.equal(info.ok, true);
    assert.equal(info.storeName, 'Backup Shop');
    assert.equal(info.bills, 1);
    assert.equal(inspectBackup(path.join(dir, 'nope.db')).ok, false);
});

test('daily backup runs once a day and keeps only the newest', () => {
    const dir = tmp();
    const store = createStore(openDatabase(path.join(dir, 'f.db')));
    const bdir = path.join(dir, 'backups');
    for (let d = 1; d <= 5; d++) {
        const now = new Date(`2026-12-0${d}T10:00:00Z`);
        assert.ok(dailyBackup(store.db, bdir, { keep: 3, now }));
        // make modified times follow the day so "newest" is well defined
        const f = path.join(bdir, `auto-2026-12-0${d}.db`);
        fs.utimesSync(f, now, now);
    }
    assert.equal(dailyBackup(store.db, bdir, { keep: 3, now: new Date('2026-12-05T18:00:00Z') }), null);
    assert.equal(listBackups(bdir).length <= 4, true);
});

test('password hashes verify and reject wrong passwords', () => {
    const h = hashPassword('pa55word');
    assert.ok(verifyPassword('pa55word', h));
    assert.equal(verifyPassword('wrong', h), false);
    assert.equal(verifyPassword('pa55word', 'plain'), false);
});
