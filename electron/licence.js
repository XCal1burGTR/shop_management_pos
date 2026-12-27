// Main-process licence service: trial clock, activation, status for the renderer.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { verifyLicence, trialStatus, machineIdFrom, TRIAL_DAYS } from './licence-core.js';
import { LICENCE_PUBLIC_KEY_PEM } from './licence-public-key.js';

const readMarker = (file) => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};

export const getMachineId = () => {
    const macs = Object.values(os.networkInterfaces()).flat()
        .filter((n) => n && !n.internal && n.mac).map((n) => n.mac);
    return machineIdFrom({ hostname: os.hostname(), macs, platform: process.platform });
};

/**
 * @param {object} kv   { get(key), set(key, value) } backed by the app's data store
 * @param {string} markerDir  a second place to remember the trial start (the user's app-data folder)
 */
export const createLicenceService = (kv, markerDir) => {
    const markerFile = path.join(markerDir, '.rt-trial.json');
    const machineId = getMachineId();

    const trialStart = () => {
        const fromStore = kv.get('trialStartedAt');
        const fromMarker = readMarker(markerFile)?.startedAt;
        const known = [fromStore, fromMarker].filter(Boolean).map((d) => new Date(d).getTime()).filter((n) => !Number.isNaN(n));
        const start = known.length ? new Date(Math.min(...known)).toISOString() : new Date().toISOString();
        if (fromStore !== start) kv.set('trialStartedAt', start);
        if (fromMarker !== start) {
            try { fs.mkdirSync(markerDir, { recursive: true }); fs.writeFileSync(markerFile, JSON.stringify({ startedAt: start })); } catch { /* best effort */ }
        }
        return start;
    };

    const status = () => {
        const now = Date.now();
        const lastSeenAt = kv.get('licenceLastSeenAt');
        const trial = trialStatus({ startedAt: trialStart(), lastSeenAt, now, days: TRIAL_DAYS });
        if (!lastSeenAt || new Date(lastSeenAt).getTime() < now) kv.set('licenceLastSeenAt', new Date(now).toISOString());

        const key = kv.get('licenceKey');
        const base = { machineId, keyConfigured: Boolean(LICENCE_PUBLIC_KEY_PEM), trialDays: TRIAL_DAYS, trial };
        if (key) {
            const res = verifyLicence(key, LICENCE_PUBLIC_KEY_PEM, { now, machineId });
            if (res.ok) return { ...base, state: 'licensed', licence: res.licence, canBill: true };
            if (!trial.active) return { ...base, state: res.expired ? 'expired' : 'invalid', reason: res.reason, licence: res.licence || null, canBill: false };
            return { ...base, state: 'trial', reason: res.reason, canBill: true };
        }
        if (trial.active) return { ...base, state: 'trial', canBill: true };
        return {
            ...base, state: 'expired', canBill: false,
            reason: trial.clockMovedBack
                ? 'The computer’s date looks wrong (it’s earlier than the last time the app ran). Fix the date, or activate a licence.'
                : `Your ${TRIAL_DAYS}-day trial has ended. Activate a licence to keep billing. Your data is safe.`,
        };
    };

    const activate = (rawKey) => {
        const res = verifyLicence(rawKey, LICENCE_PUBLIC_KEY_PEM, { now: Date.now(), machineId });
        if (!res.ok) return { ok: false, reason: res.reason, status: status() };
        kv.set('licenceKey', String(rawKey).trim().replaceAll(/\s+/g, ''));
        return { ok: true, status: status() };
    };

    const deactivate = () => { kv.set('licenceKey', null); return status(); };

    return { status, activate, deactivate, machineId };
};
