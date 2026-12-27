// Pure GST maths for RetailOS. No React, no Electron: safe to unit test with `node --test`.
//
// Rules this module follows (India GST):
// - A discount shown on the invoice reduces the taxable value, so GST is worked out
//   AFTER the discount, never before it.
// - Prices can be entered tax-exclusive (GST added on top) or tax-inclusive (MRP style,
//   GST already inside the price and backed out).
// - Intra-state supply splits tax into CGST + SGST; inter-state supply uses IGST.
//   Place of supply decides which: buyer's state (from their GSTIN or chosen state),
//   otherwise the shop's own state.
// - Composition dealers can't collect GST: they issue a Bill of Supply with no tax lines.
// - Money is rounded to paise per line, and the grand total is rounded to the rupee with a
//   visible round-off line.

export const GST_SCHEME = Object.freeze({ REGULAR: 'regular', COMPOSITION: 'composition', NONE: 'none' });

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const INDIAN_STATES = Object.freeze({
    '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
    '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
    '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
    '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
    '97': 'Other Territory',
});

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Returns an error message, or '' when the GSTIN is valid (shape + check digit). */
export const gstinError = (raw) => {
    const gstin = String(raw || '').trim().toUpperCase();
    if (!gstin) return 'Enter a GSTIN.';
    if (gstin.length !== 15) return 'A GSTIN has 15 characters.';
    if (!GSTIN_SHAPE.test(gstin)) return 'This doesn’t look like a GSTIN. Check for typos.';
    if (!INDIAN_STATES[gstin.slice(0, 2)]) return 'The first two digits must be a valid state code.';
    let sum = 0;
    for (let i = 0; i < 14; i++) {
        const v = GSTIN_CHARS.indexOf(gstin[i]) * (i % 2 === 0 ? 1 : 2);
        sum += Math.floor(v / 36) + (v % 36);
    }
    const check = GSTIN_CHARS[(36 - (sum % 36)) % 36];
    if (check !== gstin[14]) return 'The last character doesn’t match. Check the GSTIN for typos.';
    return '';
};

export const isValidGstin = (gstin) => gstinError(gstin) === '';

export const stateCodeFromGstin = (gstin) => {
    const code = String(gstin || '').trim().slice(0, 2);
    return INDIAN_STATES[code] ? code : '';
};

/** HSN (goods) and SAC (services) codes are 4, 6 or 8 digits. Empty is allowed (returns ''). */
export const hsnError = (raw) => {
    const code = String(raw || '').trim();
    if (!code) return '';
    if (!/^\d+$/.test(code)) return 'HSN/SAC codes are digits only.';
    if (![4, 6, 8].includes(code.length)) return 'HSN/SAC codes are 4, 6 or 8 digits.';
    return '';
};

export const isValidHsn = (code) => hsnError(code) === '';

/**
 * Work out a full invoice.
 * @param {object}  p
 * @param {Array}   p.items  [{ price, quantity, gstRate, hsnCode?, ...anything }]
 * @param {object}  [p.discount] { type: 'percent'|'flat'|'amount', value }  ('amount' = 'flat')
 *                    percent: % off every line. flat: rupees off what the customer pays.
 *                    Either way the taxable value drops and GST is recomputed on it.
 * @param {boolean} [p.pricesIncludeGst=false] true = prices are MRP-style, tax inside.
 * @param {string}  [p.scheme='regular'] 'regular' | 'composition' | 'none' (not registered: plain bill)
 * @param {string}  [p.sellerStateCode] two-digit state code of the shop
 * @param {string}  [p.placeOfSupply] two-digit state code of the buyer; defaults to seller
 * @param {boolean} [p.roundOff=true] round the grand total to the rupee
 */
export const computeInvoice = ({
    items = [],
    discount = null,
    pricesIncludeGst = false,
    scheme = GST_SCHEME.REGULAR,
    sellerStateCode = '',
    placeOfSupply = '',
    roundOff = true,
} = {}) => {
    const isComposition = scheme === GST_SCHEME.COMPOSITION;
    const isNone = scheme === GST_SCHEME.NONE;
    const noTax = isComposition || isNone;
    const pos = placeOfSupply || sellerStateCode || '';
    const interState = !noTax && Boolean(sellerStateCode && pos && sellerStateCode !== pos);

    // 1. Value of each line before any discount.
    const base = items.map((item) => {
        const quantity = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        const rate = noTax ? 0 : Math.max(0, Number(item.gstRate) || 0);
        const gross = price * quantity; // what the price list says for this line
        const taxable = noTax || !pricesIncludeGst ? gross : gross / (1 + rate / 100);
        const customerValue = taxable * (1 + rate / 100);
        return { item, quantity, price, rate, gross, taxable, customerValue };
    });

    const preDiscountTotal = base.reduce((s, l) => s + l.customerValue, 0);

    // 2. Discount as one factor applied to every line's taxable value.
    let factor = 1;
    const dValue = Math.max(0, Number(discount?.value) || 0);
    if (dValue > 0 && preDiscountTotal > 0) {
        if (discount.type === 'flat' || discount.type === 'amount') factor = 1 - Math.min(dValue, preDiscountTotal) / preDiscountTotal;
        else factor = 1 - Math.min(dValue, 100) / 100;
    }

    // 3. Per-line tax, rounded to paise.
    const lines = base.map((l) => {
        const taxableValue = round2(l.taxable * factor);
        const tax = round2((taxableValue * l.rate) / 100);
        const igst = interState ? tax : 0;
        const cgst = interState ? 0 : round2(tax / 2);
        const sgst = interState ? 0 : round2(tax - cgst);
        return {
            ...l.item,
            quantity: l.quantity,
            price: l.price,
            gstRate: l.rate,
            grossAmount: round2(l.gross),
            lineDiscount: round2(l.customerValue - (taxableValue + tax)),
            taxableValue,
            cgstRate: interState ? 0 : l.rate / 2,
            sgstRate: interState ? 0 : l.rate / 2,
            igstRate: interState ? l.rate : 0,
            cgst, sgst, igst,
            totalTax: round2(cgst + sgst + igst),
            lineTotal: round2(taxableValue + cgst + sgst + igst),
        };
    });

    const sum = (k) => round2(lines.reduce((s, l) => s + l[k], 0));
    const taxableValue = sum('taxableValue');
    const cgst = sum('cgst');
    const sgst = sum('sgst');
    const igst = sum('igst');
    const totalTax = round2(cgst + sgst + igst);
    const total = round2(taxableValue + totalTax);
    const grandTotal = roundOff ? Math.round(total) : total;

    // HSN/rate summary, as printed at the foot of GST invoices.
    const summaryMap = new Map();
    for (const l of lines) {
        const key = `${l.hsnCode || ''}|${l.gstRate}`;
        const row = summaryMap.get(key) || { hsnCode: l.hsnCode || '', gstRate: l.gstRate, taxableValue: 0, cgst: 0, sgst: 0, igst: 0 };
        row.taxableValue = round2(row.taxableValue + l.taxableValue);
        row.cgst = round2(row.cgst + l.cgst);
        row.sgst = round2(row.sgst + l.sgst);
        row.igst = round2(row.igst + l.igst);
        summaryMap.set(key, row);
    }

    return {
        scheme: isComposition ? GST_SCHEME.COMPOSITION : (isNone ? GST_SCHEME.NONE : GST_SCHEME.REGULAR),
        documentTitle: isComposition ? 'BILL OF SUPPLY' : (isNone ? 'BILL' : 'TAX INVOICE'),
        pricesIncludeGst: Boolean(pricesIncludeGst) && !noTax,
        sellerStateCode: sellerStateCode || '',
        placeOfSupply: pos,
        interState,
        lines,
        hsnSummary: isNone ? [] : [...summaryMap.values()],
        totals: {
            preDiscountTotal: round2(preDiscountTotal),
            discountAmount: round2(Math.max(0, preDiscountTotal - total)),
            taxableValue, cgst, sgst, igst, totalTax, total,
            roundOff: round2(grandTotal - total),
            grandTotal,
        },
    };
};
