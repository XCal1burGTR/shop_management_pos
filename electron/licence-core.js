// Licence and trial logic with no Electron imports, so it can be unit tested with `node --test`.
//
// A licence key looks like:  RTOS1.<payload>.<signature>
//   payload   = base64url(JSON) e.g. {"v":1,"id":"L-001","name":"Sharma Stores","plan":"yearly",
//               "issuedAt":"2026-12-27","expiresAt":"2027-12-27","machine":"9f2c…"|null}
//   signature = base64url(Ed25519 signature of the payload text) made with YOUR private key.
// The app only holds the public key, so it can check keys but never make them.
import crypto from 'node:crypto';

export const KEY_PREFIX = 'RTOS1';
export const TRIAL_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const fromB64url = (s) => Buffer.from(s, 'base64url');

/** Make a key. Used by scripts/licence/issue-licence.mjs and the tests, never by the app. */
export const signLicence = (payload, privateKeyPem) => {
    const body = b64url(JSON.stringify({ v: 1, ...payload }));
    const sig = crypto.sign(null, Buffer.from(body), crypto.createPrivateKey(privateKeyPem));
    return `${KEY_PREFIX}.${body}.${b64url(sig)}`;
};

/**
 * Check a key. Returns { ok: true, licence } or { ok: false, reason } where reason is
 * a sentence the shop owner can act on.
 */
export const verifyLicence = (rawKey, publicKeyPem, { now = Date.now(), machineId = '' } = {}) => {
    const key = String(rawKey || '').trim().replaceAll(/\s+/g, '');
    if (!publicKeyPem) return { ok: false, reason: 'This copy of the app has no licence checker set up yet. Contact your supplier.' };
    if (!key) return { ok: false, reason: 'Paste the licence key you received.' };
    const parts = key.split('.');
    if (parts.length !== 3 || parts[0] !== KEY_PREFIX) return { ok: false, reason: 'That doesn’t look like a RetailOS licence key. Copy the whole key, including RTOS1 at the start.' };
    let valid = false;
    try {
        valid = crypto.verify(null, Buffer.from(parts[1]), crypto.createPublicKey(publicKeyPem), fromB64url(parts[2]));
    } catch { valid = false; }
    if (!valid) return { ok: false, reason: 'This key isn’t valid. Check for missing characters, or ask your supplier for a new one.' };
    let licence;
    try { licence = JSON.parse(fromB64url(parts[1]).toString('utf8')); } catch { return { ok: false, reason: 'This key is damaged. Ask your supplier for a new one.' }; }
    if (licence.expiresAt && new Date(licence.expiresAt).getTime() + DAY <= now) {
        return { ok: false, reason: `This licence ended on ${licence.expiresAt}. Renew it to keep billing.`, licence, expired: true };
    }
    if (licence.machine && machineId && licence.machine !== machineId) {
        return { ok: false, reason: 'This key was issued for a different computer. Send your device code to your supplier for a key for this one.', licence };
    }
    return { ok: true, licence };
};

/**
 * Trial state from stored timestamps. Uses the earliest known start (two copies are kept so
 * deleting one file doesn't reset the trial) and treats a clock moved back by more than a day
 * as the trial having ended.
 */
export const trialStatus = ({ startedAt, lastSeenAt, now = Date.now(), days = TRIAL_DAYS }) => {
    const start = startedAt ? new Date(startedAt).getTime() : now;
    if (lastSeenAt && now < new Date(lastSeenAt).getTime() - DAY) {
        return { active: false, daysLeft: 0, clockMovedBack: true, endsAt: new Date(start + days * DAY).toISOString() };
    }
    const end = start + days * DAY;
    const daysLeft = Math.max(0, Math.ceil((end - now) / DAY));
    return { active: now < end, daysLeft, clockMovedBack: false, endsAt: new Date(end).toISOString() };
};

/** Short code that identifies this computer, for keys locked to one machine. */
export const machineIdFrom = ({ hostname = '', macs = [], platform = '' }) => {
    const mac = [...macs].filter((m) => m && m !== '00:00:00:00:00:00').sort()[0] || '';
    return crypto.createHash('sha256').update(`${platform}|${hostname}|${mac}`).digest('hex').slice(0, 16).toUpperCase();
};
