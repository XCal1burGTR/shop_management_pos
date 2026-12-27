// Password hashing with scrypt (built into Node). Stored as: scrypt$16384$8$1$<salt b64>$<hash b64>
import crypto from 'node:crypto';

const N = 16384, R = 8, P = 1, KEYLEN = 64;

export const hashPassword = (password) => {
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(String(password), salt, KEYLEN, { N, r: R, p: P });
    return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
};

export const verifyPassword = (password, stored) => {
    if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return false;
    const [, n, r, p, saltB64, hashB64] = stored.split('$');
    try {
        const expected = Buffer.from(hashB64, 'base64');
        const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
        return crypto.timingSafeEqual(expected, actual);
    } catch {
        return false;
    }
};

export const isHashed = (v) => typeof v === 'string' && v.startsWith('scrypt$');
