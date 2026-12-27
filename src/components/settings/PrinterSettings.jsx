import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { Printer, RefreshCw } from 'lucide-react';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { invoke, hasIpc } from '../../lib/ipc';
import { printRenderedReceipt } from '../../lib/print';
import { Invoice } from '../receipt/Invoice';
import { useToast } from '../../context/ToastContext';

const SAMPLE_ORDER = {
    id: 'TEST-000001', date: new Date().toISOString(), status: 'completed', paymentMethod: 'cash',
    tenderedAmount: 200, changeGiven: 32,
    items: [
        { id: 1, name: 'Test item (Sample)', hsnCode: '1006', quantity: 2, price: 80, gstRate: 5, taxableValue: 160, cgst: 4, sgst: 4, igst: 0, cgstRate: 2.5, sgstRate: 2.5, igstRate: 0, totalTax: 8, lineTotal: 168 },
    ],
    gst: { scheme: 'regular', documentTitle: 'TEST PRINT', interState: false, placeOfSupply: '', hsnSummary: [], totals: { taxableValue: 160, cgst: 4, sgst: 4, igst: 0, totalTax: 8, discountAmount: 0, roundOff: 0, grandTotal: 168 } },
};

const Field = ({ label, hint, children }) => (
    <div className="space-y-1">
        <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label}</span>
        {children}
        {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
);
Field.propTypes = { label: PropTypes.string.isRequired, hint: PropTypes.node, children: PropTypes.node.isRequired };

export const PrinterSettings = ({ formData, setField }) => {
    const { toast } = useToast();
    const [printers, setPrinters] = useState(null); // null = loading
    const [testing, setTesting] = useState(false);

    const loadPrinters = useCallback(async () => {
        setPrinters(null);
        const list = hasIpc ? await invoke('printers:list') : [];
        setPrinters(Array.isArray(list) ? list : []);
    }, []);

    useEffect(() => { loadPrinters(); }, [loadPrinters]);

    const testPrint = () => setTesting(true);

    useEffect(() => {
        if (!testing) return undefined;
        const t = setTimeout(async () => {
            const res = await printRenderedReceipt(formData);
            setTesting(false);
            if (!res.ok) toast({ title: 'Test print failed', description: `${String(res.error).replace(/\.?$/, '.')} Check the printer is on, has paper and is chosen above.`, type: 'error' });
            else if (!res.cancelled) toast({ title: 'Test page sent', description: 'If nothing came out, check the printer name and paper size.', type: 'success' });
        }, 300);
        return () => clearTimeout(t);
    }, [testing]); // eslint-disable-line react-hooks/exhaustive-deps

    const format = formData.receiptFormat || 'a4';
    const mode = formData.printMode || 'dialog';

    return (
        <div className="max-w-xl space-y-4">
            <Field label="Receipt size" hint="Most billing printers use 80 mm rolls. Small handheld ones use 58 mm.">
                <Select value={format} onChange={(e) => setField('receiptFormat', e.target.value)}>
                    <option value="80mm">80 mm thermal roll</option>
                    <option value="58mm">58 mm thermal roll</option>
                    <option value="a4">A4 / Letter invoice</option>
                </Select>
            </Field>

            <Field label="Printer" hint={printers && printers.length === 0 ? 'No printers found. Install the printer’s Windows driver, then press Refresh.' : 'Leave on Default to use the Windows default printer.'}>
                <div className="flex gap-2">
                    <Select value={formData.printerName || ''} onChange={(e) => setField('printerName', e.target.value)} disabled={printers === null} className="flex-1 min-w-0">
                        <option value="">{printers === null ? 'Looking for printers…' : 'Default printer'}</option>
                        {(printers || []).map((p) => <option key={p.name} value={p.name}>{p.displayName}{p.isDefault ? ' (default)' : ''}</option>)}
                        {formData.printerName && printers && !printers.some((p) => p.name === formData.printerName) && (
                            <option value={formData.printerName}>{formData.printerName} (not connected)</option>
                        )}
                    </Select>
                    <Button type="button" variant="outline" size="sm" onClick={loadPrinters} aria-label="Refresh printers" className="h-10">
                        <RefreshCw className="h-3.5 w-3.5" /> Refresh
                    </Button>
                </div>
            </Field>

            <Field label="When you confirm a sale">
                <Select value={mode} onChange={(e) => setField('printMode', e.target.value)}>
                    <option value="silent">Print straight away (fastest, no dialog)</option>
                    <option value="dialog">Show the print dialog</option>
                    <option value="pdf">Open a PDF</option>
                </Select>
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Copies">
                    <Select value={String(formData.printCopies || 1)} onChange={(e) => setField('printCopies', Number(e.target.value))}>
                        {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                </Field>
                <label className="flex items-center gap-2 sm:mt-5 text-sm text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={formData.autoPrint !== false} onChange={(e) => setField('autoPrint', e.target.checked)} />
                    Print every bill automatically
                </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" size="sm" onClick={testPrint} disabled={testing}>
                    <Printer className="h-3.5 w-3.5" /> {testing ? 'Printing…' : 'Print a test receipt'}
                </Button>
                <span className="text-xs text-slate-500">Uses the choices above, even before you save.</span>
            </div>
            <p className="text-xs text-slate-400">Cash drawers that open from the printer aren’t supported yet.</p>

            {testing && createPortal(
                <div className="receipt-print-area"><Invoice order={SAMPLE_ORDER} settings={formData} format={format} /></div>,
                document.body,
            )}
        </div>
    );
};

PrinterSettings.propTypes = { formData: PropTypes.object.isRequired, setField: PropTypes.func.isRequired };
