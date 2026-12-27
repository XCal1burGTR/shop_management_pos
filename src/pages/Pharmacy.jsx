import { useMemo, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import { CalendarClock, ClipboardList, Printer } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { EmptyState } from '../components/ui/EmptyState';
import { isExpired, expiresSoon } from '../lib/stock';
import { printRenderedReceipt } from '../lib/print';
import { cn } from '../utils/cn';

const monthLabel = (ym) => (ym ? new Date(`${ym}-01`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—');

/** Expiry list for all batches, and the Schedule H / H1 sales register. */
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

const Pharmacy = () => {
    const { inventory, orders, settings, features } = useShop();
    const { toast } = useToast();
    const [tab, setTab] = useState(features.batchExpiry ? 'expiry' : 'register');
    const [months, setMonths] = useState(3);
    const [from, setFrom] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
    const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
    const [printing, setPrinting] = useState(false);

    const expiring = useMemo(() => expiryRows(inventory, months), [inventory, months]);

    const register = useMemo(() => {
        const start = new Date(`${from}T00:00:00`).getTime();
        const end = new Date(`${to}T23:59:59`).getTime();
        const rows = [];
        for (const o of orders) {
            if (o.type === 'return' || o.status === 'cancelled') continue;
            const t = new Date(o.date).getTime();
            if (t < start || t > end) continue;
            for (const l of o.items || []) {
                if (!l.schedule) continue;
                rows.push({ date: o.date, bill: o.id, drug: l.name.replace(' (Default)', ''), schedule: l.schedule, batch: l.batchNo || '', expiry: l.expiryDate || '', qty: l.quantity, patient: o.buyer?.patientName || '', doctor: o.buyer?.doctorName || '', reg: o.buyer?.doctorRegNo || '' });
            }
        }
        return rows;
    }, [orders, from, to]);

    useEffect(() => {
        if (!printing) return undefined;
        const t = setTimeout(async () => {
            const res = await printRenderedReceipt(settings, { format: 'a4' });
            setPrinting(false);
            if (!res.ok) toast({ title: 'Didn’t print', description: res.error, type: 'error' });
        }, 300);
        return () => clearTimeout(t);
    }, [printing]); // eslint-disable-line react-hooks/exhaustive-deps

    const tabs = [features.batchExpiry && ['expiry', 'Expiry', CalendarClock], features.scheduleH && ['register', 'Schedule H register', ClipboardList]].filter(Boolean);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-1 bg-slate-100 rounded-xl p-1 w-fit max-w-full">
                {tabs.map(([id, label, Icon]) => (
                    <button key={id} type="button" onClick={() => setTab(id)} className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold', tab === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500')}>
                        <Icon className="h-3.5 w-3.5" /> {label}
                    </button>
                ))}
            </div>

            {tab === 'expiry' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center gap-2 justify-between">
                        <p className="text-sm font-semibold text-slate-900">Expired and expiring stock</p>
                        <label className="text-xs text-slate-500 flex items-center gap-2">Look ahead
                            <select value={months} onChange={(e) => setMonths(Number(e.target.value))} className="h-8 rounded-lg border border-slate-200 px-2 text-xs">
                                {[1, 3, 6].map((m) => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
                            </select>
                        </label>
                    </div>
                    {expiring.length === 0 ? (
                        <EmptyState icon={CalendarClock} title="Nothing expiring" description={`No batch expires in the next ${months} month${months > 1 ? 's' : ''}. Stock without batch details isn’t checked.`} />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm min-w-[560px]">
                                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                                    <tr><th className="text-left px-4 py-2">Medicine</th><th className="text-left px-4 py-2">Batch</th><th className="text-left px-4 py-2">Expiry</th><th className="text-right px-4 py-2">Qty</th><th className="text-left px-4 py-2">Status</th></tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {expiring.map((r, i) => (
                                        <tr key={`${r.product}-${r.batchNo}-${i}`}>
                                            <td className="px-4 py-2">{r.product}{r.variant !== 'Default' ? ` (${r.variant})` : ''}</td>
                                            <td className="px-4 py-2 font-mono text-xs">{r.batchNo}</td>
                                            <td className="px-4 py-2">{monthLabel(r.expiry)}</td>
                                            <td className="px-4 py-2 text-right">{r.quantity}</td>
                                            <td className="px-4 py-2"><span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full', r.expired ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700')}>{r.expired ? 'Expired: can’t be sold' : 'Expiring soon'}</span></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {tab === 'register' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-end gap-3 justify-between">
                        <div className="flex flex-wrap items-end gap-2">
                            <label className="text-xs text-slate-500 space-y-1"><span className="block">From</span><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9" /></label>
                            <label className="text-xs text-slate-500 space-y-1"><span className="block">To</span><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9" /></label>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => setPrinting(true)} disabled={!register.length || printing}><Printer className="h-3.5 w-3.5" /> {printing ? 'Printing…' : 'Print register'}</Button>
                    </div>
                    {register.length === 0 ? (
                        <EmptyState icon={ClipboardList} title="No scheduled drugs sold in these dates" description="Sales of Schedule H, H1 and X medicines appear here with patient and doctor names." />
                    ) : (
                        <div className="overflow-x-auto">
                            <RegisterTable rows={register} />
                        </div>
                    )}
                </div>
            )}

            {printing && createPortal(
                <div className="receipt-print-area">
                    <div style={{ fontFamily: 'Arial, sans-serif', fontSize: '11px' }}>
                        <h2 style={{ margin: '0 0 4px' }}>{settings.storeName} — Schedule H / H1 register</h2>
                        <p style={{ margin: '0 0 8px', color: '#555' }}>{settings.drugLicenceNo ? `Drug licence: ${settings.drugLicenceNo} · ` : ''}{from} to {to}</p>
                        <RegisterTable rows={register} print />
                    </div>
                </div>,
                document.body,
            )}
        </div>
    );
};

const RegisterTable = ({ rows, print = false }) => {
    const th = print ? { border: '1px solid #999', padding: '4px', textAlign: 'left' } : undefined;
    const td = print ? { border: '1px solid #ccc', padding: '4px' } : undefined;
    return (
        <table className={print ? undefined : 'w-full text-sm min-w-[860px]'} style={print ? { width: '100%', borderCollapse: 'collapse' } : undefined}>
            <thead className={print ? undefined : 'bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500'}>
                <tr>{['Date', 'Bill', 'Medicine', 'Sch.', 'Batch', 'Exp.', 'Qty', 'Patient', 'Doctor', 'Reg. no.'].map((h) => <th key={h} style={th} className={print ? undefined : 'text-left px-3 py-2'}>{h}</th>)}</tr>
            </thead>
            <tbody className={print ? undefined : 'divide-y divide-slate-100'}>
                {rows.map((r, i) => (
                    <tr key={`${r.bill}-${i}`}>
                        {[new Date(r.date).toLocaleDateString('en-IN'), r.bill, r.drug, r.schedule, r.batch, r.expiry, r.qty, r.patient, r.doctor, r.reg].map((v, j) => (
                            <td key={j} style={td} className={print ? undefined : 'px-3 py-2'}>{v || '—'}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
};

RegisterTable.propTypes = { rows: PropTypes.array.isRequired, print: PropTypes.bool };

export default Pharmacy;
