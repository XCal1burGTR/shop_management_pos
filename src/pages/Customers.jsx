import { useMemo, useState } from 'react';
import { Users, Search, Plus, Pencil, Trash2 } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal, ModalBody, ModalFooter } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { gstinError } from '../lib/gst';
import { chargesGst } from '../lib/tax';

const EMPTY = { id: null, name: '', phone: '', gstin: '', address: '' };
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const Customers = () => {
    const { customers, upsertCustomer, deleteCustomer, settings } = useShop();
    const showGst = chargesGst(settings);
    const { toast } = useToast();
    const [q, setQ] = useState('');
    const [edit, setEdit] = useState(null);
    const [del, setDel] = useState(null);
    const [touched, setTouched] = useState(false);

    const list = useMemo(() => {
        const t = q.trim().toLowerCase();
        const rows = [...customers].sort((a, b) => (b.lastBillAt || b.createdAt || '').localeCompare(a.lastBillAt || a.createdAt || ''));
        return t ? rows.filter((c) => [c.name, c.phone, c.gstin].some((x) => x?.toLowerCase().includes(t))) : rows;
    }, [customers, q]);

    const errors = edit ? {
        name: !edit.name.trim() && !edit.phone.trim() ? 'Enter a name or a phone number.' : '',
        phone: edit.phone && !/^\+?[0-9]{8,13}$/.test(edit.phone) ? 'Enter a valid phone number.' : '',
        gstin: edit.gstin ? gstinError(edit.gstin) : '',
        dup: edit.phone && customers.some((c) => c.phone === edit.phone && c.id !== edit.id) ? 'Another customer already has this phone number.' : '',
    } : {};
    const invalid = Object.values(errors).some(Boolean);

    const save = () => {
        setTouched(true);
        if (invalid) return;
        upsertCustomer({ ...edit, name: edit.name.trim(), phone: edit.phone.trim(), gstin: edit.gstin.trim(), address: edit.address.trim() });
        toast({ title: edit.id ? 'Customer updated' : 'Customer added', description: edit.name || edit.phone, type: 'success' });
        setEdit(null); setTouched(false);
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={showGst ? 'Search by name, phone or GSTIN' : 'Search by name or phone'} className="pl-9" aria-label="Search customers" />
                </div>
                <Button onClick={() => { setEdit({ ...EMPTY }); setTouched(false); }}><Plus className="h-4 w-4" /> Add customer</Button>
            </div>

            {customers.length === 0 ? (
                <EmptyState icon={Users} title="No customers yet" description="Customers are saved when you enter a phone number at checkout, or add one here." />
            ) : list.length === 0 ? (
                <EmptyState icon={Search} title={`No customer matches “${q}”`} description="Try part of the phone number, or clear the search." />
            ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[640px]">
                            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="text-left px-4 py-2.5">Customer</th>
                                    {showGst && <th className="text-left px-4 py-2.5">GSTIN</th>}
                                    <th className="text-right px-4 py-2.5">Bills</th>
                                    <th className="text-right px-4 py-2.5">Spent</th>
                                    <th className="text-left px-4 py-2.5">Last bill</th>
                                    <th className="px-4 py-2.5" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {list.map((c) => (
                                    <tr key={c.id}>
                                        <td className="px-4 py-2.5"><p className="font-medium text-slate-900">{c.name || 'No name'}</p><p className="text-xs text-slate-500">{c.phone}</p></td>
                                        {showGst && <td className="px-4 py-2.5 text-xs font-mono text-slate-600">{c.gstin || '—'}</td>}
                                        <td className="px-4 py-2.5 text-right">{c.bills || 0}</td>
                                        <td className="px-4 py-2.5 text-right">₹{(c.totalSpent || 0).toFixed(2)}</td>
                                        <td className="px-4 py-2.5 text-xs text-slate-500">{fmtDate(c.lastBillAt)}</td>
                                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                            <Button size="xs" variant="ghost" onClick={() => { setEdit({ ...EMPTY, ...c }); setTouched(false); }} aria-label={`Edit ${c.name || c.phone}`}><Pencil className="h-3.5 w-3.5" /></Button>
                                            <Button size="xs" variant="ghost" onClick={() => setDel(c)} aria-label={`Delete ${c.name || c.phone}`}><Trash2 className="h-3.5 w-3.5 text-rose-500" /></Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit customer' : 'Add customer'} size="sm">
                {edit && (
                    <>
                        <ModalBody className="space-y-3">
                            {[['name', 'Name', 'e.g. Priya Das'], ['phone', 'Phone', '98xxxxxxxx'], ['gstin', 'GSTIN (business customers)', '21ABCDE1234F1Z5'], ['address', 'Address', 'Optional']].filter(([k]) => showGst || k !== 'gstin').map(([k, label, ph]) => (
                                <div key={k} className="space-y-1">
                                    <label htmlFor={`cust-${k}`} className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label}</label>
                                    <Input id={`cust-${k}`} value={edit[k] || ''} placeholder={ph}
                                        onChange={(e) => setEdit({ ...edit, [k]: k === 'gstin' ? e.target.value.toUpperCase().replaceAll(' ', '') : k === 'phone' ? e.target.value.replaceAll(/[^0-9+]/g, '') : e.target.value })} />
                                    {touched && errors[k] && <p className="text-[11px] text-rose-600">{errors[k]}</p>}
                                    {touched && k === 'phone' && errors.dup && <p className="text-[11px] text-rose-600">{errors.dup}</p>}
                                </div>
                            ))}
                        </ModalBody>
                        <ModalFooter>
                            <Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                            <Button onClick={save}>Save</Button>
                        </ModalFooter>
                    </>
                )}
            </Modal>

            <Modal isOpen={!!del} onClose={() => setDel(null)} title="Delete customer?" size="sm">
                {del && (
                    <>
                        <ModalBody><p className="text-sm text-slate-600">{del.name || del.phone} will be removed from the list. Their past bills stay as they are.</p></ModalBody>
                        <ModalFooter>
                            <Button variant="ghost" onClick={() => setDel(null)}>Keep</Button>
                            <Button variant="danger" onClick={() => { deleteCustomer(del.id); setDel(null); toast({ title: 'Customer deleted', type: 'info' }); }}>Delete</Button>
                        </ModalFooter>
                    </>
                )}
            </Modal>
        </div>
    );
};

export default Customers;
