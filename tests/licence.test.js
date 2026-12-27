import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { signLicence, verifyLicence, trialStatus, machineIdFrom } from '../electron/licence-core.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUB = publicKey.export({ type: 'spki', format: 'pem' });
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' });
const DAY = 86400000;

test('a key signed with the private key verifies with the public key', () => {
    const key = signLicence({ id: 'L1', name: 'Sharma Stores', plan: 'lifetime', expiresAt: null }, PRIV);
    const res = verifyLicence(key, PUB);
    assert.equal(res.ok, true);
    assert.equal(res.licence.name, 'Sharma Stores');
});

test('an edited key is rejected', () => {
    const key = signLicence({ id: 'L1', name: 'A', plan: 'yearly', expiresAt: '2027-01-01' }, PRIV);
    const [p, body, sig] = key.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, id: 'L1', name: 'A', plan: 'lifetime', expiresAt: null })).toString('base64url');
    assert.equal(verifyLicence(`${p}.${forged}.${sig}`, PUB).ok, false);
    assert.equal(verifyLicence(`${p}.${body}.${sig}x`, PUB).ok, false);
});

test('a key from another private key is rejected', () => {
    const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
    assert.equal(verifyLicence(signLicence({ name: 'X' }, other), PUB).ok, false);
});

test('an expired key says so', () => {
    const key = signLicence({ name: 'A', expiresAt: '2026-01-01' }, PRIV);
    const res = verifyLicence(key, PUB, { now: new Date('2026-06-01').getTime() });
    assert.equal(res.ok, false);
    assert.equal(res.expired, true);
});

test('a machine-locked key only works on that machine', () => {
    const key = signLicence({ name: 'A', machine: 'AAAA' }, PRIV);
    assert.equal(verifyLicence(key, PUB, { machineId: 'AAAA' }).ok, true);
    assert.equal(verifyLicence(key, PUB, { machineId: 'BBBB' }).ok, false);
});

test('no public key configured gives a clear message', () => {
    const res = verifyLicence('RTOS1.a.b', '');
    assert.equal(res.ok, false);
    assert.match(res.reason, /no licence checker/);
});

test('trial counts 14 days from the first start', () => {
    const start = new Date('2026-12-01').getTime();
    assert.equal(trialStatus({ startedAt: start, now: start + 3 * DAY }).daysLeft, 11);
    assert.equal(trialStatus({ startedAt: start, now: start + 15 * DAY }).active, false);
});

test('moving the clock back ends the trial', () => {
    const start = new Date('2026-12-01').getTime();
    const res = trialStatus({ startedAt: start, lastSeenAt: start + 10 * DAY, now: start + 2 * DAY });
    assert.equal(res.active, false);
    assert.equal(res.clockMovedBack, true);
});

test('machine id is stable and ignores empty MACs', () => {
    const a = machineIdFrom({ hostname: 'shop-pc', macs: ['00:00:00:00:00:00', 'aa:bb:cc:dd:ee:ff'], platform: 'win32' });
    const b = machineIdFrom({ hostname: 'shop-pc', macs: ['aa:bb:cc:dd:ee:ff'], platform: 'win32' });
    assert.equal(a, b);
    assert.equal(a.length, 16);
});
