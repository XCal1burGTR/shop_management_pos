// The shop's GST set-up, as chosen in Settings -> GST. Pure functions, unit tested.
// Rates are per item in India, so the shop keeps a list of rates (slabs) and each product
// picks one. The rate on a bill is always read from this list at billing time, so editing a
// rate in Settings changes what new bills charge. Bills already made keep their own tax.

import { GST_SCHEME } from './gst.js';

/** Common slabs, offered as one-tap suggestions only. Nothing is added unless the shop picks it. */
export const SUGGESTED_RATES = Object.freeze([
    { name: 'Nil / exempt', rate: 0 },
    { name: 'GST 5%', rate: 5 },
    { name: 'GST 18%', rate: 18 },
    { name: 'GST 40%', rate: 40 },
    { name: 'GST 3% (gold, silver)', rate: 3 },
]);

const newId = () => `tr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Clean list of the shop's rates: [{ id, name, rate }]. */
export const getTaxRates = (settings) => (Array.isArray(settings?.taxRates) ? settings.taxRates : [])
    .filter((r) => r && r.id && Number.isFinite(Number(r.rate)))
    .map((r) => ({ id: String(r.id), name: String(r.name || '').trim() || `GST ${Number(r.rate)}%`, rate: Number(r.rate) }));

/**
 * How bills are made:
 *  'regular'     GST registered and at least one rate set: tax invoice with GST.
 *  'composition' composition scheme: bill of supply, no GST charged.
 *  'none'        not registered, or no rates set up yet: plain bill, no GST anywhere.
 */
export const gstMode = (settings) => {
    if (!settings?.gstEnabled) return GST_SCHEME.NONE;
    if (settings.gstScheme === GST_SCHEME.COMPOSITION) return GST_SCHEME.COMPOSITION;
    return getTaxRates(settings).length ? GST_SCHEME.REGULAR : GST_SCHEME.NONE;
};

/** True when products, the cart and bills should show GST fields. */
export const chargesGst = (settings) => gstMode(settings) === GST_SCHEME.REGULAR;

/** The configured rate a product or cart line points at, or null. Falls back to an equal percent. */
export const findTaxRate = (item, settings) => {
    const rates = getTaxRates(settings);
    if (item?.taxRateId) {
        const byId = rates.find((r) => r.id === item.taxRateId);
        if (byId) return byId;
    }
    if (item?.gstRate === undefined || item?.gstRate === null || item?.gstRate === '') return null;
    const pct = Number(item.gstRate);
    return rates.find((r) => r.rate === pct) || null;
};

/** GST percent to charge on an item right now. 0 when the shop doesn't charge GST. */
export const rateFor = (item, settings) => {
    if (!chargesGst(settings)) return 0;
    return findTaxRate(item, settings)?.rate ?? 0;
};

/** Problems with a rate list, by row index, plus a top message. Empty object = fine. */
export const validateTaxRates = (rates = []) => {
    const rows = {};
    const seen = new Map();
    rates.forEach((r, i) => {
        const errs = {};
        const raw = String(r.rate ?? '').trim();
        const n = Number(raw);
        if (!raw) errs.rate = 'Enter a percent.';
        else if (!Number.isFinite(n) || n < 0 || n > 100) errs.rate = 'Use a number from 0 to 100.';
        if (!String(r.name || '').trim()) errs.name = 'Give it a name, like GST 18%.';
        if (raw && Number.isFinite(n)) {
            if (seen.has(n)) errs.rate = `Same percent as row ${seen.get(n) + 1}.`;
            else seen.set(n, i);
        }
        if (Object.keys(errs).length) rows[i] = errs;
    });
    return Object.keys(rows).length ? { rows } : {};
};

export const makeTaxRate = (name = '', rate = '') => ({ id: newId(), name, rate });

/**
 * Settings saved before GST became configurable have no gstEnabled flag. Keep such shops billing
 * as before: GST on if they have a GSTIN or any taxed product, with the rates their products use.
 */
export const migrateTaxSettings = (settings, inventory = []) => {
    if (!settings || settings.gstEnabled !== undefined) return settings;
    const used = new Set();
    for (const p of inventory || []) {
        const variants = p?.variants && typeof p.variants === 'object' ? Object.values(p.variants) : [];
        for (const v of variants.length ? variants : [p]) {
            const n = Number(v?.gstRate ?? p?.gstRate);
            if (Number.isFinite(n) && n >= 0) used.add(n);
        }
    }
    const taxed = [...used].some((n) => n > 0);
    const gstEnabled = Boolean(settings.gstin) || taxed || settings.gstScheme === GST_SCHEME.COMPOSITION;
    const taxRates = [...used].sort((a, b) => a - b).map((n, i) => ({ id: `tr_mig${i}`, name: n === 0 ? 'Nil / exempt' : `GST ${n}%`, rate: n }));
    return { ...settings, gstEnabled, taxRates };
};
