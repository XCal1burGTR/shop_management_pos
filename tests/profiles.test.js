import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFeatures, featuresForProfile, PROFILES, FEATURES, isDecimalUnit } from '../src/lib/profiles.js';

test('every profile only names known modules', () => {
    for (const p of Object.values(PROFILES)) for (const f of p.features) assert.ok(FEATURES[f], f);
});

test('medicine turns on batches and Schedule H, general does not', () => {
    assert.equal(featuresForProfile('medicine').batchExpiry, true);
    assert.equal(featuresForProfile('medicine').scheduleH, true);
    assert.equal(featuresForProfile('general').batchExpiry, false);
});

test('shops with no type keep the old mobile and recharge behaviour', () => {
    const f = getFeatures({});
    assert.equal(f.recharge, true);
    assert.equal(f.serials, true);
});

test('overrides in settings win over the profile', () => {
    assert.equal(getFeatures({ storeType: 'general', features: { customers: false, barcodeFirst: true } }).customers, false);
    assert.equal(getFeatures({ storeType: 'general', features: { barcodeFirst: true } }).barcodeFirst, true);
});

test('weight and volume units allow decimals', () => {
    assert.equal(isDecimalUnit('kg'), true);
    assert.equal(isDecimalUnit('pcs'), false);
});
