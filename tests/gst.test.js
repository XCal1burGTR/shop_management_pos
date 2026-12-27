import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeInvoice, gstinError, hsnError, stateCodeFromGstin, round2 } from '../src/lib/gst.js';

const item = (price, quantity, gstRate, extra = {}) => ({ price, quantity, gstRate, ...extra });

test('tax-exclusive: GST added on top, split CGST/SGST intra-state', () => {
    const inv = computeInvoice({ items: [item(100, 2, 18)], sellerStateCode: '21' });
    assert.equal(inv.totals.taxableValue, 200);
    assert.equal(inv.totals.cgst, 18);
    assert.equal(inv.totals.sgst, 18);
    assert.equal(inv.totals.igst, 0);
    assert.equal(inv.totals.grandTotal, 236);
    assert.equal(inv.documentTitle, 'TAX INVOICE');
});

test('discount comes off before tax, so GST is on the reduced value', () => {
    const inv = computeInvoice({ items: [item(100, 1, 18)], discount: { type: 'percent', value: 10 }, sellerStateCode: '21' });
    assert.equal(inv.totals.taxableValue, 90);
    assert.equal(inv.totals.totalTax, 16.2);
    assert.equal(inv.totals.total, 106.2);
    assert.equal(inv.totals.grandTotal, 106);
    assert.equal(inv.totals.roundOff, -0.2);
});

test('flat discount takes exactly that many rupees off the customer total', () => {
    const inv = computeInvoice({ items: [item(100, 1, 18), item(50, 2, 5)], discount: { type: 'flat', value: 23 }, sellerStateCode: '21', roundOff: false });
    assert.equal(inv.totals.preDiscountTotal, 223);
    assert.ok(Math.abs(inv.totals.total - 200) <= 0.02, `total ${inv.totals.total}`);
});

test('flat discount larger than the bill is capped at the bill', () => {
    const inv = computeInvoice({ items: [item(10, 1, 0)], discount: { type: 'flat', value: 500 } });
    assert.equal(inv.totals.grandTotal, 0);
});

test('tax-inclusive (MRP) price backs GST out of the price', () => {
    const inv = computeInvoice({ items: [item(118, 1, 18)], pricesIncludeGst: true, sellerStateCode: '21' });
    assert.equal(inv.totals.taxableValue, 100);
    assert.equal(inv.totals.totalTax, 18);
    assert.equal(inv.totals.grandTotal, 118);
});

test('inter-state place of supply uses IGST', () => {
    const inv = computeInvoice({ items: [item(100, 1, 12)], sellerStateCode: '21', placeOfSupply: '29' });
    assert.equal(inv.interState, true);
    assert.equal(inv.totals.igst, 12);
    assert.equal(inv.totals.cgst + inv.totals.sgst, 0);
    assert.equal(inv.lines[0].igstRate, 12);
});

test('composition scheme: bill of supply, no tax', () => {
    const inv = computeInvoice({ items: [item(100, 3, 18)], scheme: 'composition', sellerStateCode: '21' });
    assert.equal(inv.documentTitle, 'BILL OF SUPPLY');
    assert.equal(inv.totals.totalTax, 0);
    assert.equal(inv.totals.grandTotal, 300);
});

test('odd paise split keeps CGST + SGST equal to the line tax', () => {
    const inv = computeInvoice({ items: [item(10.03, 1, 5)], sellerStateCode: '21', roundOff: false });
    const l = inv.lines[0];
    assert.equal(round2(l.cgst + l.sgst), round2(l.taxableValue * 0.05));
});

test('HSN summary groups by HSN and rate', () => {
    const inv = computeInvoice({ items: [item(10, 1, 5, { hsnCode: '1006' }), item(20, 1, 5, { hsnCode: '1006' }), item(5, 1, 18, { hsnCode: '3401' })], sellerStateCode: '21' });
    assert.equal(inv.hsnSummary.length, 2);
    assert.equal(inv.hsnSummary.find((r) => r.hsnCode === '1006').taxableValue, 30);
});

test('GSTIN validation checks shape, state and check digit', () => {
    assert.equal(gstinError('27AAPFU0939F1ZV'), '');
    assert.notEqual(gstinError('27AAPFU0939F1ZX'), '');
    assert.notEqual(gstinError('99AAPFU0939F1ZV'), '');
    assert.notEqual(gstinError('ABC'), '');
    assert.equal(stateCodeFromGstin('27AAPFU0939F1ZV'), '27');
});

test('HSN validation: digits, 4/6/8 long, empty allowed', () => {
    assert.equal(hsnError(''), '');
    assert.equal(hsnError('1006'), '');
    assert.equal(hsnError('998413'), '');
    assert.notEqual(hsnError('AR'), '');
    assert.notEqual(hsnError('12345'), '');
});
