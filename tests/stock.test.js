import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isExpired, expiresSoon, addBatch, allocateFefo, restockBatches, sellableQuantity } from '../src/lib/stock.js';

const today = new Date('2026-12-27');

test('a batch is sellable through the end of its expiry month', () => {
    assert.equal(isExpired('2026-12', today), false);
    assert.equal(isExpired('2026-11', today), true);
});

test('expiring soon looks three months ahead', () => {
    assert.equal(expiresSoon('2027-02', 3, today), true);
    assert.equal(expiresSoon('2027-04', 3, today), false);
    assert.equal(expiresSoon('2026-10', 3, today), false);
});

test('earliest expiry is sold first and expired stock is skipped', () => {
    const batches = [
        { batchNo: 'B3', expiry: '2027-09', quantity: 10, cost: 5 },
        { batchNo: 'B1', expiry: '2026-10', quantity: 4, cost: 5 },
        { batchNo: 'B2', expiry: '2027-01', quantity: 3, cost: 5 },
    ];
    const res = allocateFefo(batches, 5, today);
    assert.deepEqual(res.allocations.map((a) => [a.batchNo, a.quantity]), [['B2', 3], ['B3', 2]]);
    assert.equal(res.remaining, 0);
    assert.equal(res.batches.find((b) => b.batchNo === 'B3').quantity, 8);
    assert.equal(res.batches.find((b) => b.batchNo === 'B1').quantity, 4, 'expired batch untouched');
});

test('restocking puts units back in the same batch', () => {
    const { batches, allocations } = allocateFefo([{ batchNo: 'A', expiry: '2027-05', quantity: 2, cost: 1 }], 2, today);
    assert.equal(batches.length, 0);
    const back = restockBatches(batches, allocations);
    assert.equal(back[0].quantity, 2);
});

test('adding the same batch twice merges it', () => {
    const b = addBatch(addBatch([], { batchNo: 'X', expiry: '2027-01', quantity: 5, cost: 10 }), { batchNo: 'X', expiry: '2027-01', quantity: 5, cost: 20 });
    assert.equal(b.length, 1);
    assert.equal(b[0].quantity, 10);
    assert.equal(b[0].cost, 15);
});

test('sellable quantity leaves out expired batches', () => {
    const v = { quantity: 12, batches: [{ batchNo: 'old', expiry: '2026-06', quantity: 4 }, { batchNo: 'new', expiry: '2027-06', quantity: 6 }] };
    assert.equal(sellableQuantity(v, today), 8, '4 expired out of 12 (2 never batched)');
});
