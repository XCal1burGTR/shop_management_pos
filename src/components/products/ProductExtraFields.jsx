import { useState } from 'react';
import PropTypes from 'prop-types';
import { Wand2 } from 'lucide-react';
import { useShop } from '../../context/ShopContext';
import { UNITS } from '../../lib/profiles';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';

const L = ({ htmlFor, children }) => <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-500 uppercase tracking-wide">{children}</label>;
L.propTypes = { htmlFor: PropTypes.string, children: PropTypes.node };

/** Product fields that only some shop types use (unit, ISBN, Schedule H, warranty...). */
export const ProductExtraFields = ({ value, onChange, idPrefix = 'px' }) => {
    const { features } = useShop();
    const v = value || {};
    const set = (k, val) => onChange({ ...v, [k]: val });
    const any = features.looseItems || features.bookFields || features.scheduleH || features.serials || features.warranty;
    if (!any) return null;
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {features.looseItems && (
                <div className="space-y-1.5">
                    <L htmlFor={`${idPrefix}-unit`}>Sold by</L>
                    <Select id={`${idPrefix}-unit`} value={v.unit || 'pcs'} onChange={(e) => set('unit', e.target.value)}>
                        {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}{u.decimal ? ' (loose)' : ''}</option>)}
                    </Select>
                </div>
            )}
            {features.scheduleH && (
                <div className="space-y-1.5">
                    <L htmlFor={`${idPrefix}-sched`}>Drug schedule</L>
                    <Select id={`${idPrefix}-sched`} value={v.schedule || ''} onChange={(e) => set('schedule', e.target.value)}>
                        <option value="">Not scheduled (OTC)</option>
                        <option value="H">Schedule H</option>
                        <option value="H1">Schedule H1</option>
                        <option value="X">Schedule X</option>
                    </Select>
                </div>
            )}
            {features.bookFields && (
                <>
                    <div className="space-y-1.5">
                        <L htmlFor={`${idPrefix}-isbn`}>ISBN</L>
                        <Input id={`${idPrefix}-isbn`} inputMode="numeric" placeholder="978…" value={v.isbn || ''} onChange={(e) => set('isbn', e.target.value.replaceAll(/[^0-9Xx]/g, '').toUpperCase())} />
                        {v.isbn && ![10, 13].includes(v.isbn.length) && <p className="text-[11px] text-amber-700">ISBNs are 10 or 13 characters.</p>}
                    </div>
                    <div className="space-y-1.5">
                        <L htmlFor={`${idPrefix}-author`}>Author</L>
                        <Input id={`${idPrefix}-author`} value={v.author || ''} onChange={(e) => set('author', e.target.value)} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                        <L htmlFor={`${idPrefix}-pub`}>Publisher</L>
                        <Input id={`${idPrefix}-pub`} value={v.publisher || ''} onChange={(e) => set('publisher', e.target.value)} />
                    </div>
                </>
            )}
            {features.warranty && (
                <div className="space-y-1.5">
                    <L htmlFor={`${idPrefix}-war`}>Warranty (months)</L>
                    <Input id={`${idPrefix}-war`} type="number" min="0" max="120" placeholder="0 = none" value={v.warrantyMonths ?? ''} onChange={(e) => set('warrantyMonths', e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))} />
                </div>
            )}
            {features.serials && (
                <label className="flex items-center gap-2 text-sm text-slate-700 sm:mt-6 cursor-pointer">
                    <input type="checkbox" checked={Boolean(v.trackSerial)} onChange={(e) => set('trackSerial', e.target.checked)} />
                    Ask for IMEI / serial number when sold
                </label>
            )}
        </div>
    );
};

ProductExtraFields.propTypes = { value: PropTypes.object, onChange: PropTypes.func.isRequired, idPrefix: PropTypes.string };

/** Clothing: make one variant per size × colour. */
export const SizeColourGenerator = ({ onGenerate }) => {
    const { features } = useShop();
    const [sizes, setSizes] = useState('');
    const [colours, setColours] = useState('');
    if (!features.sizeColour) return null;
    const split = (t) => t.split(',').map((x) => x.trim()).filter(Boolean);
    const s = split(sizes), c = split(colours);
    const names = s.length && c.length ? s.flatMap((a) => c.map((b) => `${a} / ${b}`)) : (s.length ? s : c);
    return (
        <div className="p-3 rounded-xl border border-indigo-100 bg-indigo-50/40 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Sizes and colours</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="Sizes: S, M, L, XL" className="h-9 text-xs" aria-label="Sizes" />
                <Input value={colours} onChange={(e) => setColours(e.target.value)} placeholder="Colours: Black, Navy" className="h-9 text-xs" aria-label="Colours" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="xs" variant="outline" disabled={!names.length} onClick={() => onGenerate(names)}>
                    <Wand2 className="h-3 w-3" /> Make {names.length || ''} variant{names.length === 1 ? '' : 's'}
                </Button>
                {names.length > 40 && <span className="text-[11px] text-amber-700">That’s a lot of variants. Check the lists.</span>}
            </div>
        </div>
    );
};

SizeColourGenerator.propTypes = { onGenerate: PropTypes.func.isRequired };
