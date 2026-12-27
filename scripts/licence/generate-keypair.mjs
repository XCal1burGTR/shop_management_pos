#!/usr/bin/env node
// Run ONCE:  node scripts/licence/generate-keypair.mjs
// Makes your Ed25519 licence key pair.
//  - Private key -> licence-keys/private.pem   (keep secret, back it up, never commit)
//  - Public key  -> electron/licence-public-key.js (ships inside the app)
// If you lose the private key you can't issue keys that existing installs accept.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const keyDir = path.join(root, 'licence-keys');
const privFile = path.join(keyDir, 'private.pem');
if (fs.existsSync(privFile) && !process.argv.includes('--force')) {
    console.error(`A private key already exists at ${privFile}. Use --force only if you really mean to replace it.`);
    process.exit(1);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
fs.mkdirSync(keyDir, { recursive: true });
fs.writeFileSync(privFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const pub = publicKey.export({ type: 'spki', format: 'pem' }).trim();
const pubFile = path.join(root, 'electron', 'licence-public-key.js');
const src = fs.readFileSync(pubFile, 'utf8').replace(/export const LICENCE_PUBLIC_KEY_PEM = `[\s\S]*?`;/, `export const LICENCE_PUBLIC_KEY_PEM = \`${pub}\`;`);
fs.writeFileSync(pubFile, src);
console.log(`Private key: ${privFile}\nPublic key written to electron/licence-public-key.js. Rebuild the app.`);
