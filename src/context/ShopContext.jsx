import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import { hasIpc, invoke as ipcInvoke, send as ipcSend } from '../lib/ipc';
import { BRAND } from '../brand';
import { getFeatures } from '../lib/profiles';
import { addBatch, allocateFefo, restockBatches } from '../lib/stock';
import { computeInvoice, stateCodeFromGstin, GST_SCHEME } from '../lib/gst';
import { gstMode, rateFor, migrateTaxSettings } from '../lib/tax';

const ShopContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components -- hook/helper kept beside its provider
export const useShop = () => useContext(ShopContext);


const ipcRenderer = hasIpc ? { invoke: ipcInvoke, send: ipcSend } : null;

const calculateVariantTotals = (variants, fallbackCost = 0) => {
    const vals = Object.values(variants || {});
    if (vals.length === 0) return { totalQty: 0, avgCost: 0 };
    let totalVal = 0;
    let totalQty = 0;
    for (const v of vals) {
        const q = typeof v === 'number' ? v : (v.quantity || 0);
        const c = typeof v === 'number' ? fallbackCost : (v.avgCost || 0);
        totalVal += q * c;
        totalQty += q;
    }
    return { totalQty, avgCost: totalQty > 0 ? totalVal / totalQty : 0 };
};

const calculateNewAvgCost = (oldQty, oldCost, addQty, addCost) => {
    if (addQty <= 0) return oldCost;
    if (oldQty <= 0) return addCost;
    return ((oldQty * oldCost) + (addQty * addCost)) / (oldQty + addQty);
};

/** Which batches to put `qty` units back into, newest allocation last. */
const allocateBack = (allocations, qty) => {
    let left = qty;
    const out = [];
    for (const a of [...allocations].reverse()) {
        if (left <= 0) break;
        const take = Math.min(a.quantity, left);
        out.push({ ...a, quantity: take });
        left -= take;
    }
    return out;
};

export const ShopProvider = ({ children }) => {
    const [inventory, setInventory] = useState([]);
    const [stockLogs, setStockLogs] = useState([]); // Master Log of Purchases
    const [orders, setOrders] = useState([]); // Master Log of Add Sales
    const [cart, setCart] = useState([]);
    const [credits, setCredits] = useState([]);
    const [invoiceCounter, setInvoiceCounter] = useState(0);
    const [purchases, setPurchases] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [needsSetup, setNeedsSetup] = useState(false);
    const [settings, setSettings] = useState({
        storeName: '',
        address: '',
        phone: '',
        email: '',
        gstin: '',
        pan: '',
        logo: '', // Base64 string
        ownerName: '',
        ownerPhone: '',
        ownerEmail: '',
        footerMessage: 'Thank you for shopping with us!',
        softwareCredit: BRAND.billCredit, // line under the footer on bills; '' hides it
        // GST
        gstEnabled: false,               // GST registered? Off = plain bills, no GST anywhere
        taxRates: [],                    // [{ id, name, rate }]: the only source of GST rates
        gstScheme: GST_SCHEME.REGULAR,   // 'regular' | 'composition'
        stateCode: '',                   // shop's state, for place of supply
        pricesIncludeGst: false,         // true = MRP-style prices, tax inside
        roundOff: true,                  // round the grand total to the rupee
        // Printing
        receiptFormat: 'a4',             // 'a4' | '80mm' | '58mm'
        printMode: 'dialog',             // 'silent' | 'dialog' | 'pdf'
        printerName: '',                 // '' = Windows default printer
        printCopies: 1,
        autoPrint: true,                 // print as soon as a sale is saved
    });

    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const loadData = async () => {
            if (!ipcRenderer) return setIsLoading(false);

            const fetchSafe = async (key, fallback) => {
                try {
                    const data = await ipcRenderer.invoke('get-data', key);
                    return data ?? fallback;
                } catch {
                    return fallback;
                }
            };

            try {
                const [inv, set, stkl, ord, cred, cnt, pur, cust] = await Promise.all([
                    fetchSafe('inventory', []),
                    fetchSafe('settings', null),
                    fetchSafe('stockLogs', []),
                    fetchSafe('orders', []),
                    fetchSafe('credits', []),
                    fetchSafe('invoiceCounter', 0),
                    fetchSafe('purchases', []),
                    fetchSafe('customers', []),
                ]);
                if (Array.isArray(pur)) setPurchases(pur);
                if (Array.isArray(cust)) setCustomers(cust);
                // Brand-new install: no settings and no data yet -> show the welcome wizard.
                setNeedsSetup(!set && (!Array.isArray(inv) || inv.length === 0) && (!Array.isArray(ord) || ord.length === 0));

                if (Array.isArray(inv)) setInventory(inv);
                if (set) {
                    // Settings from before GST was configurable: keep billing as before
                    const migrated = migrateTaxSettings(set, Array.isArray(inv) ? inv : []);
                    if (migrated !== set && ipcRenderer) ipcRenderer.send('save-data', 'settings', migrated);
                    setSettings(prev => ({ ...prev, ...migrated }));
                }
                if (Array.isArray(stkl)) setStockLogs(stkl);
                setOrders(Array.isArray(ord) ? ord : []);
                if (Array.isArray(cred)) setCredits(cred);
                if (typeof cnt === 'number') setInvoiceCounter(cnt);
            } catch (err) {
                console.error("Critical: Failed to load data session:", err);
            } finally {
                setIsLoading(false);
            }
        };
        loadData();
    }, []);

    // ... (saveInventory) ...

    const saveOrders = (newOrders) => {
        setOrders(newOrders);
        if (ipcRenderer) {
            ipcRenderer.send('save-data', 'orders', newOrders);
        }
    };

    const saveCredits = (newCredits) => {
        setCredits(newCredits);
        if (ipcRenderer) ipcRenderer.send('save-data', 'credits', newCredits);
    };

    const savePurchases = (list) => { setPurchases(list); if (ipcRenderer) ipcRenderer.send('save-data', 'purchases', list); };
    const saveCustomers = (list) => { setCustomers(list); if (ipcRenderer) ipcRenderer.send('save-data', 'customers', list); };

    // Helper to save inventory
    const saveInventory = (newInventory) => {
        setInventory(newInventory);
        if (ipcRenderer) {
            ipcRenderer.send('save-data', 'inventory', newInventory);
        }
    };

    // Helper to save logs
    const saveStockLogs = (newLogs) => {
        setStockLogs(newLogs);
        if (ipcRenderer) {
            ipcRenderer.send('save-data', 'stockLogs', newLogs);
        }
    };

    // Helper to save invoice counter
    const saveInvoiceCounter = (n) => {
        setInvoiceCounter(n);
        if (ipcRenderer) {
            ipcRenderer.send('save-data', 'invoiceCounter', n);
        }
    };

    // Generate next invoice ID in DDMMYY-000001 format (never resets)
    const getNextInvoiceId = () => {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const yy = String(now.getFullYear()).slice(-2);
        const next = invoiceCounter + 1;
        saveInvoiceCounter(next);
        return `${dd}${mm}${yy}-${String(next).padStart(6, '0')}`;
    };

    // Helper to save settings
    const saveSettings = (newSettings) => {
        setSettings(newSettings);
        if (ipcRenderer) {
            ipcRenderer.send('save-data', 'settings', newSettings);
        }
    };

    // STOCK IN (Add Stock & Calculate Avg Cost)
    // STOCK IN (Add Stock & Calculate Avg Cost) - Handles Multiple Batches
    const addStock = (items) => {
        // Normalize to array
        const batch = Array.isArray(items) ? items : [items];
        const date = new Date().toISOString();
        const newLogs = [];

        // Calculate new inventory state based on CURRENT inventory
        // We use a functional approach to accumulate changes across the batch
        let currentInventory = [...inventory];

        batch.forEach(({ name, quantity, unitCost, sellingPrice, isVariablePrice = false, note = '' }) => {
            const existingProductIndex = currentInventory.findIndex(p => p.name.toLowerCase() === name.toLowerCase());

            if (existingProductIndex >= 0) {
                // Update Existing Product
                const item = currentInventory[existingProductIndex];

                // Variants Logic: Promote to Rich Object { quantity, avgCost }
                const currentVariants = item.variants || {};
                const variantKey = note || 'Default';

                // Handle backward compatibility (if variant was just a number)
                let oldVariantStats = currentVariants[variantKey];
                if (typeof oldVariantStats === 'number') {
                    oldVariantStats = { quantity: oldVariantStats, avgCost: item.avgCostPrice || 0 };
                } else if (!oldVariantStats) {
                    oldVariantStats = { quantity: 0, avgCost: 0 };
                }

                const oldVarQty = oldVariantStats.quantity;
                const oldVarCost = oldVariantStats.avgCost;

                // Calculate User's specific unit cost for this batch
                // If they provided a total cost, strict unit cost is total / qty.
                // If they left it blank, we might fallback or assume 0? 
                // Context: The UI calculates `unitCost` passed here as (Total / Qty) OR (Existing Avg).
                // So `unitCost` here is strictly the "Buying Price of this batch".

                let newVarAvgCost = oldVarCost;
                if (quantity > 0) {
                    newVarAvgCost = ((oldVarQty * oldVarCost) + (quantity * unitCost)) / (oldVarQty + quantity);
                }

                const newVariantQty = oldVarQty + quantity;

                // Update the Variant Map
                const updatedVariants = {
                    ...currentVariants,
                    [variantKey]: {
                        ...(typeof currentVariants[variantKey] === 'object' ? currentVariants[variantKey] : {}),
                        quantity: newVariantQty,
                        avgCost: newVarAvgCost
                    }
                };

                // Recalculate Global Weighted Average for the Master Product (for summary)
                // We can either simple-average the batch, or re-calculate total value of all variants
                // Strategy: Re-sum all variant values to get true master average
                let totalStockVal = 0;
                let totalStockQty = 0;

                Object.values(updatedVariants).forEach(v => {
                    const vQty = typeof v === 'number' ? v : v.quantity;
                    const vCost = typeof v === 'number' ? (item.avgCostPrice || 0) : v.avgCost;
                    totalStockVal += (vQty * vCost);
                    totalStockQty += vQty;
                });

                const masterAvgCost = totalStockQty > 0 ? (totalStockVal / totalStockQty) : 0;

                const updatedItem = {
                    ...item,
                    stock: totalStockQty, // Sync stock with sum of variants
                    avgCostPrice: masterAvgCost,
                    price: sellingPrice === undefined ? item.price : sellingPrice,
                    variants: updatedVariants
                };

                // Update the temporary inventory array strictly at the index
                currentInventory[existingProductIndex] = updatedItem;

            } else {
                // Create New Product
                const variantKey = note || 'Default';
                const initialVariants = {
                    [variantKey]: { quantity: quantity, avgCost: unitCost }
                };

                const newProduct = {
                    id: Date.now() + Math.random(),
                    name: name,
                    stock: quantity,
                    avgCostPrice: unitCost,
                    price: sellingPrice || 0,
                    gstRate: 0,
                    isVariablePrice: isVariablePrice,
                    variants: initialVariants
                };
                currentInventory.push(newProduct);
            }

            // Prepare Log
            newLogs.push({
                id: Date.now() + Math.random(),
                productName: name,
                quantity,
                unitCost,
                totalCost: quantity * unitCost,
                date,
                note
            });
        });

        // Commit all changes at once
        saveInventory(currentInventory);
        saveStockLogs([...newLogs, ...stockLogs]);
    };

    const addProduct = (product) => {
        // Initialize variants structure if provided as array of names or object
        let initialVariants = {};
        if (product.variants && Array.isArray(product.variants)) {
            // Convert ["Red", "Blue"] to { "Red": { quantity: 0, avgCost: 0 }, ... }
            product.variants.forEach(v => {
                initialVariants[v] = { quantity: 0, avgCost: 0 };
            });
        } else if (product.variants) {
            initialVariants = product.variants;
        }

        const newProduct = {
            ...product,
            id: Date.now(),
            avgCostPrice: 0,
            variants: initialVariants
        };
        const updatedInventory = [...inventory, newProduct];
        saveInventory(updatedInventory);
    };

    const deleteProduct = (id) => {
        const updatedInventory = inventory.filter(item => item.id !== id);
        saveInventory(updatedInventory);
    };

    const updateProduct = (id, updatedFields) => {
        const updatedInventory = inventory.map(item =>
            item.id === id ? { ...item, ...updatedFields } : item
        );
        saveInventory(updatedInventory);
    };

    const addToCart = (product) => {
        setCart(prev => {
            const existing = prev.find(item => item.id === product.id);
            if (existing) {
                return prev.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
            }
            return [...prev, { ...product, quantity: 1 }];
        });
    };

    const removeFromCart = (id) => {
        setCart(prev => prev.filter(item => item.id !== id));
    };

    const updateCartQuantity = (id, quantity) => {
        if (quantity < 1) {
            removeFromCart(id);
            return;
        }
        setCart(prev => prev.map(item => item.id === id ? { ...item, quantity } : item));
    };

    const updateCartPrice = (id, price) => {
        setCart(prev => prev.map(item => item.id === id ? { ...item, price: Number.parseFloat(price) || 0 } : item));
    };

    const clearCart = () => setCart([]);

    // UPSERT PRODUCT — create-or-update with optional stock-in (atomic, no stale-closure issue)
    const upsertProduct = ({ name, hsnCode = '', price = 0, gstRate = 0, isVariablePrice = false, minStockAlert = 5, quantity = 0, unitCost = 0, variantNote = '' }) => {
        const date = new Date().toISOString();
        let currentInventory = [...inventory];
        const existingIndex = currentInventory.findIndex(p => p.name.toLowerCase() === name.toLowerCase());

        if (existingIndex >= 0) {
            const item = currentInventory[existingIndex];
            let updatedItem = { ...item, hsnCode, gstRate, price: price === undefined ? item.price : price };

            if (quantity > 0) {
                const variantKey = variantNote || 'Default';
                const currentVariants = item.variants || {};
                let old = currentVariants[variantKey];
                if (typeof old === 'number') old = { quantity: old, avgCost: item.avgCostPrice || 0 };
                else if (!old) old = { quantity: 0, avgCost: 0 };

                const newAvgCost = calculateNewAvgCost(old.quantity, old.avgCost, quantity, unitCost);

                const updatedVariants = { ...currentVariants, [variantKey]: { ...old, quantity: old.quantity + quantity, avgCost: newAvgCost } };

                const { totalQty, avgCost } = calculateVariantTotals(updatedVariants, item.avgCostPrice);
                updatedItem = { ...updatedItem, stock: totalQty, variants: updatedVariants, avgCostPrice: avgCost };
            }
            currentInventory[existingIndex] = updatedItem;
        } else {
            const variantKey = variantNote || 'Default';
            currentInventory.push({
                id: Date.now(),
                name, hsnCode, stock: quantity, avgCostPrice: unitCost,
                price, gstRate, isVariablePrice,
                minStockAlert: isVariablePrice ? 0 : minStockAlert,
                variants: { [variantKey]: { quantity, avgCost: unitCost } }
            });
        }

        saveInventory(currentInventory);
        if (quantity > 0) {
            saveStockLogs([{
                id: Date.now() + Math.random(),
                productName: name, quantity, unitCost,
                totalCost: quantity * unitCost, date, note: variantNote
            }, ...stockLogs]);
        }
    };

    // SAVE PRODUCT WITH MULTIPLE VARIANTS — atomic batch create/update
    const saveProductWithVariants = ({ name, hsnCode = '', description = '', isVariablePrice = false, minStockAlert = 5, variantRows = [], productExtra = {} }) => {
        const date = new Date().toISOString();
        let currentInventory = [...inventory];
        const existingIndex = currentInventory.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
        const newLogs = [];

        if (existingIndex >= 0) {
            const item = currentInventory[existingIndex];
            const updatedVariants = item.variants ? { ...item.variants } : {};

            variantRows.forEach(row => {
                const vKey = row.name.trim() || 'Default';
                const qty = Number.parseFloat(row.quantity) || 0;
                const cost = Number.parseFloat(row.unitCost) || 0;
                const sp = Number.parseFloat(row.sellingPrice) || 0;
                const gr = Number.parseFloat(row.gstRate) || 0;
                const vCode = row.variantCode || '';
                const vColor = row.variantColor || '';
                const vDesc = row.variantDescription || '';
                const vMinStock = Number.parseInt(row.minStockAlert) || 5;

                let old = updatedVariants[vKey];
                if (typeof old === 'number') old = { quantity: old, avgCost: item.avgCostPrice || 0 };
                else if (!old) old = { quantity: 0, avgCost: 0 };

                const newAvgCost = calculateNewAvgCost(old.quantity || 0, old.avgCost || 0, qty, cost);

                updatedVariants[vKey] = { ...old, ...(row.extra || {}), quantity: (old.quantity || 0) + qty, avgCost: newAvgCost, price: sp, gstRate: gr, taxRateId: row.taxRateId || '', code: vCode, barcode: (row.barcode ?? old.barcode ?? '').trim(), color: vColor, description: vDesc, minStockAlert: vMinStock };
                if (row.batchNo && qty > 0) updatedVariants[vKey].batches = addBatch(old.batches, { batchNo: row.batchNo.trim(), expiry: row.expiry || '', quantity: qty, cost });

                if (qty > 0) {
                    newLogs.push({ id: Date.now() + Math.random(), productName: name, note: row.name.trim(), quantity: qty, unitCost: cost, totalCost: qty * cost, date });
                }
            });

            let totalStockVal = 0, totalStockQty = 0;
            Object.values(updatedVariants).forEach(v => {
                const q = typeof v === 'number' ? v : (v.quantity || 0);
                const c = typeof v === 'number' ? (item.avgCostPrice || 0) : (v.avgCost || 0);
                totalStockVal += q * c; totalStockQty += q;
            });
            const firstV = Object.values(updatedVariants)[0];
            const masterPrice = (typeof firstV === 'object' ? firstV.price : null) ?? item.price ?? 0;

            currentInventory[existingIndex] = {
                ...item, ...productExtra, hsnCode, description,
                variants: updatedVariants,
                stock: totalStockQty,
                avgCostPrice: totalStockQty > 0 ? totalStockVal / totalStockQty : 0,
                price: masterPrice,
            };
        } else {
            const productVariants = {};
            let totalQty = 0, totalVal = 0, firstPrice = 0, firstGst = 0;

            variantRows.forEach((row, i) => {
                const vKey = row.name.trim() || 'Default';
                const qty = Number.parseFloat(row.quantity) || 0;
                const cost = Number.parseFloat(row.unitCost) || 0;
                const sp = Number.parseFloat(row.sellingPrice) || 0;
                const gr = Number.parseFloat(row.gstRate) || 0;
                productVariants[vKey] = { ...(row.extra || {}), quantity: qty, avgCost: cost, price: sp, gstRate: gr, taxRateId: row.taxRateId || '', code: row.variantCode || '', barcode: (row.barcode || '').trim(), color: row.variantColor || '', description: row.variantDescription || '', minStockAlert: Number.parseInt(row.minStockAlert) || 5 };
                if (row.batchNo && qty > 0) productVariants[vKey].batches = addBatch([], { batchNo: row.batchNo.trim(), expiry: row.expiry || '', quantity: qty, cost });
                totalQty += qty; totalVal += qty * cost;
                if (i === 0) { firstPrice = sp; firstGst = gr; }
                if (qty > 0) {
                    newLogs.push({ id: Date.now() + Math.random(), productName: name, note: row.name.trim(), quantity: qty, unitCost: cost, totalCost: qty * cost, date });
                }
            });

            currentInventory.push({
                ...productExtra,
                id: Date.now(), name, hsnCode, description, isVariablePrice,
                minStockAlert: isVariablePrice ? 0 : (Number.parseInt(minStockAlert) || 5),
                stock: totalQty,
                avgCostPrice: totalQty > 0 ? totalVal / totalQty : 0,
                price: firstPrice, gstRate: firstGst,
                variants: productVariants,
            });
        }

        saveInventory(currentInventory);
        if (newLogs.length > 0) {
            saveStockLogs([...newLogs, ...stockLogs]);
        }
    };

    // EDIT PRODUCT FULL — update metadata + all variants (replaces variants, adds stock)
    const editProductFull = ({ id, name, hsnCode = '', description = '', isVariablePrice = false, minStockAlert = 5, variantRows = [], productExtra = {} }) => {
        // variantRows: [{ name, isNew, currentStock, avgCost, addQty, unitCost, sellingPrice, gstRate }]
        const date = new Date().toISOString();
        let currentInventory = [...inventory];
        const existingIndex = currentInventory.findIndex(p => p.id === id);
        if (existingIndex === -1) return;

        const item = currentInventory[existingIndex];
        const newVariants = {};
        const newLogs = [];

        variantRows.forEach(row => {
            const vKey = row.name.trim() || 'Default';
            const qty = Number.parseFloat(row.addQty) || 0;
            const cost = Number.parseFloat(row.unitCost) || 0;
            const sp = Number.parseFloat(row.sellingPrice) || 0;
            const gr = Number.parseFloat(row.gstRate) || 0;
            const existingVariant = row.isNew ? undefined : item.variants?.[row.name];

            let oldQty = 0, oldAvgCost = 0;
            if (!row.isNew) {
                const existingV = item.variants?.[row.name];
                if (existingV === undefined) {
                    oldQty = row.currentStock || 0;
                    oldAvgCost = row.avgCost || 0;
                } else {
                    oldQty = typeof existingV === 'number' ? existingV : (existingV.quantity || 0);
                    oldAvgCost = typeof existingV === 'number' ? (item.avgCostPrice || 0) : (existingV.avgCost || 0);
                }
            }

            const newAvgCost = calculateNewAvgCost(oldQty, oldAvgCost, qty, cost);

            newVariants[vKey] = { ...(typeof existingVariant === 'object' ? existingVariant : {}), ...(row.extra || {}), quantity: oldQty + qty, avgCost: newAvgCost, price: sp, gstRate: gr, taxRateId: row.taxRateId || '', code: row.variantCode || '', barcode: (row.barcode || '').trim(), color: row.variantColor || '', description: row.variantDescription || '', minStockAlert: Number.parseInt(row.minStockAlert) || 5 };
            if (row.batchNo && qty > 0) newVariants[vKey].batches = addBatch(existingVariant?.batches, { batchNo: row.batchNo.trim(), expiry: row.expiry || '', quantity: qty, cost });

            if (qty > 0) {
                newLogs.push({ id: Date.now() + Math.random(), productName: name, note: vKey === 'Default' ? '' : vKey, quantity: qty, unitCost: cost, totalCost: qty * cost, date });
            }
        });

        const { totalQty: newTotalQty, avgCost: newAvgCostGlobal } = calculateVariantTotals(newVariants, item.avgCostPrice);
        const firstV = Object.values(newVariants)[0];
        const masterPrice = firstV?.price ?? item.price ?? 0;

        currentInventory[existingIndex] = {
            ...item,
            ...productExtra,
            name, hsnCode, description, isVariablePrice,
            minStockAlert: isVariablePrice ? 0 : (Number.parseInt(minStockAlert) || 5),
            variants: newVariants,
            stock: newTotalQty,
            avgCostPrice: newAvgCostGlobal,
            price: masterPrice,
        };

        saveInventory(currentInventory);
        if (newLogs.length > 0) {
            saveStockLogs([...newLogs, ...stockLogs]);
        }
    };

    // RESET ALL DATA (Wipe inventory, orders, stockLogs — keep settings)
    /** Wipes products, bills, stock log and credits after saving a safety backup. Returns false if the backup failed. */
    const resetAllData = async () => {
        if (ipcRenderer) {
            const res = await ipcRenderer.invoke('backup:now').catch(() => null);
            if (!res?.ok) return false;
        }
        saveInventory([]);
        saveOrders([]);
        saveStockLogs([]);
        saveCredits([]);
        setCart([]);
        return true;
    };

    const cancelOrder = (orderId) => {
        const orderIndex = orders.findIndex(o => o.id === orderId);
        if (orderIndex === -1) return false;
        const order = orders[orderIndex];
        if (order.status === 'cancelled') return false;

        const currentInventory = [...inventory];

        order.items.forEach(item => {
            // Don't restock variable-price / service items
            if (item.isVariablePrice) return;

            const productIndex = currentInventory.findIndex(
                p => p.id === (item.originalId || item.id)
            );
            if (productIndex === -1) return;
            const product = currentInventory[productIndex];

            if (item.variantName && product.variants?.[item.variantName]) {
                const variant = product.variants[item.variantName];
                const oldQty = typeof variant === 'number' ? variant : (variant.quantity || 0);
                const oldCost = typeof variant === 'number' ? (product.avgCostPrice || 0) : variant.avgCost;
                const extraProps = typeof variant === 'object' ? variant : {};

                const updatedVariants = {
                    ...product.variants,
                    [item.variantName]: {
                        ...extraProps, quantity: oldQty + item.quantity, avgCost: oldCost,
                        ...(item.batchAllocations?.length ? { batches: restockBatches(extraProps.batches, item.batchAllocations) } : {}),
                    }
                };
                let totalStock = 0;
                Object.values(updatedVariants).forEach(v => {
                    totalStock += (typeof v === 'number' ? v : (v.quantity || 0));
                });
                currentInventory[productIndex] = { ...product, stock: totalStock, variants: updatedVariants };
            } else {
                currentInventory[productIndex] = { ...product, stock: (product.stock || 0) + item.quantity };
            }
        });

        saveInventory(currentInventory);
        const updatedOrders = orders.map((o, i) =>
            i === orderIndex
                ? { ...o, status: 'cancelled', cancelledAt: new Date().toISOString() }
                : o
        );
        saveOrders(updatedOrders);
        return true;
    };

    // PROCESS SALE (Deduct Stock & Create Order)
    const DEFAULT_DISCOUNT = { type: 'percent', value: 0, amount: 0 };
    /** Shop's own state code: the setting, or the first two digits of the GSTIN. */
    const getSellerStateCode = (s = settings) => s.stateCode || stateCodeFromGstin(s.gstin);

    /** Work out the invoice for a cart with the shop's GST settings. */
    const buildInvoice = (cartItems, discountDetails = DEFAULT_DISCOUNT, placeOfSupply = '') =>
        computeInvoice({
            // the rate always comes from Settings -> GST, by the product's chosen rate
            items: cartItems.map((i) => ({ ...i, gstRate: rateFor(i, settings) })),
            discount: discountDetails,
            pricesIncludeGst: Boolean(settings.pricesIncludeGst),
            scheme: gstMode(settings),
            sellerStateCode: getSellerStateCode(),
            placeOfSupply,
            roundOff: settings.roundOff !== false,
        });

    /**
     * Record a sale: deduct stock, save the order with its full GST breakdown, clear the cart.
     * Returns the saved order (used to print the receipt).
     */
    const processSale = (cartItems, discountDetails = DEFAULT_DISCOUNT, paymentInfo = {}, invoiceId = null, extra = {}) => {
        const currentInventory = [...inventory];
        const date = new Date().toISOString();
        const buyer = extra.buyer || null;
        const invoice = buildInvoice(cartItems, discountDetails, extra.placeOfSupply || '');

        // 1. Deduct stock and capture cost at sale for each line
        const orderItems = invoice.lines.map(lineIn => {
            let line = lineIn;
            const productIndex = currentInventory.findIndex(p => p.id === (line.originalId || line.id));
            if (productIndex === -1) return { ...line, itemTotal: line.taxableValue, itemGst: line.totalTax, costAtSale: 0 };

            const product = currentInventory[productIndex];
            let costAtSale = product.avgCostPrice || 0;

            if (line.variantName && product.variants?.[line.variantName]) {
                const variant = product.variants[line.variantName];
                const oldQty = typeof variant === 'number' ? variant : variant.quantity;
                const oldCost = typeof variant === 'number' ? (product.avgCostPrice || 0) : variant.avgCost;
                const extraProps = typeof variant === 'object' ? variant : {};
                const newQty = Math.max(0, oldQty - line.quantity);
                costAtSale = oldCost || 0;
                let batchFields = {};
                if (features.batchExpiry && extraProps.batches?.length) {
                    const res = allocateFefo(extraProps.batches, line.quantity);
                    batchFields = { batches: res.batches };
                    line = { ...line, batchAllocations: res.allocations, batchNo: res.allocations[0]?.batchNo || '', expiryDate: res.allocations[0]?.expiry || '' };
                }

                const updatedVariants = {
                    ...product.variants,
                    [line.variantName]: { ...extraProps, ...batchFields, quantity: newQty, avgCost: oldCost }
                };
                let totalStock = 0;
                Object.values(updatedVariants).forEach(v => { totalStock += (typeof v === 'number' ? v : v.quantity); });
                currentInventory[productIndex] = { ...product, stock: totalStock, variants: updatedVariants };
            } else {
                const newStock = Math.max(0, product.stock - line.quantity);
                currentInventory[productIndex] = { ...product, stock: newStock };
            }

            return {
                ...line,
                // kept for older screens that read these names
                itemTotal: line.taxableValue,
                itemGst: line.totalTax,
                costAtSale,
            };
        });

        // 2. Order record. subtotal/totalGst/finalTotal keep their old meaning for the dashboard.
        const newOrder = {
            id: invoiceId || Date.now().toString(),
            date,
            items: orderItems,
            subtotal: invoice.totals.taxableValue,
            totalGst: invoice.totals.totalTax,
            discount: { ...discountDetails, amount: invoice.totals.discountAmount },
            finalTotal: invoice.totals.grandTotal,
            gst: {
                scheme: invoice.scheme,
                documentTitle: invoice.documentTitle,
                pricesIncludeGst: invoice.pricesIncludeGst,
                sellerStateCode: invoice.sellerStateCode,
                placeOfSupply: invoice.placeOfSupply,
                interState: invoice.interState,
                hsnSummary: invoice.hsnSummary,
                totals: invoice.totals,
            },
            buyer,
            cashier: extra.cashier || null,
            status: 'completed',
            paymentMethod: paymentInfo.method || 'cash',
            tenderedAmount: paymentInfo.tenderedAmount ?? null,
            changeGiven: paymentInfo.changeGiven ?? null,
        };

        // 3. Save everything
        saveInventory(currentInventory);
        saveOrders([newOrder, ...orders]);
        if (features.customers && buyer && (buyer.phone || buyer.gstin)) upsertCustomer({ ...buyer, lastBillAt: date, addSpend: newOrder.finalTotal });
        setCart([]);
        return newOrder;
    };

    const features = useMemo(() => getFeatures(settings), [settings]);

    /** Finish the welcome wizard. */
    const completeSetup = (values) => {
        saveSettings({ ...settings, ...values, setupComplete: true });
    };
    /** Leave the wizard's "you're ready" screen. */
    const dismissSetup = () => setNeedsSetup(false);

    // ── Customers ───────────────────────────────────────────────────────────
    /** Add or update a customer, matched by phone (or GSTIN). */
    const upsertCustomer = ({ id, name = '', phone = '', gstin = '', address = '', lastBillAt, addSpend = 0 }) => {
        const p = String(phone).trim();
        const g = String(gstin).trim().toUpperCase();
        setCustomers(prev => {
            const idx = prev.findIndex(c => (id && c.id === id) || (p && c.phone === p) || (g && c.gstin === g));
            let list;
            if (idx >= 0) {
                const c = prev[idx];
                const updated = {
                    ...c,
                    name: name || c.name, phone: p || c.phone, gstin: g || c.gstin, address: address || c.address,
                    lastBillAt: lastBillAt || c.lastBillAt,
                    bills: (c.bills || 0) + (lastBillAt ? 1 : 0),
                    totalSpent: Math.round(((c.totalSpent || 0) + addSpend) * 100) / 100,
                };
                list = prev.map((x, i) => (i === idx ? updated : x));
            } else {
                list = [...prev, { id: `C${Date.now()}`, name, phone: p, gstin: g, address, createdAt: new Date().toISOString(), lastBillAt: lastBillAt || null, bills: lastBillAt ? 1 : 0, totalSpent: addSpend }];
            }
            if (ipcRenderer) ipcRenderer.send('save-data', 'customers', list);
            return list;
        });
    };

    const deleteCustomer = (id) => saveCustomers(customers.filter(c => c.id !== id));

    // ── Purchases (supplier bills) ──────────────────────────────────────────
    /**
     * Record a supplier bill and add its items to stock.
     * items: [{ productId, variantName, quantity, unitCost, batchNo?, expiry? }]
     */
    const recordPurchase = ({ supplier, billNo, billDate, items }) => {
        const date = new Date().toISOString();
        const inv = [...inventory];
        const logs = [];
        let total = 0;
        for (const it of items) {
            const idx = inv.findIndex(p => p.id === it.productId);
            if (idx === -1) continue;
            const product = inv[idx];
            const vName = it.variantName || 'Default';
            const qty = Number(it.quantity) || 0;
            const cost = Number(it.unitCost) || 0;
            if (qty <= 0) continue;
            const old = typeof product.variants?.[vName] === 'object' ? product.variants[vName] : { quantity: 0, avgCost: 0, price: product.price || 0, gstRate: product.gstRate || 0 };
            const variant = {
                ...old,
                quantity: (old.quantity || 0) + qty,
                avgCost: calculateNewAvgCost(old.quantity || 0, old.avgCost || 0, qty, cost),
                ...(it.batchNo ? { batches: addBatch(old.batches, { batchNo: it.batchNo.trim(), expiry: it.expiry || '', quantity: qty, cost }) } : {}),
            };
            const variants = { ...product.variants, [vName]: variant };
            const { totalQty, avgCost } = calculateVariantTotals(variants, product.avgCostPrice);
            inv[idx] = { ...product, variants, stock: totalQty, avgCostPrice: avgCost };
            total += qty * cost;
            logs.push({ id: Date.now() + Math.random(), productName: product.name, note: [vName === 'Default' ? '' : vName, supplier && `from ${supplier}`, billNo && `bill ${billNo}`, it.batchNo && `batch ${it.batchNo}`].filter(Boolean).join(' · '), quantity: qty, unitCost: cost, totalCost: qty * cost, date });
        }
        if (!logs.length) return null;
        const purchase = { id: `P${Date.now()}`, date, supplier: supplier || '', billNo: billNo || '', billDate: billDate || date.slice(0, 10), items, total: Math.round(total * 100) / 100 };
        saveInventory(inv);
        saveStockLogs([...logs, ...stockLogs]);
        savePurchases([purchase, ...purchases]);
        return purchase;
    };

    // ── Returns / credit notes ──────────────────────────────────────────────
    /** Quantity of each line of an order already returned. */
    const returnedQuantities = (orderId) => {
        const map = {};
        for (const o of orders) {
            if (o.type !== 'return' || o.refOrderId !== orderId) continue;
            for (const l of o.items || []) map[l.refLineIndex] = (map[l.refLineIndex] || 0) + Math.abs(l.quantity);
        }
        return map;
    };

    /**
     * Take items back against a bill: restock them and save a credit note (negative bill).
     * lines: [{ index, quantity }] where index is the line's position on the original bill.
     */
    const processReturn = (orderId, lines, refundMethod = 'cash', reason = '') => {
        const original = orders.find(o => o.id === orderId);
        if (!original || original.status === 'cancelled' || original.type === 'return') return null;
        const already = returnedQuantities(orderId);
        const inv = [...inventory];
        const r2 = (n) => Math.round(n * 100) / 100;
        const items = [];
        for (const { index, quantity } of lines) {
            const line = original.items?.[index];
            const qty = Math.min(Number(quantity) || 0, (line?.quantity || 0) - (already[index] || 0));
            if (!line || qty <= 0) continue;
            const share = qty / line.quantity;
            const neg = (n) => -r2((Number(n) || 0) * share);
            items.push({
                ...line, refLineIndex: index, quantity: -qty,
                taxableValue: neg(line.taxableValue ?? line.itemTotal), cgst: neg(line.cgst), sgst: neg(line.sgst), igst: neg(line.igst),
                totalTax: neg(line.totalTax ?? line.itemGst), lineTotal: neg(line.lineTotal ?? ((line.itemTotal || 0) + (line.itemGst || 0))),
                itemTotal: neg(line.taxableValue ?? line.itemTotal), itemGst: neg(line.totalTax ?? line.itemGst),
            });
            // restock (services aren't stocked)
            if (line.isVariablePrice) continue;
            const pIdx = inv.findIndex(p => p.id === (line.originalId || line.id));
            if (pIdx === -1) continue;
            const product = inv[pIdx];
            const vName = line.variantName && product.variants?.[line.variantName] ? line.variantName : null;
            if (vName) {
                const v = product.variants[vName];
                const back = line.batchAllocations?.length ? allocateBack(line.batchAllocations, qty) : [];
                const variants = { ...product.variants, [vName]: { ...v, quantity: (v.quantity || 0) + qty, ...(back.length ? { batches: restockBatches(v.batches, back) } : {}) } };
                inv[pIdx] = { ...product, variants, stock: calculateVariantTotals(variants).totalQty };
            } else {
                inv[pIdx] = { ...product, stock: (product.stock || 0) + qty };
            }
        }
        if (!items.length) return null;
        const sum = (k) => r2(items.reduce((t, l) => t + (l[k] || 0), 0));
        const taxable = sum('taxableValue');
        const tax = sum('totalTax');
        const total = r2(taxable + tax);
        const grand = settings.roundOff !== false ? -Math.round(-total) : total;
        const nextNo = (orders.filter(o => o.type === 'return').length + 1).toString().padStart(5, '0');
        const note = {
            id: `CN-${nextNo}`, type: 'return', refOrderId: orderId, date: new Date().toISOString(), reason,
            items, subtotal: taxable, totalGst: tax, discount: { type: 'amount', value: 0, amount: 0 }, finalTotal: grand,
            gst: {
                ...(original.gst || { scheme: 'regular', interState: false, placeOfSupply: '' }),
                documentTitle: 'CREDIT NOTE',
                hsnSummary: [],
                totals: { taxableValue: taxable, cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), totalTax: tax, total, discountAmount: 0, roundOff: r2(grand - total), grandTotal: grand },
            },
            buyer: original.buyer || null, status: 'completed', paymentMethod: refundMethod, tenderedAmount: null, changeGiven: null,
        };
        saveInventory(inv);
        saveOrders([note, ...orders]);
        return note;
    };

    const addCredit = (creditData) => {
        const newCredit = {
            id: Date.now(),
            ...creditData,
            status: creditData.pendingAmount < 0.01 ? 'settled' : 'pending',
            payments: [],
            createdAt: new Date().toISOString(),
        };
        const updated = [newCredit, ...credits];
        saveCredits(updated);
        return newCredit;
    };

    const recordCreditPayment = (creditId, amount, note = '') => {
        const updated = credits.map(c => {
            if (c.id !== creditId) return c;
            const newPaid = (c.paidAmount || 0) + amount;
            const newPending = Math.max(0, c.totalAmount - newPaid);
            const payment = { amount, date: new Date().toISOString(), note };
            return {
                ...c,
                paidAmount: newPaid,
                pendingAmount: newPending,
                status: newPending < 0.01 ? 'settled' : 'pending',
                payments: [...(c.payments || []), payment],
            };
        });
        saveCredits(updated);
    };

    const contextValue = useMemo(() => ({
        inventory,
        orders,
        cart,
        settings,
        stockLogs,
        isLoading,
        addStock,
        addProduct,
        upsertProduct,
        saveProductWithVariants,
        editProductFull,
        deleteProduct,
        updateProduct,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        updateCartPrice,
        clearCart,
        processSale,
        buildInvoice,
        features,
        needsSetup,
        completeSetup,
        dismissSetup,
        customers,
        upsertCustomer,
        deleteCustomer,
        purchases,
        recordPurchase,
        processReturn,
        returnedQuantities,
        getSellerStateCode,
        cancelOrder,
        resetAllData,
        getNextInvoiceId,
        updateSettings: saveSettings,
        credits,
        addCredit,
        recordCreditPayment
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [inventory, orders, cart, settings, stockLogs, isLoading, credits, purchases, customers, needsSetup, features]);

    return (
        <ShopContext.Provider value={contextValue}>
            {children}
        </ShopContext.Provider>
    );
};

ShopProvider.propTypes = {
    children: PropTypes.node.isRequired,
};
