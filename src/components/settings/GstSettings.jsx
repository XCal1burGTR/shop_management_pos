import PropTypes from 'prop-types';
import { Plus, Trash2, Info, AlertTriangle, Percent } from 'lucide-react';
import { INDIAN_STATES, GST_SCHEME, stateCodeFromGstin } from '../../lib/gst';
import { SUGGESTED_RATES, makeTaxRate, gstMode, findTaxRate } from '../../lib/tax';
import { Select } from '../ui/Select';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { cn } from '../../utils/cn';

const Label = ({ children }) => <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{children}</span>;
Label.propTypes = { children: PropTypes.node.isRequired };

const Check = ({ checked, onChange, title, desc }) => (
    <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>
            <span className="block text-sm font-semibold text-slate-800">{title}</span>
            <span className="block text-xs text-slate-500">{desc}</span>
        </span>
    </label>
);
Check.propTypes = { checked: PropTypes.bool, onChange: PropTypes.func.isRequired, title: PropTypes.string.isRequired, desc: PropTypes.string };

/** How many products currently point at a rate (by id, or by the same percent). */
const usageOf = (rate, inventory, settings) => {
    let n = 0;
    for (const p of inventory || []) {
        const vs = p?.variants && typeof p.variants === 'object' ? Object.values(p.variants) : [p];
        if (vs.some((v) => findTaxRate({ taxRateId: v?.taxRateId, gstRate: v?.gstRate ?? p?.gstRate }, settings)?.id === rate.id)) n += 1;
    }
    return n;
};

/**
 * Settings -> GST. Edits formData only; nothing applies until the shop presses Save.
 * errors: { rows: { [index]: { name?, rate? } } } from validateTaxRates, shown inline.
 */
export const GstSettings = ({ formData, setField, savedSettings, inventory, errors = {} }) => {
    const enabled = Boolean(formData.gstEnabled);
    const scheme = formData.gstScheme || GST_SCHEME.REGULAR;
    const rates = Array.isArray(formData.taxRates) ? formData.taxRates : [];
    const gstinState = stateCodeFromGstin(formData.gstin);
    const stateMismatch = gstinState && formData.stateCode && gstinState !== formData.stateCode;
    const mode = gstMode({ ...formData, taxRates: rates.filter((r) => String(r.rate ?? '').trim() !== '') });

    const keys = ['gstEnabled', 'gstScheme', 'taxRates', 'stateCode', 'pricesIncludeGst', 'roundOff'];
    const dirty = keys.some((k) => JSON.stringify(formData[k] ?? null) !== JSON.stringify(savedSettings[k] ?? null));

    const setRate = (i, patch) => setField('taxRates', rates.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    const removeRate = (i) => setField('taxRates', rates.filter((_, j) => j !== i));
    const addRate = (name = '', rate = '') => setField('taxRates', [...rates, makeTaxRate(name, rate)]);
    const usedPercents = new Set(rates.map((r) => Number(r.rate)));
    const suggestions = SUGGESTED_RATES.filter((s) => !usedPercents.has(s.rate));

    const summary = {
        [GST_SCHEME.NONE]: enabled
            ? 'No GST rates yet, so bills are plain bills without GST. Add at least one rate to start charging GST.'
            : 'Bills are plain bills. Products, the cart and bills show no GST, HSN or GSTIN.',
        [GST_SCHEME.COMPOSITION]: 'Bills are “Bill of Supply” with no GST charged, as the composition scheme requires.',
        [GST_SCHEME.REGULAR]: 'Bills are tax invoices. Each product picks one of the rates below.',
    }[mode];

    return (
        <div className="max-w-2xl space-y-5">
            {dirty && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm" role="status">
                    <Info className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>You have unsaved GST changes. Press <b>Save Changes</b> to apply them to new bills. Bills already made keep their own tax.</span>
                </div>
            )}

            <Check checked={enabled} onChange={(v) => setField('gstEnabled', v)}
                title="This shop is registered for GST"
                desc="Turn off if the shop has no GST registration. Bills then carry no GST at all." />

            <p className={cn('text-xs px-3 py-2 rounded-lg', mode === GST_SCHEME.REGULAR ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{summary}</p>

            {enabled && (
                <>
                    <div className="space-y-1">
                        <Label>Registration type</Label>
                        <Select value={scheme} onChange={(e) => setField('gstScheme', e.target.value)} aria-label="Registration type">
                            <option value={GST_SCHEME.REGULAR}>Regular: tax invoice with GST</option>
                            <option value={GST_SCHEME.COMPOSITION}>Composition: bill of supply, no GST charged</option>
                        </Select>
                    </div>

                    <div className="space-y-1">
                        <Label>Shop’s state (for place of supply)</Label>
                        <Select value={formData.stateCode || gstinState || ''} onChange={(e) => setField('stateCode', e.target.value)} aria-label="Shop state">
                            <option value="">Choose your state</option>
                            {Object.entries(INDIAN_STATES).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                        </Select>
                        {stateMismatch && <p className="text-[11px] text-amber-600">Your GSTIN says state {gstinState}. Bills use the state you pick here.</p>}
                        {!formData.stateCode && !gstinState && <p className="text-[11px] text-slate-500">Without a state, every bill is treated as same-state (CGST + SGST).</p>}
                    </div>

                    {scheme === GST_SCHEME.REGULAR && (
                        <section className="space-y-2" aria-labelledby="tax-rates-h">
                            <div className="flex items-center justify-between gap-2">
                                <h3 id="tax-rates-h" className="text-sm font-semibold text-slate-800">GST rates</h3>
                                <Button type="button" size="xs" variant="outline" onClick={() => addRate()}><Plus className="h-3.5 w-3.5" /> Add rate</Button>
                            </div>

                            {rates.length === 0 ? (
                                <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 text-center space-y-2">
                                    <Percent className="h-6 w-6 mx-auto text-slate-300" />
                                    <p className="text-sm font-semibold text-slate-700">No GST rates yet</p>
                                    <p className="text-xs text-slate-500">Add the rates your products use. Check each product’s rate with your accountant or the GST rate finder; rates change from time to time.</p>
                                </div>
                            ) : (
                                <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                                    {rates.map((r, i) => {
                                        const err = errors.rows?.[i] || {};
                                        const saved = (savedSettings.taxRates || []).some((s) => s.id === r.id);
                                        const used = saved ? usageOf(r, inventory, savedSettings) : 0;
                                        return (
                                            <li key={r.id} className="p-3 space-y-1">
                                                <div className="flex items-start gap-2">
                                                    <div className="flex-1 min-w-0">
                                                        <Input value={r.name} placeholder="Name, e.g. GST 18%" aria-label={`Name of rate ${i + 1}`} aria-invalid={Boolean(err.name)}
                                                            onChange={(e) => setRate(i, { name: e.target.value })} className="h-9" />
                                                        {err.name && <p className="text-[11px] text-rose-600 mt-1">{err.name}</p>}
                                                    </div>
                                                    <div className="w-28 shrink-0">
                                                        <div className="relative">
                                                            <Input value={r.rate} inputMode="decimal" placeholder="18" aria-label={`Percent of rate ${i + 1}`} aria-invalid={Boolean(err.rate)}
                                                                onChange={(e) => setRate(i, { rate: e.target.value.replaceAll(/[^0-9.]/g, '') })} className="h-9 pr-7 text-right" />
                                                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                                                        </div>
                                                        {err.rate && <p className="text-[11px] text-rose-600 mt-1">{err.rate}</p>}
                                                    </div>
                                                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeRate(i)} aria-label={`Remove ${r.name || 'rate'}`}>
                                                        <Trash2 className="h-4 w-4 text-rose-500" />
                                                    </Button>
                                                </div>
                                                {used > 0 && <p className="text-[11px] text-slate-500">Used by {used} product{used > 1 ? 's' : ''}. Changing the percent changes their new bills.</p>}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}

                            {(savedSettings.taxRates || []).filter((s) => !rates.some((r) => r.id === s.id)).map((s) => {
                                const used = usageOf(s, inventory, savedSettings);
                                return used > 0 && (
                                    <p key={s.id} className="flex items-start gap-1.5 text-xs text-amber-700">
                                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                        Removing {s.name} leaves {used} product{used > 1 ? 's' : ''} without a GST rate. They’ll bill without GST until you pick a rate in Products.
                                    </p>
                                );
                            })}

                            {suggestions.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] text-slate-500">Quick add:</span>
                                    {suggestions.map((s) => (
                                        <button key={s.rate} type="button" onClick={() => addRate(s.name, String(s.rate))}
                                            className="text-xs px-2.5 py-1 rounded-full border border-slate-200 bg-white hover:border-indigo-300 hover:text-indigo-700">
                                            + {s.name}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {scheme === GST_SCHEME.REGULAR && (
                        <Check checked={Boolean(formData.pricesIncludeGst)} onChange={(v) => setField('pricesIncludeGst', v)}
                            title="Selling prices include GST (MRP style)"
                            desc="On: the price you enter is what the customer pays, and GST is worked out inside it. Off: GST is added on top." />
                    )}
                </>
            )}

            <Check checked={formData.roundOff !== false} onChange={(v) => setField('roundOff', v)}
                title="Round the bill total to the rupee"
                desc="The bill shows a round-off line, like most shops." />
        </div>
    );
};

GstSettings.propTypes = {
    formData: PropTypes.object.isRequired,
    setField: PropTypes.func.isRequired,
    savedSettings: PropTypes.object.isRequired,
    inventory: PropTypes.array,
    errors: PropTypes.object,
};
