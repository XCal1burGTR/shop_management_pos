import { useMemo, useState } from 'react';
import { Truck, Plus, Trash2, Save } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { EmptyState } from '../components/ui/EmptyState';
import { cn } from '../utils/cn';

const blankItem = () => ({ key: Math.random().toString(36).slice(2), productId: '', variantName: '', quantity: '', unitCost: '', batchNo: '', expiry: '' });
const today = () => new Date().toISOString().slice(0, 10);

/** Record a supplier bill: everything on it goes into stock with its cost (and batch/expiry for medicines). */
const Purchases = () => {
    const { inventory, purchases, recordPurchase, features } = useShop();
    const { toast } = useToast();
    const [supplier, setSupplier] = useState('');
    const [billNo, setBillNo] = useState('');
    const [billDate, setBillDate] = useState(today());
    const [items, setItems] = useState([blankItem()]);
    const [touched, setTouched] = useState(false);

    const stockable = useMemo(() => inventory.filter((p) => !p.isVariablePrice).sort((a, b) => a.name.localeCompare(b.name)), [inventory]);
    const suppliers = useMemo(() => [...new Set(purchases.map((p) => p.supplier).filter(Boolean))], [purchases]);

    const setItem = (key, patch) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
    const rowError = (it) => {
        if (!it.productId) return 'Pick a product.';
        if (!(Number(it.quantity) > 0)) return 'Enter the quantity.';
        if (Number(it.unitCost) < 0 || it.unitCost === '') return 'Enter the cost per unit.';
        if (features.batchExpiry && (!it.batchNo || !it.expiry)) return 'Enter batch and expiry.';
        return '';
    };
    const filled = items.filter((it) => it.productId || it.quantity || it.unitCost);
    const errors = filled.map(rowError);
    const total = filled.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitCost) || 0), 0);

    const save = () => {
        setTouched(true);
        if (!filled.length) { toast({ title: 'Add at least one item', type: 'error' }); return; }
        if (errors.some(Boolean)) return;
        const res = recordPurchase({
            supplier: supplier.trim(), billNo: billNo.trim(), billDate,
            items: filled.map((it) => ({ productId: Number(it.productId) || it.productId, variantName: it.variantName || 'Default', quantity: Number(it.quantity), unitCost: Number(it.unitCost), batchNo: it.batchNo, expiry: it.expiry })),
        });
        if (!res) { toast({ title: 'Nothing was saved', description: 'Check the items and try again.', type: 'error' }); return; }
        toast({ title: 'Purchase saved', description: `${filled.length} item${filled.length > 1 ? 's' : ''} added to stock · ₹${res.total.toFixed(2)}`, type: 'success' });
        setSupplier(''); setBillNo(''); setBillDate(today()); setItems([blankItem()]); setTouched(false);
    };

    return (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">New supplier bill</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                        <label htmlFor="pur-sup" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Supplier</label>
                        <Input id="pur-sup" list="pur-suppliers" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Gupta Distributors" />
                        <datalist id="pur-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
                    </div>
                    <div className="space-y-1">
                        <label htmlFor="pur-bill" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Bill no.</label>
                        <Input id="pur-bill" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="Supplier’s invoice no." />
                    </div>
                    <div className="space-y-1">
                        <label htmlFor="pur-date" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Bill date</label>
                        <Input id="pur-date" type="date" value={billDate} max={today()} onChange={(e) => setBillDate(e.target.value)} />
                    </div>
                </div>

                {stockable.length === 0 ? (
                    <EmptyState icon={Truck} title="Add products first" description="Create your products in Products, then record supplier bills here to add stock." />
                ) : (
                    <div className="space-y-2">
                        {items.map((it) => {
                            const product = stockable.find((p) => String(p.id) === String(it.productId));
                            const variants = product ? Object.keys(product.variants || { Default: {} }) : [];
                            const err = touched && (it.productId || it.quantity || it.unitCost) ? rowError(it) : '';
                            return (
                                <div key={it.key} className={cn('p-3 rounded-xl border space-y-2', err ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200')}>
                                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] gap-2">
                                        <Select value={it.productId} aria-label="Product" onChange={(e) => {
                                            const p = stockable.find((x) => String(x.id) === e.target.value);
                                            const first = p ? Object.keys(p.variants || { Default: {} })[0] : '';
                                            setItem(it.key, { productId: e.target.value, variantName: first, unitCost: p?.variants?.[first]?.avgCost ? String(Math.round(p.variants[first].avgCost * 100) / 100) : '' });
                                        }}>
                                            <option value="">Choose product</option>
                                            {stockable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                        </Select>
                                        <Select value={it.variantName} aria-label="Variant" onChange={(e) => setItem(it.key, { variantName: e.target.value })} disabled={variants.length <= 1}>
                                            {variants.length === 0 && <option value="">—</option>}
                                            {variants.map((v) => <option key={v} value={v}>{v}</option>)}
                                        </Select>
                                        <Button type="button" variant="ghost" size="icon-sm" onClick={() => setItems((l) => (l.length > 1 ? l.filter((x) => x.key !== it.key) : [blankItem()]))} aria-label="Remove item"><Trash2 className="h-4 w-4 text-rose-500" /></Button>
                                    </div>
                                    <div className={cn('grid gap-2', features.batchExpiry ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
                                        <Input type="number" min="0" step="any" value={it.quantity} onChange={(e) => setItem(it.key, { quantity: e.target.value })} placeholder={`Qty${product?.unit && product.unit !== 'pcs' ? ` (${product.unit})` : ''}`} aria-label="Quantity" />
                                        <Input type="number" min="0" step="any" value={it.unitCost} onChange={(e) => setItem(it.key, { unitCost: e.target.value })} placeholder="Cost per unit ₹" aria-label="Cost per unit" />
                                        {features.batchExpiry && <Input value={it.batchNo} onChange={(e) => setItem(it.key, { batchNo: e.target.value.toUpperCase() })} placeholder="Batch no." aria-label="Batch number" />}
                                        {features.batchExpiry && <Input type="month" value={it.expiry} onChange={(e) => setItem(it.key, { expiry: e.target.value })} aria-label="Expiry month" />}
                                    </div>
                                    {err && <p className="text-[11px] text-rose-600">{err}</p>}
                                </div>
                            );
                        })}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <Button type="button" variant="outline" size="sm" onClick={() => setItems((l) => [...l, blankItem()])}><Plus className="h-3.5 w-3.5" /> Add item</Button>
                            <div className="flex items-center gap-3">
                                <span className="text-sm text-slate-600">Total <b className="text-slate-900">₹{total.toFixed(2)}</b></span>
                                <Button type="button" onClick={save}><Save className="h-4 w-4" /> Save and add to stock</Button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
                <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Recent supplier bills</div>
                {purchases.length === 0 ? (
                    <p className="p-4 text-sm text-slate-500">No supplier bills recorded yet.</p>
                ) : (
                    <ul className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
                        {purchases.slice(0, 50).map((p) => (
                            <li key={p.id} className="px-4 py-2.5 text-sm flex justify-between gap-3">
                                <span className="min-w-0">
                                    <span className="block font-medium text-slate-800 truncate">{p.supplier || 'Supplier not named'}</span>
                                    <span className="block text-xs text-slate-500">{p.billNo ? `Bill ${p.billNo} · ` : ''}{p.billDate} · {p.items.length} item{p.items.length > 1 ? 's' : ''}</span>
                                </span>
                                <span className="font-semibold text-slate-900 whitespace-nowrap">₹{p.total.toFixed(2)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default Purchases;
