import { useEffect, useRef } from 'react';

/**
 * Find the product + variant whose barcode (exact) or code/SKU (any case) matches.
 * Returns { product, variantName, variant } or null.
 */
export const findByCode = (inventory, raw) => {
    const code = String(raw || '').trim();
    if (!code) return null;
    const lower = code.toLowerCase();
    let skuMatch = null;
    for (const product of inventory) {
        if (product.isbn && product.isbn === code.toUpperCase()) {
            const [variantName, variant] = Object.entries(product.variants || {})[0] || [];
            if (variant) return { product, variantName, variant };
        }
        for (const [variantName, variant] of Object.entries(product.variants || {})) {
            if (typeof variant !== 'object') continue;
            if (variant.barcode && variant.barcode === code) return { product, variantName, variant };
            if (!skuMatch && variant.code && variant.code.toLowerCase() === lower) skuMatch = { product, variantName, variant };
        }
    }
    return skuMatch;
};

/**
 * USB/Bluetooth barcode scanners type the code very fast and press Enter.
 * This catches that when the cursor isn't in a text box, so a scan works from anywhere
 * on the billing screen. Typing by hand is too slow to trigger it.
 */
export const useBarcodeScanner = (onScan, { enabled = true, minLength = 4, maxGapMs = 50 } = {}) => {
    const buf = useRef({ chars: '', last: 0 });
    const cb = useRef(onScan);
    cb.current = onScan;

    useEffect(() => {
        if (!enabled) return undefined;
        const onKey = (e) => {
            const el = document.activeElement;
            const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
            if (typing || e.ctrlKey || e.altKey || e.metaKey) return;
            const now = performance.now();
            if (now - buf.current.last > maxGapMs * 4) buf.current.chars = '';
            buf.current.last = now;
            if (e.key === 'Enter') {
                const code = buf.current.chars;
                buf.current.chars = '';
                if (code.length >= minLength) { e.preventDefault(); cb.current(code); }
                return;
            }
            if (e.key.length === 1) buf.current.chars += e.key;
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [enabled, minLength, maxGapMs]);
};
