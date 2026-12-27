import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Undo2 } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { useShop } from '../../context/ShopContext';

/** Take items back against a bill. Restocks them and saves a credit note. */
export const ReturnModal = ({ order, onClose, onDone }) => {
    const { processReturn, returnedQuantities } = useShop();
    const [qty, setQty] = useState({});
    const [method, setMethod] = useState('cash');
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');

    useEffect(() => { setQty({}); setMethod(order?.paymentMethod || 'cash'); setReason(''); setError(''); }, [order]);
    if (!order) return null;

    const already = returnedQuantities(order.id);
    const lines = (order.items || []).map((l, index) => ({ ...l, index, left: Math.max(0, (l.quantity || 0) - (already[index] || 0)) }));
    const chosen = lines.filter((l) => Number(qty[l.index]) > 0);
    const refund = chosen.reduce((s, l) => s + (Number(l.lineTotal ?? (l.itemTotal + l.itemGst)) || 0) * (Number(qty[l.index]) / l.quantity), 0);

    const submit = () => {
        const bad = chosen.find((l) => Number(qty[l.index]) > l.left);
        if (!chosen.length) return setError('Enter how many of each item are coming back.');
        if (bad) return setError(`Only ${bad.left} of ${bad.name} can be returned.`);
        const note = processReturn(order.id, chosen.map((l) => ({ index: l.index, quantity: Number(qty[l.index]) })), method, reason.trim());
        if (!note) return setError('Nothing could be returned. The bill may already be fully returned.');
        onDone(note);
    };

    return (
        <Modal isOpen={!!order} onClose={onClose} title={`Return items · Bill ${order.id}`} size="lg">
            <ModalBody className="space-y-4 max-h-[70vh] overflow-y-auto">
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {lines.map((l) => (
                        <li key={l.index} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                            <div className="min-w-0 flex-1 basis-48">
                                <p className="text-sm font-medium text-slate-800 truncate">{l.name.replace(' (Default)', '')}</p>
                                <p className="text-xs text-slate-500">Sold {l.quantity}{already[l.index] ? ` · ${already[l.index]} already returned` : ''}{l.serialNo ? ` · S/N ${l.serialNo}` : ''}</p>
                            </div>
                            {l.left > 0 ? (
                                <Input type="number" min="0" max={l.left} step="any" value={qty[l.index] ?? ''} placeholder="0" aria-label={`Quantity of ${l.name} to return`}
                                    onChange={(e) => { setError(''); setQty({ ...qty, [l.index]: e.target.value }); }} className="w-24 h-9 text-center" />
                            ) : <span className="text-xs text-slate-400">Fully returned</span>}
                        </li>
                    ))}
                </ul>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                        <span className="block">Refund by</span>
                        <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                            <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option>
                        </Select>
                    </label>
                    <label className="space-y-1 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                        <span className="block">Reason (optional)</span>
                        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Size exchange, damaged" />
                    </label>
                </div>
                <p className="text-sm text-slate-700">Refund about <b>₹{refund.toFixed(2)}</b>. Items go back into stock and a credit note is saved in Order History.</p>
                {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
            </ModalBody>
            <ModalFooter>
                <Button variant="ghost" onClick={onClose}>Cancel</Button>
                <Button onClick={submit}><Undo2 className="h-4 w-4" /> Save return</Button>
            </ModalFooter>
        </Modal>
    );
};

ReturnModal.propTypes = { order: PropTypes.object, onClose: PropTypes.func.isRequired, onDone: PropTypes.func.isRequired };
export default ReturnModal;
