import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summariseSales, orderTax, orderCost } from '../src/lib/profit.js';

const gstBill = { finalTotal: 118, gst: { totals: { taxableValue: 100, totalTax: 18, grandTotal: 118 } }, items: [{ quantity: 1, costAtSale: 70 }] };

test('profit leaves out the GST collected', () => {
    const s = summariseSales([gstBill]);
    assert.equal(s.revenue, 118);
    assert.equal(s.tax, 18);
    assert.equal(s.netSales, 100);
    assert.equal(s.profit, 30); // the old formula gave 48
    assert.equal(Math.round(s.margin), 30);
});

test('bills made before the GST module use totalGst', () => {
    const legacy = { finalTotal: 105, totalGst: 5, items: [{ quantity: 2, costAtSale: 40 }] };
    assert.equal(orderTax(legacy), 5);
    assert.equal(summariseSales([legacy]).profit, 20);
});

test('a credit note takes back its sales, tax and cost', () => {
    const credit = { finalTotal: -118, gst: { totals: { totalTax: -18 } }, items: [{ quantity: -1, costAtSale: 70 }] };
    assert.equal(orderCost(credit), -70);
    const s = summariseSales([gstBill, credit]);
    assert.equal(s.netSales, 0);
    assert.equal(s.profit, 0);
    assert.equal(s.margin, null);
});

test('round-off stays in net sales', () => {
    const bill = { finalTotal: 25, gst: { totals: { totalTax: 2.64, roundOff: 0.36 } }, items: [{ quantity: 1, costAtSale: 13.2 }] };
    assert.equal(summariseSales([bill]).profit, 9.16);
});

test('no cost prices means no profit figure', () => {
    const s = summariseSales([{ finalTotal: 50, totalGst: 0, items: [{ quantity: 1 }] }]);
    assert.equal(s.hasCost, false);
    assert.equal(s.profit, null);
    assert.equal(s.margin, null);
});

test('services and composition bills with no GST', () => {
    const s = summariseSales([{ finalTotal: 200, gst: { totals: { totalTax: 0 } }, items: [{ quantity: 1, costAtSale: 150 }] }]);
    assert.equal(s.profit, 50);
});
