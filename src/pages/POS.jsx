import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useShop } from '../context/ShopContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Modal, ModalBody, ModalFooter } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Select';
import { cn } from '../utils/cn';
import {
    Search, ShoppingCart, Trash2, Printer,
    Minus, Plus, X, Package,
    Banknote, CreditCard, Smartphone, CheckCircle2
} from 'lucide-react';
import PropTypes from 'prop-types';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { Invoice } from '../components/receipt/Invoice';
import { useLicence } from '../context/LicenceContext';
import { LicencePanel } from '../components/licence/LicencePanel';
import { findByCode, useBarcodeScanner } from '../lib/barcode';
import { printRenderedReceipt } from '../lib/print';
import { sellableQuantity } from '../lib/stock';
import { isDecimalUnit } from '../lib/profiles';
import { gstinError, stateCodeFromGstin, INDIAN_STATES } from '../lib/gst';
import { rateFor } from '../lib/tax';


// ── Payment method config ─────────────────────────────────────────────────────
const PAYMENT_METHODS = [
    { id: 'cash',  label: 'Cash',  icon: Banknote,    color: 'text-emerald-600' },
    { id: 'upi',   label: 'UPI',   icon: Smartphone,  color: 'text-indigo-600'  },
    { id: 'card',  label: 'Card',  icon: CreditCard,  color: 'text-violet-600'  },
];

// ── Checkout / Payment Modal ──────────────────────────────────────────────────
const EMPTY_CUSTOMER = { name: '', phone: '', address: '', gstin: '', stateCode: '', patientName: '', doctorName: '', doctorRegNo: '' };

const PaymentModal = ({ isOpen, onClose, finalTotal, onConfirm, sellerStateCode, noGst, features = {}, scheduledItems = [], customers = [] }) => {
    const [method, setMethod] = useState('cash');
    const [paid, setPaid] = useState('');
    const [customer, setCustomer] = useState(EMPTY_CUSTOMER);
    const [showGst, setShowGst] = useState(false);
    const [gstinTouched, setGstinTouched] = useState(false);

    useEffect(() => {
        if (isOpen) { setMethod('cash'); setPaid(''); setCustomer(EMPTY_CUSTOMER); setShowGst(false); setGstinTouched(false); }
    }, [isOpen]);

    const gstinMsg = customer.gstin.trim() ? gstinError(customer.gstin) : '';
    const placeOfSupply = stateCodeFromGstin(customer.gstin) || customer.stateCode || sellerStateCode || '';
    const isInterState = Boolean(!noGst && sellerStateCode && placeOfSupply && placeOfSupply !== sellerStateCode);

    const paidNum = Number.parseFloat(paid) || 0;
    // UPI/Card with empty input → treat as full payment
    const effectivePaid = paid === '' && method !== 'cash' ? finalTotal : paidNum;
    const change = method === 'cash' ? Math.max(0, effectivePaid - finalTotal) : 0;
    const pendingAmount = paid !== '' && effectivePaid < finalTotal ? finalTotal - effectivePaid : 0;
    const isCreditSale = pendingAmount > 0;
    const needsRx = features.scheduleH && scheduledItems.length > 0;
    const rxMissing = needsRx && (!customer.patientName.trim() || !customer.doctorName.trim());
    const phoneMatches = features.customers && customer.phone.trim().length >= 3
        ? customers.filter(c => c.phone?.includes(customer.phone.trim()) && c.phone !== customer.phone.trim()).slice(0, 4)
        : [];
    const pickCustomer = (c) => setCustomer(p => ({ ...p, name: c.name || p.name, phone: c.phone || p.phone, gstin: c.gstin || p.gstin, address: c.address || p.address }));

    let isValid;
    if (gstinMsg || rxMissing) {
        isValid = false;
    } else if (isCreditSale) {
        isValid = customer.name.trim() !== '';
    } else if (method === 'cash') {
        isValid = effectivePaid >= finalTotal;
    } else {
        isValid = true;
    }

    const handleMethodChange = (m) => {
        setMethod(m);
        setPaid('');
    };

    const handleConfirm = () => {
        if (!isValid) return;
        onConfirm({
            method,
            tenderedAmount: effectivePaid || null,
            changeGiven: method === 'cash' ? change : null,
            isCreditSale,
            creditCustomer: isCreditSale ? customer : null,
            pendingAmount: isCreditSale ? pendingAmount : 0,
            buyer: (customer.name || customer.phone || customer.gstin || customer.patientName)
                ? {
                    name: customer.name.trim(), phone: customer.phone.trim(), address: customer.address.trim(), gstin: customer.gstin.trim().toUpperCase(),
                    ...(customer.patientName.trim() ? { patientName: customer.patientName.trim() } : {}),
                    ...(customer.doctorName.trim() ? { doctorName: customer.doctorName.trim(), doctorRegNo: customer.doctorRegNo.trim() } : {}),
                }
                : null,
            placeOfSupply,
        });
        setMethod('cash'); setPaid(''); setCustomer(EMPTY_CUSTOMER);
    };

    const exactAmt = String(finalTotal.toFixed(2));
    const inputLabels = { cash: 'Cash Tendered (₹)', upi: 'Amount Received — UPI (₹)', card: 'Amount Received — Card (₹)' };
    const inputLabel = inputLabels[method];

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Payment" size="sm">
            <ModalBody className="space-y-5 max-h-[75vh] overflow-y-auto">
                {/* Amount due */}
                <div className="bg-indigo-50 rounded-xl p-4 text-center border border-indigo-100">
                    <p className="text-xs font-semibold text-indigo-500 uppercase tracking-wide mb-1">Amount Due</p>
                    <p className="text-3xl font-bold text-indigo-700">₹{finalTotal.toFixed(2)}</p>
                </div>

                {/* Payment method selector */}
                <div>
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Payment Method</p>
                    <div className="grid grid-cols-3 gap-2">
                        {PAYMENT_METHODS.map(({ id, label, icon: Icon, color }) => (
                            <button key={id} onClick={() => handleMethodChange(id)}
                                className={cn("flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border-2 transition-all",
                                    method === id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 bg-white hover:border-slate-300")}
                            >
                                <Icon className={cn("h-5 w-5", method === id ? "text-indigo-600" : color)} />
                                <span className={cn("text-xs font-semibold", method === id ? "text-indigo-700" : "text-slate-600")}>{label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Amount input + quick select (all methods) */}
                <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block">{inputLabel}</label>
                        <div className="relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400 pointer-events-none">₹</span>
                            <Input type="number" placeholder={finalTotal.toFixed(2)} value={paid}
                                onChange={e => { const v = e.target.value; if (v === '' || Number.parseFloat(v) >= 0) setPaid(v); }}
                                className="text-xl font-bold text-center pl-8 h-14" autoFocus min={0} />
                        </div>
                    </div>

                    {/* Quick Select */}
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Quick Select</p>
                        <div className="grid grid-cols-3 gap-2">
                            {[50, 100, 200, 500].map(amt => (
                                <button key={amt} onClick={() => setPaid(String(amt))}
                                    className={cn("py-2 text-sm font-bold rounded-xl border-2 transition-all active:scale-95",
                                        paid === String(amt)
                                            ? "border-indigo-500 bg-indigo-600 text-white shadow-md shadow-indigo-200"
                                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700")}
                                >₹{amt}</button>
                            ))}
                            <button onClick={() => setPaid(exactAmt)}
                                className={cn("py-2 text-sm font-bold rounded-xl border-2 transition-all active:scale-95",
                                    paid === exactAmt
                                        ? "border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-200"
                                        : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100")}
                            >Exact</button>
                            <button onClick={() => setPaid('0')}
                                className={cn("py-2 text-sm font-bold rounded-xl border-2 transition-all active:scale-95",
                                    paid === '0'
                                        ? "border-amber-500 bg-amber-600 text-white shadow-md shadow-amber-200"
                                        : "border-amber-200 bg-amber-50 text-amber-700 hover:border-amber-400 hover:bg-amber-100")}
                            >Credit</button>
                        </div>
                    </div>

                    {/* Cash change */}
                    {method === 'cash' && effectivePaid >= finalTotal && effectivePaid > 0 && (
                        <div className="flex justify-between items-center p-3 bg-emerald-50 rounded-xl border border-emerald-100 animate-in fade-in duration-200">
                            <span className="text-sm font-semibold text-emerald-700">Change to Return</span>
                            <span className="text-xl font-bold text-emerald-700">₹{change.toFixed(2)}</span>
                        </div>
                    )}

                    {/* UPI/Card confirmation */}
                    {method !== 'cash' && !isCreditSale && (
                        <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                            <p className="text-sm text-slate-600">
                                {method === 'upi' ? 'UPI payment confirmed by cashier' : 'Card payment confirmed by cashier'}
                            </p>
                        </div>
                    )}

                    {/* Credit sale — customer info */}
                    {isCreditSale && (
                        <div className="space-y-3 p-4 bg-amber-50 rounded-xl border border-amber-200 animate-in fade-in duration-200">
                            <div className="flex items-center gap-2 mb-1">
                                <div className="h-2 w-2 rounded-full bg-amber-500" />
                                <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">Credit Sale — ₹{pendingAmount.toFixed(2)} Pending</p>
                            </div>
                            <div className="space-y-2">
                                <Input placeholder="Customer Name *" value={customer.name}
                                    onChange={e => setCustomer(p => ({ ...p, name: e.target.value }))}
                                    className="h-9 border-amber-200 focus:border-amber-400" />
                                <Input type="tel" placeholder="Mobile Number" value={customer.phone}
                                    onChange={e => setCustomer(p => ({ ...p, phone: e.target.value }))}
                                    className="h-9 border-amber-200 focus:border-amber-400" />
                                <Input placeholder="Address (optional)" value={customer.address}
                                    onChange={e => setCustomer(p => ({ ...p, address: e.target.value }))}
                                    className="h-9 border-amber-200 focus:border-amber-400" />
                            </div>
                        </div>
                    )}

                    {/* Regular customer: find by phone */}
                    {features.customers && !isCreditSale && (
                        <div className="space-y-1.5">
                            <label htmlFor="pay-phone" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block">Customer phone (optional)</label>
                            <Input id="pay-phone" type="tel" value={customer.phone} placeholder="Saves the customer for next time"
                                onChange={e => setCustomer(p => ({ ...p, phone: e.target.value.replaceAll(/[^0-9+]/g, '') }))} className="h-9" />
                            {phoneMatches.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {phoneMatches.map(c => (
                                        <button key={c.id} type="button" onClick={() => pickCustomer(c)} className="text-xs px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700">
                                            {c.name || 'Customer'} · {c.phone}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {customer.phone && !isCreditSale && (
                                <Input placeholder="Customer name" value={customer.name} onChange={e => setCustomer(p => ({ ...p, name: e.target.value }))} className="h-9" />
                            )}
                        </div>
                    )}

                    {/* Prescription details (pharmacy) */}
                    {(features.patientDoctor || needsRx) && (
                        <div className={cn('space-y-2 p-3 rounded-xl border', needsRx ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200')}>
                            <p className="text-xs font-semibold text-slate-600">
                                {needsRx ? `Prescription needed for ${scheduledItems.join(', ')}` : 'Patient and doctor (optional)'}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <Input placeholder={needsRx ? 'Patient name *' : 'Patient name'} value={customer.patientName} onChange={e => setCustomer(p => ({ ...p, patientName: e.target.value }))} className="h-9" aria-invalid={needsRx && !customer.patientName.trim()} />
                                <Input placeholder={needsRx ? 'Doctor name *' : 'Doctor name'} value={customer.doctorName} onChange={e => setCustomer(p => ({ ...p, doctorName: e.target.value }))} className="h-9" aria-invalid={needsRx && !customer.doctorName.trim()} />
                                {needsRx && <Input placeholder="Doctor’s registration no." value={customer.doctorRegNo} onChange={e => setCustomer(p => ({ ...p, doctorRegNo: e.target.value }))} className="h-9 sm:col-span-2" />}
                            </div>
                            {rxMissing && <p className="text-[11px] text-rose-600">Enter the patient and doctor names to bill Schedule H drugs. They go in the Schedule H register.</p>}
                        </div>
                    )}

                    {/* Business customer (B2B) — GSTIN and place of supply */}
                    {!noGst && (
                        <div className="rounded-xl border border-slate-200">
                            <button type="button" onClick={() => setShowGst(v => !v)}
                                className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-slate-600">
                                <span>Business customer? Add GSTIN</span>
                                <span className="text-slate-400">{showGst ? 'Hide' : 'Add'}</span>
                            </button>
                            {showGst && (
                                <div className="px-3 pb-3 space-y-2">
                                    {!isCreditSale && (
                                        <Input placeholder="Customer or business name" value={customer.name}
                                            onChange={e => setCustomer(p => ({ ...p, name: e.target.value }))} className="h-9" />
                                    )}
                                    <div>
                                        <Input placeholder="GSTIN, e.g. 21ABCDE1234F1Z5" value={customer.gstin} maxLength={15}
                                            aria-invalid={Boolean(gstinTouched && gstinMsg)}
                                            onChange={e => { setGstinTouched(true); setCustomer(p => ({ ...p, gstin: e.target.value.toUpperCase().replaceAll(' ', '') })); }}
                                            className={cn('h-9 uppercase', gstinTouched && gstinMsg && 'border-rose-300 focus:border-rose-400')} />
                                        {gstinTouched && gstinMsg && <p className="text-[11px] text-rose-600 mt-1">{gstinMsg}</p>}
                                    </div>
                                    {!stateCodeFromGstin(customer.gstin) && (
                                        <Select value={customer.stateCode} onChange={e => setCustomer(p => ({ ...p, stateCode: e.target.value }))} className="h-9 text-xs">
                                            <option value="">Place of supply: same state as shop</option>
                                            {Object.entries(INDIAN_STATES).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                                        </Select>
                                    )}
                                    <p className="text-[11px] text-slate-500">
                                        {isInterState ? 'Other state: this bill will charge IGST.' : 'Same state: this bill will charge CGST + SGST.'}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </ModalBody>
            <ModalFooter>
                <Button variant="ghost" onClick={onClose}>Cancel</Button>
                <Button onClick={handleConfirm} disabled={!isValid} className="gap-2">
                    <Printer className="h-4 w-4" /> {isCreditSale ? 'Save Credit & Print' : 'Confirm & Print'}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

PaymentModal.propTypes = {
    isOpen: PropTypes.bool.isRequired,
    onClose: PropTypes.func.isRequired,
    finalTotal: PropTypes.number.isRequired,
    onConfirm: PropTypes.func.isRequired,
    sellerStateCode: PropTypes.string,
    noGst: PropTypes.bool,
    features: PropTypes.object,
    scheduledItems: PropTypes.array,
    customers: PropTypes.array,
};

// ── Main POS Component ────────────────────────────────────────────────────────
const POS = () => {
    const {
        inventory, cart, settings, features, orders, customers,
        addToCart, removeFromCart, updateCartQuantity,
        updateCartPrice, clearCart, processSale, getNextInvoiceId, addCredit,
        buildInvoice, getSellerStateCode
    } = useShop();
    const { toast } = useToast();
    const { currentUser } = useAuth();
    const licence = useLicence();

    const [searchTerm, setSearchTerm] = useState('');
    const [discountType, setDiscountType] = useState('percent');
    const [discountValue, setDiscountValue] = useState(0);
    const [activeProduct, setActiveProduct] = useState(null);
    const [printData, setPrintData] = useState(null);
    const [rechargeModal, setRechargeModal] = useState({ isOpen: false, variantName: '', variantData: null });
    const [rechargeInputs, setRechargeInputs] = useState({ number: '', amount: '' });
    const [cartOpen, setCartOpen] = useState(false);
    const [paymentModalOpen, setPaymentModalOpen] = useState(false);
    const [serialPrompt, setSerialPrompt] = useState(null);

    // Print after React renders the receipt portal.
    useEffect(() => {
        if (!printData) return;
        const timer = setTimeout(async () => {
            try {
                const res = await printRenderedReceipt(settings);
                if (!res.ok) toast({ title: 'Bill saved, but it didn’t print', description: `${String(res.error).replace(/\.?$/, '.')} You can print it again from Order History.`, type: 'error' });
            } finally {
                setPrintData(null);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [printData]); // eslint-disable-line react-hooks/exhaustive-deps

    const filteredProducts = inventory.filter(p => {
        const term = searchTerm.toLowerCase();
        if (!term) return true;
        if (p.name.toLowerCase().includes(term)) return true;
        if (p.hsnCode?.toLowerCase().includes(term)) return true;
        if (features.bookFields && [p.isbn, p.author, p.publisher].some(x => x?.toLowerCase().includes(term))) return true;
        if (p.variants) {
            return Object.entries(p.variants).some(([vName, vData]) =>
                vName.toLowerCase().includes(term) ||
                vData.code?.toLowerCase().includes(term) ||
                vData.barcode?.toLowerCase().includes(term)
            );
        }
        return false;
    });

    const handleProductClick = (product) => {
        const hasVariants = !product.isVariablePrice && product.variants && Object.keys(product.variants).length > 0;
        if (hasVariants) {
            setActiveProduct(product);
        } else {
            if (!product.isVariablePrice && product.stock <= 0) {
                toast({ title: 'Out of stock', type: 'error' });
                return;
            }
            const existing = cart.find(i => i.id === product.id);
            const currentQty = existing ? existing.quantity : 0;
            if (!product.isVariablePrice && currentQty >= product.stock) {
                toast({ title: 'Stock limit reached', description: `Only ${product.stock} units available.`, type: 'error' });
                return;
            }
            addToCart({ ...product, maxStock: product.stock });
        }
    };

    /** Add one unit of a product variant to the cart, respecting stock. Returns true if added. */
    const addVariantToCart = (product, variantName, variantData, { quiet = false, serialNo = '' } = {}) => {
        const label = variantName === 'Default' ? product.name : `${product.name} (${variantName})`;
        // Serial-tracked items (phones etc.): one cart line per unit, ask for the IMEI/serial first.
        if (features.serials && product.trackSerial && !serialNo) {
            setSerialPrompt({ product, variantName, variantData, value: '', error: '' });
            return false;
        }
        const cartId = serialNo ? `${product.id}-${variantName}-${serialNo}` : `${product.id}-${variantName}`;
        const sameVariantQty = cart.filter(i => i.originalId === product.id && i.variantName === variantName).reduce((t, i) => t + i.quantity, 0);
        const existing = cart.find(i => i.id === cartId);
        const available = features.batchExpiry ? sellableQuantity(variantData) : (variantData.quantity || 0);
        if ((variantData.quantity || 0) <= 0) {
            toast({ title: 'Out of stock', description: `${label} is out of stock.`, type: 'error' });
            return false;
        }
        if (available <= 0) {
            toast({ title: 'Only expired stock left', description: `All ${variantData.quantity} of ${label} are past expiry and can’t be sold.`, type: 'error' });
            return false;
        }
        if (sameVariantQty >= available || (existing && serialNo)) {
            const reason = existing && serialNo ? `Serial ${serialNo} is already on this bill.` : `Only ${available} of ${label} ${features.batchExpiry && available < variantData.quantity ? 'in date' : 'available'}.`;
            toast({ title: existing && serialNo ? 'Already added' : 'Stock limit reached', description: reason, type: 'error' });
            return false;
        }
        addToCart({
            ...product,
            id: cartId,
            name: `${product.name} (${variantName})`,
            price: Number.parseFloat(variantData.price) || 0,
            gstRate: Number.parseFloat(variantData.gstRate) || 0,
            taxRateId: variantData.taxRateId || product.taxRateId || '',
            hsnCode: product.hsnCode,
            mrp: variantData.mrp ?? null,
            unit: features.looseItems ? (product.unit || 'pcs') : 'pcs',
            originalId: product.id,
            variantName,
            serialNo: serialNo || undefined,
            maxStock: serialNo ? 1 : available - (sameVariantQty - (existing?.quantity || 0)),
        });
        if (!quiet) toast({ title: `${variantName === 'Default' ? product.name : variantName} added`, type: 'success' });
        return true;
    };

    const submitSerial = () => {
        const sp = serialPrompt;
        const value = sp.value.trim().toUpperCase();
        if (value.length < 4) { setSerialPrompt({ ...sp, error: 'Enter the full IMEI or serial number.' }); return; }
        if (cart.some(i => i.serialNo === value)) { setSerialPrompt({ ...sp, error: 'This number is already on the bill.' }); return; }
        const soldBefore = orders.some(o => o.status === 'completed' && o.type !== 'return' && (o.items || []).some(l => l.serialNo === value));
        if (soldBefore && !sp.confirmResale) { setSerialPrompt({ ...sp, value, confirmResale: true, error: 'This number was sold before. Press Add again if it was returned or this is correct.' }); return; }
        setSerialPrompt(null);
        addVariantToCart(sp.product, sp.variantName, sp.variantData, { serialNo: value });
    };

    const handleVariantSelect = (variantName, variantData) => {
        if (!activeProduct) return;
        if (features.recharge && activeProduct.name.toLowerCase().includes('recharge')) {
            setRechargeModal({ isOpen: true, variantName, variantData: { ...variantData, price: variantData.price || 0 } });
            setRechargeInputs({ number: '', amount: variantData.price ? variantData.price.toString() : '' });
            return;
        }
        addVariantToCart(activeProduct, variantName, variantData);
    };

    /** A scanned or typed code: add the matching item straight to the bill. */
    const handleCode = (raw) => {
        const hit = findByCode(inventory, raw);
        if (!hit) {
            toast({ title: 'No product with this code', description: `“${raw}” isn’t on any product yet. Add it as a barcode in Products.`, type: 'error' });
            return false;
        }
        if (hit.product.isVariablePrice) { setActiveProduct(null); handleProductClick(hit.product); return true; }
        const added = addVariantToCart(hit.product, hit.variantName, hit.variant, { quiet: true });
        if (added) toast({ title: 'Added', description: hit.variantName === 'Default' ? hit.product.name : `${hit.product.name} (${hit.variantName})`, type: 'success' });
        return added;
    };

    useBarcodeScanner((code) => { if (!paymentModalOpen && !rechargeModal.isOpen && !serialPrompt) handleCode(code); });

    const handleSearchKeyDown = (e) => {
        if (e.key !== 'Enter') return;
        const term = searchTerm.trim();
        if (!term) return;
        e.preventDefault();
        if (findByCode(inventory, term)) {
            handleCode(term);
            setSearchTerm('');
        } else if (filteredProducts.length === 1) {
            handleProductClick(filteredProducts[0]);
        } else {
            toast({ title: filteredProducts.length ? 'Pick the product from the list' : 'No match', description: filteredProducts.length ? `${filteredProducts.length} products match “${term}”.` : 'Check the spelling or scan the barcode.', type: 'info' });
        }
    };

    const handleRechargeSubmit = () => {
        const { variantName, variantData } = rechargeModal;
        const { number, amount } = rechargeInputs;
        if (!number || !amount) return;
        let safeGst = 0;
        if (variantData?.gstRate !== undefined) {
            safeGst = Number.parseFloat(variantData.gstRate);
        } else if (activeProduct?.gstRate) {
            safeGst = Number.parseFloat(activeProduct.gstRate);
        }
        addToCart({
            ...activeProduct,
            id: `${activeProduct.id}-${variantName}-${Date.now()}`,
            name: `${activeProduct.name} (${variantName}) - ${number}`,
            price: Number.parseFloat(amount) || 0,
            gstRate: Number.isNaN(safeGst) ? 0 : safeGst,
            taxRateId: variantData?.taxRateId || activeProduct?.taxRateId || '',
            quantity: 1,
            originalId: activeProduct.id,
            variantName,
            isVariablePrice: true,
            details: { number, type: 'recharge' }
        });
        toast({ title: 'Recharge added', type: 'success' });
        setRechargeModal({ isOpen: false, variantName: '', variantData: null });
        setActiveProduct(null);
    };

    // Live bill: same maths as the saved invoice (discount before tax, MRP option, round-off).
    const discount = { type: discountType, value: Number.parseFloat(discountValue) || 0 };
    const liveInvoice = buildInvoice(cart, discount);
    const totals = liveInvoice.totals;
    const finalTotal = totals.grandTotal;
    const noGst = liveInvoice.scheme !== 'regular'; // composition, or not GST registered: no GST on the bill

    const handlePaymentConfirm = (paymentInfo) => {
        if (cart.length === 0) return;

        const invoiceId = getNextInvoiceId();
        const cashier = currentUser ? { id: currentUser.id, username: currentUser.username, name: currentUser.name || null } : null;
        const buyer = paymentInfo.buyer || (paymentInfo.creditCustomer ? {
            name: paymentInfo.creditCustomer.name, phone: paymentInfo.creditCustomer.phone || '',
            address: paymentInfo.creditCustomer.address || '', gstin: '',
        } : null);
        const order = processSale(cart, discount, paymentInfo, invoiceId, {
            buyer, placeOfSupply: paymentInfo.placeOfSupply || '', cashier,
        });
        if (settings.autoPrint !== false) setPrintData(order);
        if (paymentInfo.isCreditSale && paymentInfo.creditCustomer) {
            addCredit({
                orderId: invoiceId,
                customerName: paymentInfo.creditCustomer.name,
                customerPhone: paymentInfo.creditCustomer.phone || '',
                customerAddress: paymentInfo.creditCustomer.address || '',
                totalAmount: order.finalTotal,
                paidAmount: paymentInfo.tenderedAmount || 0,
                pendingAmount: Math.max(0, order.finalTotal - (paymentInfo.tenderedAmount || 0)),
                date: new Date().toISOString(),
            });
        }
        toast({ title: 'Sale completed', description: `Bill ${invoiceId} saved.`, type: 'success' });
        setDiscountValue(0);
        setCartOpen(false);
        setPaymentModalOpen(false);
    };

    if (licence?.status && !licence.status.canBill) {
        return (
            <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
                <h2 className="text-lg font-bold text-slate-900">Activate RetailOS to keep billing</h2>
                <p className="text-sm text-slate-500">Your products, bills and credits are all still here. You can view them anytime.</p>
                <LicencePanel compact />
            </div>
        );
    }

    return (
        <div className="flex h-[calc(100vh-8rem)] gap-5 relative">

            {/* ── SCREEN ── */}
            <div className="flex-1 flex gap-5 h-full print:hidden min-w-0">

                {/* Left: Products */}
                <div className="flex-1 flex flex-col gap-4 min-w-0">
                    <div className="relative z-10 flex-shrink-0">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        <Input
                            placeholder="Search, or scan a barcode and press Enter"
                            className="pl-9 h-10"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            onKeyDown={handleSearchKeyDown}
                            autoFocus
                            aria-label="Search products or scan barcode"
                        />
                    </div>

                    <div className="flex-1 overflow-y-auto custom-scrollbar">
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 content-start pb-4">
                            {filteredProducts.length === 0 ? (
                                <div className="col-span-full">
                                    {inventory.length === 0
                                        ? <EmptyState icon={Package} title="No products yet" description="Add your first product in Products, then it shows up here for billing." />
                                        : <EmptyState icon={Package} title={`No products match “${searchTerm}”`} description="Check the spelling, search by code or barcode, or clear the search to see everything." />}
                                </div>
                            ) : filteredProducts.map(product => {
                                const variantEntries = (!product.isVariablePrice && product.variants) ? Object.entries(product.variants) : [];
                                const variantCount = variantEntries.length;
                                const hasVariants = variantCount > 0;
                                const isOutOfStock = !product.isVariablePrice && !hasVariants && product.stock <= 0;
                                const previewVariants = variantEntries.slice(0, 3);
                                return (
                                    <button
                                        key={product.id}
                                        type="button"
                                        onClick={() => !isOutOfStock && handleProductClick(product)}
                                        className={cn(
                                            "bg-white border rounded-xl p-3 flex flex-col gap-2 w-full text-left",
                                            "transition-all duration-150 relative overflow-hidden",
                                            isOutOfStock
                                                ? "opacity-50 cursor-not-allowed border-slate-100"
                                                : "cursor-pointer border-slate-200 hover:border-indigo-400 hover:shadow-md hover:shadow-indigo-500/10 active:scale-[0.97] group"
                                        )}
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/0 to-indigo-50/0 group-hover:from-indigo-50/40 group-hover:to-violet-50/20 transition-all duration-200 pointer-events-none" />

                                        {/* Header row */}
                                        <div className="relative flex items-start justify-between gap-1">
                                            <h3 className="font-semibold text-slate-800 text-sm leading-tight break-words min-w-0">{product.name}</h3>
                                            {product.isVariablePrice && (
                                                <Badge variant="purple" className="text-[10px] flex-shrink-0">Service</Badge>
                                            )}
                                            {hasVariants && !product.isVariablePrice && (
                                                <span className="text-[10px] text-slate-400 flex-shrink-0 mt-0.5 font-medium">{variantCount}v</span>
                                            )}
                                        </div>

                                        {/* Variant rows */}
                                        {hasVariants ? (
                                            <div className="relative flex flex-col gap-1">
                                                {previewVariants.map(([vName, vData]) => {
                                                    const oos = (vData.quantity || 0) <= 0;
                                                    return (
                                                        <div key={vName} className={cn("flex items-center justify-between", oos && "opacity-40")}>
                                                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                                <div
                                                                    className="h-2.5 w-2.5 rounded-full flex-shrink-0 ring-1 ring-black/10"
                                                                    style={{ backgroundColor: vData.color || '#cbd5e1' }}
                                                                />
                                                                <span className="text-[11px] text-slate-600 truncate leading-tight">{vName}</span>
                                                            </div>
                                                            <div className="flex items-center gap-1.5 flex-shrink-0 ml-1">
                                                                {oos ? (
                                                                    <span className="text-[9px] font-semibold text-rose-500">OOS</span>
                                                                ) : (
                                                                    <span className="text-[9px] text-slate-400">{vData.quantity}</span>
                                                                )}
                                                                <span className="text-[11px] font-bold text-indigo-600">₹{vData.price || product.price}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                                {variantCount > 3 && (
                                                    <p className="text-[10px] text-slate-400">+{variantCount - 3} more</p>
                                                )}
                                            </div>
                                        ) : (
                                            /* Simple product */
                                            <div className="relative flex items-end justify-between">
                                                {product.isVariablePrice ? (
                                                    <span className="text-[11px] text-slate-400">Enter at sale</span>
                                                ) : (
                                                    <p className={cn("text-[10px] font-medium", isOutOfStock ? "text-rose-500" : "text-slate-400")}>
                                                        {isOutOfStock ? 'Out of stock' : `${product.stock} in stock`}
                                                    </p>
                                                )}
                                                <span className="font-bold text-sm text-indigo-600">
                                                    {product.isVariablePrice ? 'Custom' : `₹${product.price}`}
                                                </span>
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Variant overlay */}
                    {activeProduct && (
                        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 rounded-xl">
                            <button
                                type="button"
                                aria-label="Close variant picker"
                                className="absolute inset-0 bg-slate-900/20 backdrop-blur-[2px] rounded-xl"
                                onClick={() => setActiveProduct(null)}
                            />
                            <div
                                className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85%] animate-in fade-in zoom-in-95 duration-200"
                            >
                                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                    <div>
                                        <h3 className="font-semibold text-slate-900 text-base">{activeProduct.name}</h3>
                                        <p className="text-xs text-slate-400 mt-0.5">Tap variants to add · click outside to close</p>
                                    </div>
                                    <Button size="icon-sm" variant="ghost" onClick={() => setActiveProduct(null)}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                                <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                        {Object.entries(activeProduct.variants).map(([vName, vData]) => {
                                            const cartId = `${activeProduct.id}-${vName}`;
                                            const inCart = cart.find(i => i.id === cartId)?.quantity || 0;
                                            const oos = vData.quantity <= 0;
                                            let variantCardClass = "border-slate-100 opacity-50 cursor-not-allowed";
                                            if (!oos) {
                                                variantCardClass = inCart > 0
                                                    ? "cursor-pointer border-indigo-400 bg-indigo-50/40 shadow-md shadow-indigo-500/10"
                                                    : "cursor-pointer border-slate-200 hover:border-indigo-400 hover:shadow-lg hover:shadow-indigo-500/10 hover:bg-indigo-50/30";
                                            }
                                            return (
                                                <button
                                                    key={vName}
                                                    type="button"
                                                    onClick={() => handleVariantSelect(vName, vData)}
                                                    className={cn("group bg-white border-2 p-3 rounded-xl transition-all duration-150 active:scale-[0.97] text-left w-full", variantCardClass)}
                                                >
                                                    <div className="flex justify-between items-start mb-2.5">
                                                        <div
                                                            className={cn(
                                                                "h-8 w-8 rounded-xl flex items-center justify-center text-[10px] font-bold shadow-sm transition-colors",
                                                                !vData.color && "bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-600 group-hover:from-indigo-200 group-hover:to-violet-200"
                                                            )}
                                                            style={vData.color ? { backgroundColor: vData.color, color: '#fff' } : undefined}
                                                        >
                                                            {vName.substring(0, 2).toUpperCase()}
                                                        </div>
                                                        <div className="flex flex-col items-end gap-1">
                                                            <Badge variant={oos ? 'danger' : 'default'} className="text-[10px]">{vData.quantity}</Badge>
                                                            {inCart > 0 && (
                                                                <span className="text-[10px] font-bold text-indigo-600 bg-indigo-100 px-1.5 py-0.5 rounded-full leading-none">
                                                                    +{inCart}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <h4 className="font-semibold text-xs text-slate-800 leading-tight mb-2 line-clamp-2 group-hover:text-indigo-700 transition-colors">{vName}</h4>
                                                    <div className="flex justify-between items-center border-t border-slate-100 pt-1.5">
                                                        <span className="text-[10px] text-slate-400">{noGst ? '' : `GST ${rateFor({ taxRateId: vData.taxRateId || activeProduct.taxRateId, gstRate: vData.gstRate ?? activeProduct.gstRate }, settings)}%`}</span>
                                                        <span className="font-bold text-sm text-indigo-600">₹{vData.price || activeProduct.price}</span>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* Right: Cart (desktop) */}
                <div className="w-80 xl:w-96 flex-col bg-white border border-slate-200 rounded-xl overflow-hidden shadow-card h-fit max-h-full hidden md:flex">
                    <CartPanel
                        cart={cart}
                        discountType={discountType}
                        discountValue={discountValue}
                        totals={totals}
                        interState={liveInvoice.interState}
                        noGst={noGst}
                        onDiscountTypeChange={setDiscountType}
                        onDiscountValueChange={setDiscountValue}
                        onUpdateQty={updateCartQuantity}
                        onUpdatePrice={updateCartPrice}
                        onRemove={removeFromCart}
                        onClear={clearCart}
                        onCheckout={() => setPaymentModalOpen(true)}
                        toast={toast}
                    />
                </div>
            </div>

            {/* Mobile cart FAB */}
            <div className="fixed bottom-5 right-5 md:hidden z-30 print:hidden">
                <button
                    onClick={() => setCartOpen(true)}
                    className="h-14 w-14 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full shadow-xl flex items-center justify-center transition-colors relative"
                >
                    <ShoppingCart className="h-6 w-6" />
                    {cart.length > 0 && (
                        <span className="absolute -top-1 -right-1 h-5 w-5 bg-rose-500 rounded-full text-[10px] font-bold flex items-center justify-center border-2 border-white">
                            {cart.length}
                        </span>
                    )}
                </button>
            </div>

            {/* Mobile cart sheet */}
            {cartOpen && (
                <div className="fixed inset-0 z-50 md:hidden print:hidden">
                    <button type="button" aria-label="Close cart" className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} />
                    <div className="absolute inset-y-0 right-0 w-full max-w-sm bg-white shadow-2xl flex flex-col animate-in slide-in-from-right-full duration-300">
                        <div className="flex items-center justify-between p-4 border-b border-slate-100">
                            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                                <ShoppingCart className="h-5 w-5 text-indigo-600" /> Cart
                            </h2>
                            <Button size="icon-sm" variant="ghost" onClick={() => setCartOpen(false)}>
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                        <div className="flex-1 overflow-hidden flex flex-col">
                            <CartPanel
                                cart={cart}
                                discountType={discountType}
                                discountValue={discountValue}
                                totals={totals}
                                interState={liveInvoice.interState}
                                noGst={noGst}
                                onDiscountTypeChange={setDiscountType}
                                onDiscountValueChange={setDiscountValue}
                                onUpdateQty={updateCartQuantity}
                                onUpdatePrice={updateCartPrice}
                                onRemove={removeFromCart}
                                onClear={clearCart}
                                onCheckout={() => { setCartOpen(false); setPaymentModalOpen(true); }}
                                toast={toast}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Recharge Modal */}
            <Modal
                isOpen={rechargeModal.isOpen}
                onClose={() => setRechargeModal({ isOpen: false, variantName: '', variantData: null })}
                title={`${rechargeModal.variantName} Recharge`}
                size="sm"
            >
                <ModalBody className="space-y-3">
                    <div className="space-y-1.5">
                        <label htmlFor="recharge-number" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block">Mobile / DTH Number</label>
                        <Input
                            id="recharge-number"
                            placeholder="e.g. 9876543210"
                            value={rechargeInputs.number}
                            onChange={e => setRechargeInputs(p => ({ ...p, number: e.target.value }))}
                            autoFocus
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="recharge-amount" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block">Amount (₹)</label>
                        <Input
                            id="recharge-amount"
                            type="number"
                            placeholder="0.00"
                            value={rechargeInputs.amount}
                            onChange={e => setRechargeInputs(p => ({ ...p, amount: e.target.value }))}
                            className="text-lg font-bold text-indigo-600"
                        />
                    </div>
                </ModalBody>
                <ModalFooter>
                    <Button variant="ghost" onClick={() => setRechargeModal({ isOpen: false, variantName: '', variantData: null })}>Cancel</Button>
                    <Button onClick={handleRechargeSubmit} disabled={!rechargeInputs.number || !rechargeInputs.amount}>Add to Bill</Button>
                </ModalFooter>
            </Modal>

            {/* IMEI / serial number */}
            <Modal isOpen={!!serialPrompt} onClose={() => setSerialPrompt(null)} title="IMEI / serial number" size="sm">
                {serialPrompt && (
                    <>
                        <ModalBody className="space-y-2">
                            <p className="text-sm text-slate-600">{serialPrompt.product.name}{serialPrompt.variantName !== 'Default' ? ` (${serialPrompt.variantName})` : ''}: scan or type the number on the box.</p>
                            <Input autoFocus value={serialPrompt.value} aria-invalid={Boolean(serialPrompt.error)}
                                onChange={e => setSerialPrompt({ ...serialPrompt, value: e.target.value, error: '', confirmResale: false })}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submitSerial(); } }}
                                className="font-mono" placeholder="e.g. 356938035643809" />
                            {serialPrompt.error && <p className="text-xs text-rose-600">{serialPrompt.error}</p>}
                        </ModalBody>
                        <ModalFooter>
                            <Button variant="ghost" onClick={() => setSerialPrompt(null)}>Cancel</Button>
                            <Button onClick={submitSerial}>Add to bill</Button>
                        </ModalFooter>
                    </>
                )}
            </Modal>

            {/* Payment Modal */}
            <PaymentModal
                isOpen={paymentModalOpen}
                onClose={() => setPaymentModalOpen(false)}
                finalTotal={finalTotal}
                onConfirm={handlePaymentConfirm}
                sellerStateCode={getSellerStateCode()}
                noGst={noGst}
                features={features}
                scheduledItems={features.scheduleH ? cart.filter(i => i.schedule).map(i => `${i.name.replace(' (Default)', '')} (${i.schedule})`) : []}
                customers={customers}
            />

            {/* ── Thermal Receipt (Print Only) — rendered as portal so print CSS can target it directly ── */}
            {printData && createPortal(
                <div className="receipt-print-area">
                    <Invoice order={printData} settings={settings} format={settings.receiptFormat || 'a4'} />
                </div>,
                document.body
            )}
        </div>
    );
};

// ── Cart quantity input with local draft state ────────────────────────────────
const CartQtyInput = ({ value, maxStock, onCommit, toast, decimal = false }) => {
    const [draft, setDraft] = useState(String(value));
    useEffect(() => { setDraft(String(value)); }, [value]);

    const commit = () => {
        const n = decimal ? Math.round(Number.parseFloat(draft) * 1000) / 1000 : Number.parseInt(draft, 10);
        if (!n || n <= 0 || (!decimal && n < 1)) { setDraft(String(value)); return; }
        if (maxStock !== undefined && n > maxStock) {
            toast({ title: 'Stock limit', description: `Max ${maxStock} units.`, type: 'error' });
            setDraft(String(maxStock));
            onCommit(maxStock);
            return;
        }
        onCommit(n);
    };

    return (
        <input
            type="number"
            value={draft}
            min={decimal ? '0.001' : '1'}
            step={decimal ? '0.001' : '1'}
            inputMode={decimal ? 'decimal' : 'numeric'}
            aria-label="Quantity"
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => e.key === 'Enter' && commit()}
            className="text-xs font-bold w-10 text-center text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-indigo-400 focus:bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none py-0.5"
        />
    );
};

CartQtyInput.propTypes = {
    value: PropTypes.number.isRequired,
    maxStock: PropTypes.number,
    onCommit: PropTypes.func.isRequired,
    toast: PropTypes.func.isRequired,
    decimal: PropTypes.bool,
};

// ── Cart Panel ────────────────────────────────────────────────────────────────
const CartPanel = ({
    cart, discountType, discountValue, totals, interState, noGst,
    onDiscountTypeChange, onDiscountValueChange,
    onUpdateQty, onUpdatePrice, onRemove, onClear, onCheckout, toast
}) => (
    <>
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
            <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-indigo-600" />
                Current Bill
                {cart.length > 0 && <Badge variant="primary">{cart.length}</Badge>}
            </h2>
            {cart.length > 0 && (
                <Button variant="ghost" size="xs" onClick={onClear} className="text-rose-500 hover:text-rose-700 hover:bg-rose-50">
                    Clear
                </Button>
            )}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2 bg-slate-50/40">
            {cart.length === 0 ? (
                <EmptyState icon={ShoppingCart} title="Cart is empty" description="Click products to add them." />
            ) : cart.map(item => (
                <div key={item.id} className="bg-white rounded-xl border border-slate-100 p-3 shadow-sm space-y-2">
                    <div className="flex justify-between items-start gap-2">
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate">{item.name}</p>
                            {item.serialNo && <p className="text-[11px] text-slate-500 font-mono">S/N {item.serialNo}</p>}
                            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                                {item.isVariablePrice ? (
                                    <div className="flex items-center gap-1">
                                        <span className="text-slate-400">₹</span>
                                        <input
                                            type="number"
                                            className="w-20 h-6 text-xs border border-slate-200 rounded-lg px-2 focus:ring-1 focus:ring-indigo-500 outline-none hover:border-indigo-300 transition-colors"
                                            value={item.price}
                                            onChange={e => { const v = Number.parseFloat(e.target.value); onUpdatePrice(item.id, v >= 0 ? e.target.value : '0'); }}
                                            placeholder="0"
                                            min="0"
                                            autoFocus
                                        />
                                    </div>
                                ) : (
                                    <span>₹{item.price}</span>
                                )}
                                <span className="text-slate-300">×</span>
                                <span>{item.quantity}</span>
                            </div>
                        </div>
                        <span className="text-sm font-semibold text-slate-900 flex-shrink-0">
                            ₹{(item.price * item.quantity).toFixed(2)}
                        </span>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-50">
                        <div className="flex items-center gap-1.5">
                            <button onClick={() => onUpdateQty(item.id, item.quantity - 1)}
                                className="h-6 w-6 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors">
                                <Minus className="h-3 w-3" />
                            </button>
                            <CartQtyInput
                                value={item.quantity}
                                maxStock={item.maxStock}
                                onCommit={(n) => onUpdateQty(item.id, n)}
                                toast={toast}
                                decimal={isDecimalUnit(item.unit)}
                            />
                            {item.unit && item.unit !== 'pcs' && <span className="text-[11px] text-slate-500">{item.unit}</span>}
                            <button
                                onClick={() => {
                                    if (item.maxStock !== undefined && item.quantity >= item.maxStock) {
                                        toast({ title: 'Stock limit', description: `Max ${item.maxStock} units.`, type: 'error' });
                                        return;
                                    }
                                    onUpdateQty(item.id, item.quantity + 1);
                                }}
                                disabled={item.maxStock !== undefined && item.quantity >= item.maxStock}
                                className="h-6 w-6 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors disabled:opacity-40"
                            >
                                <Plus className="h-3 w-3" />
                            </button>
                        </div>
                        <button onClick={() => onRemove(item.id)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-colors">
                            <Trash2 className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            ))}
        </div>

        <div className="p-4 border-t border-slate-100 space-y-3 flex-shrink-0 bg-white">
            <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2 py-1">
                    <Select
                        value={discountType}
                        onChange={e => onDiscountTypeChange(e.target.value)}
                        className="h-8 text-xs px-2 flex-shrink-0"
                        style={{ minWidth: '72px', width: 'auto' }}
                        aria-label="Discount type"
                    >
                        <option value="percent">Disc %</option>
                        <option value="amount">Disc ₹</option>
                    </Select>
                    <Input
                        type="number"
                        className="flex-1 h-8 text-xs text-right"
                        value={discountValue}
                        onChange={e => onDiscountValueChange(e.target.value)}
                        placeholder="0"
                        min="0"
                        aria-label="Discount"
                    />
                </div>
                {Number.parseFloat(discountValue) > 0 && discountType === 'percent' && Number.parseFloat(discountValue) > 100 && (
                    <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">Discount can’t be more than 100%. Capped at 100%.</p>
                )}
                {discountType === 'amount' && Number.parseFloat(discountValue) > totals.preDiscountTotal && cart.length > 0 && (
                    <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">Discount is more than the bill. Capped at ₹{totals.preDiscountTotal.toFixed(2)}.</p>
                )}
                {totals.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                        <span>Discount</span>
                        <span>−₹{totals.discountAmount.toFixed(2)}</span>
                    </div>
                )}
                <div className="flex justify-between text-slate-500">
                    <span>{noGst ? 'Subtotal' : 'Taxable value'}</span>
                    <span>₹{totals.taxableValue.toFixed(2)}</span>
                </div>
                {!noGst && (
                    <div className="flex justify-between text-slate-500">
                        <span>{interState ? 'IGST' : 'GST (CGST + SGST)'}</span>
                        <span>₹{totals.totalTax.toFixed(2)}</span>
                    </div>
                )}
                {totals.roundOff !== 0 && (
                    <div className="flex justify-between text-slate-400 text-xs">
                        <span>Round off</span>
                        <span>{totals.roundOff > 0 ? '+' : '−'}₹{Math.abs(totals.roundOff).toFixed(2)}</span>
                    </div>
                )}
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                <span className="text-sm text-slate-500">Total</span>
                <span className="text-2xl font-bold text-indigo-700">₹{totals.grandTotal.toFixed(2)}</span>
            </div>
            <Button
                onClick={onCheckout}
                disabled={cart.length === 0}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/20"
                size="md"
            >
                <Printer className="h-4 w-4" /> Checkout
            </Button>
        </div>
    </>
);

CartPanel.propTypes = {
    cart: PropTypes.array.isRequired,
    discountType: PropTypes.string.isRequired,
    discountValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    totals: PropTypes.object.isRequired,
    interState: PropTypes.bool,
    noGst: PropTypes.bool,
    onDiscountTypeChange: PropTypes.func.isRequired,
    onDiscountValueChange: PropTypes.func.isRequired,
    onUpdateQty: PropTypes.func.isRequired,
    onUpdatePrice: PropTypes.func.isRequired,
    onRemove: PropTypes.func.isRequired,
    onClear: PropTypes.func.isRequired,
    onCheckout: PropTypes.func.isRequired,
    toast: PropTypes.func.isRequired,
};

export default POS;
