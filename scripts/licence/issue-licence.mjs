#!/usr/bin/env node
// Issue a licence key for a customer:
//   node scripts/licence/issue-licence.mjs --name "Sharma Stores" --plan yearly --days 365 [--machine ABCD1234EF567890] [--id L-0007]
// --plan lifetime with no --days makes a key that never ends.
// --machine locks the key to one computer (the device code shown in Settings > Licence).
import fs from 'node:fs';
import path from 'node:path';
import { signLicence } from '../../electron/licence-core.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? true : all[i + 1]]);
    return acc;
}, []));
if (!args.name) { console.error('Missing --name "Shop name"'); process.exit(1); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const priv = fs.readFileSync(args.key || path.join(root, 'licence-keys', 'private.pem'), 'utf8');
const today = new Date();
const days = args.days ? Number(args.days) : null;
const payload = {
    id: args.id || `L-${Date.now().toString(36).toUpperCase()}`,
    name: String(args.name),
    plan: args.plan || (days ? 'yearly' : 'lifetime'),
    issuedAt: today.toISOString().slice(0, 10),
    expiresAt: days ? new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10) : null,
    machine: args.machine ? String(args.machine).toUpperCase() : null,
};
console.log(signLicence(payload, priv));
