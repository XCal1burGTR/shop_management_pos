// Batch / expiry stock helpers (medical stores). Pure functions, unit tested.
// A batch: { batchNo, expiry: 'YYYY-MM', quantity, cost }. Medicines expire at the END of the
// printed month, so a batch marked 2027-03 can still be sold on 31 March 2027.

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const isExpired = (expiry, today = new Date()) => Boolean(expiry) && expiry < monthKey(today);

/** Expires within `months` months (including this month), but not yet expired. */
export const expiresSoon = (expiry, months = 3, today = new Date()) => {
    if (!expiry || isExpired(expiry, today)) return false;
    const limit = new Date(today.getFullYear(), today.getMonth() + months - 1, 1);
    return expiry <= monthKey(limit);
};

export const addBatch = (batches = [], { batchNo, expiry, quantity, cost = 0 }) => {
    const qty = Number(quantity) || 0;
    if (!batchNo || qty <= 0) return batches;
    const list = batches.map((b) => ({ ...b }));
    const same = list.find((b) => b.batchNo === batchNo && b.expiry === (expiry || ''));
    if (same) {
        const total = same.quantity + qty;
        same.cost = total > 0 ? (same.quantity * (same.cost || 0) + qty * cost) / total : cost;
        same.quantity = total;
    } else {
        list.push({ batchNo, expiry: expiry || '', quantity: qty, cost });
    }
    return list;
};

/** Units that can be sold today: in-date batch stock, plus any stock that was never put in a batch. */
export const sellableQuantity = (variant, today = new Date()) => {
    const total = Number(variant?.quantity) || 0;
    const batches = variant?.batches || [];
    if (!batches.length) return total;
    const expired = batches.filter((b) => isExpired(b.expiry, today)).reduce((s, b) => s + b.quantity, 0);
    // stock never put in a batch counts as sellable
    return Math.max(0, total - expired);
};

/** Take `qty` from in-date batches, earliest expiry first (FEFO). */
export const allocateFefo = (batches = [], qty, today = new Date()) => {
    let remaining = Number(qty) || 0;
    const list = batches.map((b) => ({ ...b }));
    const order = list
        .map((b, i) => ({ b, i }))
        .filter(({ b }) => b.quantity > 0 && !isExpired(b.expiry, today))
        .sort((x, y) => (x.b.expiry || '9999').localeCompare(y.b.expiry || '9999'));
    const allocations = [];
    for (const { b } of order) {
        if (remaining <= 0) break;
        const take = Math.min(b.quantity, remaining);
        b.quantity = Math.round((b.quantity - take) * 1000) / 1000;
        remaining = Math.round((remaining - take) * 1000) / 1000;
        allocations.push({ batchNo: b.batchNo, expiry: b.expiry, quantity: take });
    }
    return { batches: list.filter((b) => b.quantity > 0), allocations, remaining };
};

/** Put allocated units back (cancelled bill or a return). */
export const restockBatches = (batches = [], allocations = []) =>
    allocations.reduce((list, a) => addBatch(list, { batchNo: a.batchNo, expiry: a.expiry, quantity: a.quantity, cost: list.find((b) => b.batchNo === a.batchNo)?.cost || 0 }), batches);

/** In-stock batches that have expired or expire within `months` months, earliest first. */
export const expiryRows = (inventory, months = 3) => {
    const rows = [];
    for (const p of inventory) {
        for (const [vName, v] of Object.entries(p.variants || {})) {
            for (const b of v?.batches || []) {
                if (b.quantity <= 0) continue;
                const expired = isExpired(b.expiry);
                if (!expired && !expiresSoon(b.expiry, months)) continue;
                rows.push({ product: p.name, variant: vName, ...b, expired });
            }
        }
    }
    return rows.sort((a, b) => (a.expiry || '').localeCompare(b.expiry || ''));
};
