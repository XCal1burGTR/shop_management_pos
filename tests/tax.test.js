import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gstMode, chargesGst, getTaxRates, findTaxRate, rateFor, validateTaxRates, migrateTaxSettings } from '../src/lib/tax.js';
import { computeInvoice } from '../src/lib/gst.js';

const rates = [{ id: 'a', name: 'GST 5%', rate: 5 }, { id: 'b', name: 'GST 18%', rate: 18 }];
const on = { gstEnabled: true, gstScheme: 'regular', taxRates: rates };

test('GST is off unless registered and at least one rate is set', () => {
    assert.equal(gstMode({}), 'none');
    assert.equal(gstMode({ gstEnabled: false, taxRates: rates }), 'none');
    assert.equal(gstMode({ gstEnabled: true, taxRates: [] }), 'none');
    assert.equal(gstMode(on), 'regular');
    assert.equal(gstMode({ ...on, gstScheme: 'composition' }), 'composition');
    assert.equal(chargesGst({ ...on, gstScheme: 'composition' }), false);
});

test('a product\'s rate is read from settings, by id first, then by equal percent', () => {
    assert.equal(findTaxRate({ taxRateId: 'b', gstRate: 5 }, on).rate, 18);
    assert.equal(findTaxRate({ gstRate: '5' }, on).id, 'a');
    assert.equal(findTaxRate({ gstRate: 12 }, on), null);
    assert.equal(findTaxRate({}, on), null);
});

test('editing a rate in settings changes what new bills charge', () => {
    const edited = { ...on, taxRates: [{ id: 'a', name: 'GST 5%', rate: 5 }, { id: 'b', name: 'Standard', rate: 40 }] };
    assert.equal(rateFor({ taxRateId: 'b', gstRate: 18 }, edited), 40);
});

test('no GST is charged when GST is off or the product has no matching rate', () => {
    assert.equal(rateFor({ taxRateId: 'b' }, { ...on, gstEnabled: false }), 0);
    assert.equal(rateFor({ gstRate: 12 }, on), 0);
});

test('a shop that is not registered gets a plain bill with no tax', () => {
    const inv = computeInvoice({ items: [{ price: 100, quantity: 1, gstRate: 18, hsnCode: '1006' }], scheme: 'none' });
    assert.equal(inv.documentTitle, 'BILL');
    assert.equal(inv.totals.totalTax, 0);
    assert.equal(inv.totals.grandTotal, 100);
    assert.deepEqual(inv.hsnSummary, []);
});

test('rate list validation: name, 0-100 percent, no duplicates', () => {
    assert.deepEqual(validateTaxRates([{ name: 'GST 5%', rate: '5' }, { name: 'Nil', rate: 0 }]), {});
    const r = validateTaxRates([{ name: '', rate: '' }, { name: 'x', rate: '120' }, { name: 'a', rate: 5 }, { name: 'b', rate: '5' }]);
    assert.ok(r.rows[0].name && r.rows[0].rate);
    assert.match(r.rows[1].rate, /0 to 100/);
    assert.match(r.rows[3].rate, /row 3/);
    assert.equal(r.rows[2], undefined);
});

test('getTaxRates drops broken rows and names unnamed ones', () => {
    assert.deepEqual(getTaxRates({ taxRates: [{ id: 'x', rate: 3 }, { name: 'bad' }, null] }), [{ id: 'x', name: 'GST 3%', rate: 3 }]);
});

test('old settings keep billing as before after the upgrade', () => {
    const inventory = [{ gstRate: 5, variants: { Default: { gstRate: 5 } } }, { variants: { A: { gstRate: 18 }, B: { gstRate: 0 } } }];
    const m = migrateTaxSettings({ storeName: 'X', gstin: '21AAAAA0000A1ZE' }, inventory);
    assert.equal(m.gstEnabled, true);
    assert.deepEqual(m.taxRates.map((r) => r.rate), [0, 5, 18]);
    assert.equal(gstMode(m), 'regular');
    const untaxed = migrateTaxSettings({ storeName: 'Y' }, [{ variants: { Default: { gstRate: 0 } } }]);
    assert.equal(untaxed.gstEnabled, false);
    const already = { gstEnabled: false, taxRates: [] };
    assert.equal(migrateTaxSettings(already, inventory), already);
});
