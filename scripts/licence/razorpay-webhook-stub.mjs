// STUB, not wired up. Shows how a paid Razorpay order turns into a licence key.
// Deploy something like this on a small server (or serverless function) that you control.
// It never runs inside the desktop app. See docs/licensing.md.
import crypto from 'node:crypto';
import { signLicence } from '../../electron/licence-core.js';

/** Razorpay signs each webhook body with your webhook secret (header X-Razorpay-Signature). */
export const isGenuineRazorpayEvent = (rawBody, signatureHeader, webhookSecret) => {
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected); const b = Buffer.from(String(signatureHeader || ''));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * Handle `payment.captured` (or `order.paid`). Expects you to put the shop name, buyer email and
 * plan in the order's `notes` when you create the Razorpay order on your website.
 * Returns the key; sending it by email is left to you (TODO).
 */
export const handlePaidEvent = (event, privateKeyPem) => {
    const payment = event?.payload?.payment?.entity;
    if (!payment || payment.status !== 'captured') return null;
    const notes = payment.notes || {};
    const days = notes.plan === 'lifetime' ? null : 365;
    const today = new Date();
    return signLicence({
        id: payment.id,
        name: notes.shop_name || payment.email || 'RetailOS customer',
        plan: notes.plan || 'yearly',
        issuedAt: today.toISOString().slice(0, 10),
        expiresAt: days ? new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10) : null,
        machine: notes.device_code || null,
    }, privateKeyPem);
    // TODO: email the key to payment.email and store it against the payment id.
};
