// Turns a saved order into one shape that every receipt layout (A4, 80 mm, 58 mm) can print.
// New orders carry a full GST breakdown (order.gst). Orders saved before the GST fix don't,
// so they are shown with the numbers that were stored at the time, unchanged.
import { INDIAN_STATES, round2 } from './gst';

const money = (n) => round2(Number(n) || 0);

const splitName = (name = '') => {
    const base = name.split('(')[0].trim();
    const variant = name.includes('(') ? name.slice(name.indexOf('(') + 1).replace(/\).*$/, '') : null;
    return { baseName: base || name, variantPart: variant && variant !== 'Default' ? variant : null };
};

export const stateLabel = (code) => (code && INDIAN_STATES[code] ? `${INDIAN_STATES[code]} (${code})` : '');

export const toReceiptModel = (order) => {
    const dt = new Date(order.date);
    const valid = !Number.isNaN(dt.getTime());
    const base = {
        id: order.id,
        date: valid ? dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : String(order.date || ''),
        time: valid ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '',
        paymentMethod: order.paymentMethod || 'cash',
        tenderedAmount: order.tenderedAmount ?? null,
        changeGiven: order.changeGiven ?? null,
        buyer: order.buyer || null,
        cashier: order.cashier || null,
        status: order.status || 'completed',
    };

    const addMonths = (iso, m) => { const d = new Date(iso); d.setMonth(d.getMonth() + Number(m)); return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); };
    const decorate = (l) => ({
        ...l, ...splitName(l.name),
        warrantyUntil: Number(l.warrantyMonths) > 0 && valid ? addMonths(order.date, l.warrantyMonths) : null,
    });

    if (order.gst) {
        const t = order.gst.totals;
        const incl = Boolean(order.gst.pricesIncludeGst);
        const savings = money((order.items || []).reduce((sum, l) => {
            const mrp = Number(l.mrp);
            if (!mrp) return sum;
            const unit = incl ? Number(l.price) : Number(l.price) * (1 + (Number(l.gstRate) || 0) / 100);
            return sum + Math.max(0, (mrp - unit) * Math.abs(l.quantity));
        }, 0));
        return {
            ...base,
            legacy: false,
            title: order.gst.documentTitle || 'TAX INVOICE',
            isComposition: order.gst.scheme === 'composition',
            isUnregistered: order.gst.scheme === 'none',
            interState: Boolean(order.gst.interState),
            placeOfSupply: order.gst.placeOfSupply || '',
            pricesIncludeGst: Boolean(order.gst.pricesIncludeGst),
            lines: (order.items || []).map(decorate),
            savings: order.type === 'return' ? 0 : savings,
            isReturn: order.type === 'return',
            refOrderId: order.refOrderId || null,
            hsnSummary: order.gst.hsnSummary || [],
            totals: {
                taxableValue: money(t.taxableValue),
                cgst: money(t.cgst), sgst: money(t.sgst), igst: money(t.igst),
                totalTax: money(t.totalTax),
                discountAmount: money(t.discountAmount),
                roundOff: money(t.roundOff),
                grandTotal: money(t.grandTotal),
            },
        };
    }

    // Legacy order: GST was added on top and the discount taken after tax.
    const lines = (order.items || []).map((item) => {
        const taxableValue = money(item.price * item.quantity);
        const rate = Number.parseFloat(item.gstRate) || 0;
        const tax = money((taxableValue * rate) / 100);
        const cgst = money(tax / 2);
        return {
            ...item, ...splitName(item.name),
            gstRate: rate, taxableValue,
            cgstRate: rate / 2, sgstRate: rate / 2, igstRate: 0,
            cgst, sgst: money(tax - cgst), igst: 0, totalTax: tax,
            lineTotal: money(taxableValue + tax),
        };
    });
    const totalGst = money(order.totalGst);
    return {
        ...base,
        legacy: true,
        title: 'TAX INVOICE',
        isComposition: false,
        isUnregistered: false,
        interState: false,
        placeOfSupply: '',
        pricesIncludeGst: false,
        lines,
        hsnSummary: [],
        totals: {
            taxableValue: money(order.subtotal),
            cgst: money(totalGst / 2), sgst: money(totalGst - money(totalGst / 2)), igst: 0,
            totalTax: totalGst,
            discountAmount: money(order.discount?.amount),
            roundOff: 0,
            grandTotal: money(order.finalTotal),
        },
    };
};
