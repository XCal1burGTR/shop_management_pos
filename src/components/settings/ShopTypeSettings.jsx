import PropTypes from 'prop-types';
import { Check } from 'lucide-react';
import { PROFILES, FEATURES, featuresForProfile, LEGACY_PROFILE } from '../../lib/profiles';
import { Select } from '../ui/Select';
import { cn } from '../../utils/cn';

/** Change the shop type, or switch single modules on/off. Turning a module off hides it; no data is deleted. */
export const ShopTypeSettings = ({ formData, setField }) => {
    const type = formData.storeType || LEGACY_PROFILE;
    const base = featuresForProfile(type);
    const overrides = formData.features || {};
    const effective = { ...base, ...overrides };

    const toggle = (k) => {
        const next = { ...overrides, [k]: !effective[k] };
        if (next[k] === base[k]) delete next[k];
        setField('features', next);
    };

    return (
        <div className="max-w-2xl space-y-5">
            <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Shop type</span>
                <Select value={type} onChange={(e) => { setField('storeType', e.target.value); setField('features', {}); }}>
                    {Object.entries(PROFILES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                </Select>
                <p className="text-[11px] text-slate-500">Changing the type resets the switches below to that type’s set. Your products and bills are not changed.</p>
            </div>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {Object.entries(FEATURES).map(([k, f]) => (
                    <label key={k} className="flex items-start gap-3 px-4 py-3 cursor-pointer">
                        <input type="checkbox" className="mt-1" checked={Boolean(effective[k])} onChange={() => toggle(k)} />
                        <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                                {f.label}
                                {base[k] && <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full', effective[k] ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}><Check className="h-3 w-3" /> part of {PROFILES[type].label}</span>}
                            </span>
                            <span className="block text-xs text-slate-500">{f.desc}</span>
                        </span>
                    </label>
                ))}
            </div>
            {effective.drugLicence && (
                <div className="space-y-1">
                    <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Drug licence number</span>
                    <input className="flex h-10 w-full rounded-lg px-3 py-2 text-sm border border-slate-200" value={formData.drugLicenceNo || ''} onChange={(e) => setField('drugLicenceNo', e.target.value)} placeholder="e.g. OD-123/20B, 21B" />
                </div>
            )}
        </div>
    );
};

ShopTypeSettings.propTypes = { formData: PropTypes.object.isRequired, setField: PropTypes.func.isRequired };
export default ShopTypeSettings;
