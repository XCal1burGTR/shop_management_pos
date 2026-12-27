import { useState } from 'react';
import PropTypes from 'prop-types';
import { ShoppingBasket, Store, Pill, BookOpen, Shirt, Smartphone, Check, ChevronLeft, ChevronRight, Upload, Eye, EyeOff, PartyPopper } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { useShop } from '../context/ShopContext';
import { useAuth } from '../context/AuthContext';
import { invoke } from '../lib/ipc';
import { PROFILES, FEATURES, featuresForProfile } from '../lib/profiles';
import { gstinError, stateCodeFromGstin, INDIAN_STATES, GST_SCHEME } from '../lib/gst';
import { SUGGESTED_RATES, makeTaxRate } from '../lib/tax';
import { BRAND } from '../brand';
import { cn } from '../utils/cn';

const ICONS = { ShoppingBasket, Store, Pill, BookOpen, Shirt, Smartphone };
const STEPS = ['Shop type', 'Shop details', 'Logins', 'Printer', 'Finish'];

const Field = ({ label, required, error, hint, children, className }) => (
    <div className={cn('space-y-1', className)}>
        <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label}{required && <span className="text-rose-500"> *</span>}</span>
        {children}
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : hint ? <p className="text-[11px] text-slate-500">{hint}</p> : null}
    </div>
);
Field.propTypes = { label: PropTypes.string.isRequired, required: PropTypes.bool, error: PropTypes.string, hint: PropTypes.string, children: PropTypes.node.isRequired, className: PropTypes.string };

/** First-run setup: shop type, details, logins and printer. Shown once on a new install. */
const SetupWizard = () => {
    const { completeSetup, dismissSetup } = useShop();
    const { changeAdminPassword, createUsers } = useAuth();
    const [step, setStep] = useState(0);
    const [touched, setTouched] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [showPw, setShowPw] = useState(false);
    const [f, setF] = useState({
        storeType: '', storeName: '', phone: '', address: '', gstin: '', stateCode: '', gstRegistered: '', gstScheme: GST_SCHEME.REGULAR, pickedRates: [],
        logo: '', drugLicenceNo: '', adminPw: '', adminPw2: '', cashierName: '', cashierUser: '', cashierPw: '', receiptFormat: '80mm',
    });
    const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
    const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

    const profile = PROFILES[f.storeType];
    const gstMsg = f.gstin ? gstinError(f.gstin) : '';
    const errors = {
        storeType: !f.storeType ? 'Pick the kind of shop.' : '',
        storeName: !f.storeName.trim() ? 'Enter the shop name. It prints on every bill.' : '',
        gstRegistered: !f.gstRegistered ? 'Choose yes or no.' : '',
        gstin: f.gstRegistered === 'yes' && !f.gstin.trim() ? 'Enter the GSTIN from the registration certificate.' : gstMsg,
        phone: f.phone && !/^[0-9+\-\s]{8,15}$/.test(f.phone) ? 'Enter a valid phone number.' : '',
        adminPw: f.adminPw.length < 8 ? 'Use at least 8 characters.' : '',
        adminPw2: f.adminPw2 !== f.adminPw ? 'The two passwords don’t match.' : '',
        cashierUser: !f.cashierUser.trim() ? 'Choose a username for billing.' : f.cashierUser.trim().toLowerCase() === 'administrator' ? 'That name is reserved.' : '',
        cashierPw: f.cashierPw.length < 6 ? 'Use at least 6 characters.' : '',
    };
    const stepFields = [['storeType'], ['storeName', 'gstRegistered', 'gstin', 'phone'], ['adminPw', 'adminPw2', 'cashierUser', 'cashierPw'], [], []];
    const stepValid = (i) => stepFields[i].every((k) => !errors[k]);
    const show = (k) => (touched[k] || touched[`step${step}`]) && errors[k];

    const next = () => {
        setTouched((t) => ({ ...t, [`step${step}`]: true }));
        if (!stepValid(step)) return;
        setStep((s) => Math.min(STEPS.length - 1, s + 1));
    };

    const onLogo = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) { setError('Logo must be under 2 MB.'); return; }
        const r = new FileReader();
        r.onload = () => set('logo', String(r.result));
        r.readAsDataURL(file);
    };

    const finish = async () => {
        setBusy(true); setError('');
        try {
            const pw = await changeAdminPassword(null, f.adminPw);
            if (!pw?.success) throw new Error(pw?.error || 'Couldn’t save the administrator password.');
            const created = await createUsers([{ username: f.cashierUser.trim(), name: f.cashierName.trim() || null, password: f.cashierPw }]);
            if (!created.length) throw new Error('Couldn’t create the billing login. Try another username.');
            completeSetup({
                storeType: f.storeType,
                features: {},
                storeName: f.storeName.trim(), phone: f.phone.trim(), address: f.address.trim(),
                gstin: f.gstin.trim().toUpperCase(), stateCode: f.stateCode || stateCodeFromGstin(f.gstin),
                gstEnabled: f.gstRegistered === 'yes',
                gstScheme: f.gstScheme,
                taxRates: f.gstRegistered === 'yes' && f.gstScheme === GST_SCHEME.REGULAR
                    ? SUGGESTED_RATES.filter((r) => f.pickedRates.includes(r.rate)).map((r) => ({ ...makeTaxRate(r.name, r.rate), rate: r.rate }))
                    : [],
                logo: f.logo, drugLicenceNo: f.drugLicenceNo.trim(),
                ...(profile?.defaults || {}),
                receiptFormat: f.receiptFormat,
            });
            void invoke('backup:now');
            setDone(true);
        } catch (e) {
            setError(e.message);
        } finally { setBusy(false); }
    };

    if (done) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
                <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-card p-6 sm:p-8 text-center space-y-4">
                    <div className="h-14 w-14 rounded-2xl bg-emerald-50 flex items-center justify-center mx-auto"><PartyPopper className="h-7 w-7 text-emerald-600" /></div>
                    <h1 className="text-xl font-bold text-slate-900">{f.storeName} is ready</h1>
                    <p className="text-sm text-slate-500">Sign in as <b>{f.cashierUser.trim()}</b> to start billing. Add your products first under Products. The administrator login manages staff and settings.</p>
                    <Button className="w-full" onClick={dismissSetup}>Go to sign in</Button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 flex flex-col">
            <header className="px-4 sm:px-8 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center gap-3 justify-between">
                <div>
                    <p className="text-xs font-semibold text-indigo-600 uppercase tracking-wide">Welcome to {BRAND.productName}</p>
                    <h1 className="text-lg font-bold text-slate-900">Let’s set up your shop</h1>
                </div>
                <ol className="flex flex-wrap gap-1.5" aria-label="Setup steps">
                    {STEPS.map((label, i) => (
                        <li key={label} className={cn('flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold',
                            i === step ? 'bg-indigo-600 text-white' : i < step ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                            {i < step ? <Check className="h-3 w-3" /> : <span>{i + 1}</span>}
                            <span className="hidden sm:inline">{label}</span>
                        </li>
                    ))}
                </ol>
            </header>

            <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-8 py-6">
                {step === 0 && (
                    <section className="space-y-4">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">What kind of shop is it?</h2>
                            <p className="text-sm text-slate-500">This decides which features you see. You can change it later in Settings.</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" role="radiogroup" aria-label="Shop type">
                            {Object.entries(PROFILES).map(([id, p]) => {
                                const Icon = ICONS[p.icon] || Store;
                                const active = f.storeType === id;
                                return (
                                    <button key={id} type="button" role="radio" aria-checked={active} onClick={() => set('storeType', id)}
                                        className={cn('text-left p-4 rounded-xl border-2 bg-white transition-all flex gap-3 items-start',
                                            active ? 'border-indigo-500 shadow-md shadow-indigo-500/10' : 'border-slate-200 hover:border-indigo-300')}>
                                        <span className={cn('h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0', active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600')}><Icon className="h-5 w-5" /></span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-semibold text-slate-900">{p.label}</span>
                                            <span className="block text-xs text-slate-500 mt-0.5">{p.desc}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        {touched.step0 && errors.storeType && <p className="text-xs text-rose-600">{errors.storeType}</p>}
                        {profile && (
                            <div className="p-4 rounded-xl bg-white border border-slate-200">
                                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Turned on for {profile.label}</p>
                                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                                    {profile.features.map((k) => (
                                        <li key={k} className="flex gap-2 text-sm text-slate-700"><Check className="h-4 w-4 text-emerald-600 flex-shrink-0 mt-0.5" />{FEATURES[k].label}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </section>
                )}

                {step === 1 && (
                    <section className="space-y-4">
                        <h2 className="text-base font-bold text-slate-900">Shop details</h2>
                        <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-5">
                            <div className="space-y-2">
                                <div className="aspect-square w-32 md:w-full rounded-xl bg-white border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden">
                                    {f.logo ? <img src={f.logo} alt="Shop logo" className="w-full h-full object-cover" /> : <span className="text-xs text-slate-400 p-2 text-center">No logo yet (optional)</span>}
                                </div>
                                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 cursor-pointer">
                                    <Upload className="h-3.5 w-3.5" /> {f.logo ? 'Change logo' : 'Upload logo'}
                                    <input type="file" accept="image/*" className="hidden" onChange={onLogo} />
                                </label>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                                <Field label="Shop name" required error={show('storeName')} className="sm:col-span-2">
                                    <Input value={f.storeName} onChange={(e) => set('storeName', e.target.value)} onBlur={() => touch('storeName')} placeholder="e.g. Sharma General Store" autoFocus />
                                </Field>
                                <Field label="Phone" error={show('phone')}>
                                    <Input value={f.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value)} onBlur={() => touch('phone')} placeholder="98xxxxxxxx" />
                                </Field>
                                <Field label="Is the shop registered for GST?" required error={show('gstRegistered')} className="sm:col-span-2">
                                    <div className="flex gap-2" role="radiogroup" aria-label="Is the shop registered for GST?">
                                        {[['yes', 'Yes, registered'], ['no', 'No, not registered']].map(([v, label]) => (
                                            <button key={v} type="button" role="radio" aria-checked={f.gstRegistered === v} onClick={() => set('gstRegistered', v)}
                                                className={cn('flex-1 h-10 rounded-lg border text-sm font-medium', f.gstRegistered === v ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    {f.gstRegistered === 'no' && <p className="text-[11px] text-slate-500 mt-1">Bills will be plain bills with no GST. You can turn GST on later in Settings.</p>}
                                </Field>
                                {f.gstRegistered === 'yes' && (
                                    <>
                                        <Field label="Registration type">
                                            <Select value={f.gstScheme} onChange={(e) => set('gstScheme', e.target.value)}>
                                                <option value={GST_SCHEME.REGULAR}>Regular (charge GST)</option>
                                                <option value={GST_SCHEME.COMPOSITION}>Composition (no GST on bills)</option>
                                            </Select>
                                        </Field>
                                        <Field label="GSTIN" required error={show('gstin')}>
                                            <Input value={f.gstin} maxLength={15} onChange={(e) => set('gstin', e.target.value.toUpperCase().replaceAll(' ', ''))} onBlur={() => touch('gstin')} placeholder="21ABCDE1234F1Z5" />
                                        </Field>
                                        {f.gstScheme === GST_SCHEME.REGULAR && (
                                            <Field label="GST rates your products use" className="sm:col-span-2"
                                                hint={f.pickedRates.length ? 'You can rename, change or add rates later in Settings > GST.' : 'None picked yet: bills carry no GST until you add rates in Settings > GST.'}>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {SUGGESTED_RATES.map((r) => {
                                                        const on = f.pickedRates.includes(r.rate);
                                                        return (
                                                            <button key={r.rate} type="button" aria-pressed={on}
                                                                onClick={() => set('pickedRates', on ? f.pickedRates.filter((x) => x !== r.rate) : [...f.pickedRates, r.rate])}
                                                                className={cn('inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-full border', on ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600')}>
                                                                {on && <Check className="h-3 w-3" />}{r.name}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </Field>
                                        )}
                                    </>
                                )}
                                <Field label="State" hint="Used to decide CGST + SGST or IGST.">
                                    <Select value={f.stateCode || stateCodeFromGstin(f.gstin)} onChange={(e) => set('stateCode', e.target.value)}>
                                        <option value="">Choose state</option>
                                        {Object.entries(INDIAN_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                                    </Select>
                                </Field>
                                <Field label="Address" className="sm:col-span-2">
                                    <Input value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Shop no., market, city, PIN" />
                                </Field>
                                {f.storeType === 'medicine' && (
                                    <Field label="Drug licence number" className="sm:col-span-2" hint="Printed on every bill.">
                                        <Input value={f.drugLicenceNo} onChange={(e) => set('drugLicenceNo', e.target.value)} placeholder="e.g. OD-123/20B, 21B" />
                                    </Field>
                                )}
                            </div>
                        </div>
                    </section>
                )}

                {step === 2 && (
                    <section className="space-y-5 max-w-xl">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">Logins</h2>
                            <p className="text-sm text-slate-500">The administrator manages staff, settings and backups. Billing is done with a staff login.</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-white border border-slate-200 rounded-xl">
                            <p className="sm:col-span-2 text-sm font-semibold text-slate-800">Administrator (username: Administrator)</p>
                            <Field label="Password" required error={show('adminPw')}>
                                <div className="relative">
                                    <Input type={showPw ? 'text' : 'password'} value={f.adminPw} onChange={(e) => set('adminPw', e.target.value)} onBlur={() => touch('adminPw')} autoComplete="new-password" className="pr-10" />
                                    <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide passwords' : 'Show passwords'}>{showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                                </div>
                            </Field>
                            <Field label="Type it again" required error={show('adminPw2')}>
                                <Input type={showPw ? 'text' : 'password'} value={f.adminPw2} onChange={(e) => set('adminPw2', e.target.value)} onBlur={() => touch('adminPw2')} autoComplete="new-password" />
                            </Field>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-white border border-slate-200 rounded-xl">
                            <p className="sm:col-span-2 text-sm font-semibold text-slate-800">Your billing login</p>
                            <Field label="Name">
                                <Input value={f.cashierName} onChange={(e) => set('cashierName', e.target.value)} placeholder="e.g. Ravi" />
                            </Field>
                            <Field label="Username" required error={show('cashierUser')}>
                                <Input value={f.cashierUser} onChange={(e) => set('cashierUser', e.target.value.replaceAll(' ', ''))} onBlur={() => touch('cashierUser')} placeholder="e.g. ravi" autoComplete="off" />
                            </Field>
                            <Field label="Password" required error={show('cashierPw')}>
                                <Input type={showPw ? 'text' : 'password'} value={f.cashierPw} onChange={(e) => set('cashierPw', e.target.value)} onBlur={() => touch('cashierPw')} autoComplete="new-password" />
                            </Field>
                        </div>
                    </section>
                )}

                {step === 3 && (
                    <section className="space-y-4 max-w-xl">
                        <h2 className="text-base font-bold text-slate-900">What do you print bills on?</h2>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {[['80mm', '80 mm roll', 'Most billing printers'], ['58mm', '58 mm roll', 'Small or handheld printers'], ['a4', 'A4 paper', 'Office printer']].map(([id, label, desc]) => (
                                <button key={id} type="button" onClick={() => set('receiptFormat', id)}
                                    className={cn('p-4 rounded-xl border-2 bg-white text-left', f.receiptFormat === id ? 'border-indigo-500' : 'border-slate-200 hover:border-indigo-300')}>
                                    <span className="block text-sm font-semibold text-slate-900">{label}</span>
                                    <span className="block text-xs text-slate-500">{desc}</span>
                                </button>
                            ))}
                        </div>
                        <p className="text-xs text-slate-500">Pick the printer itself and test it later in Settings &gt; Printing.</p>
                    </section>
                )}

                {step === 4 && (
                    <section className="space-y-4 max-w-xl">
                        <h2 className="text-base font-bold text-slate-900">Check and finish</h2>
                        <dl className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-sm">
                            {[
                                ['Shop type', profile?.label],
                                ['Shop name', f.storeName],
                                ['GST', f.gstRegistered === 'yes' ? f.gstin : 'Not registered'],
                                ['State', INDIAN_STATES[f.stateCode || stateCodeFromGstin(f.gstin)] || 'Not set'],
                                ['Bills', f.gstRegistered !== 'yes' ? 'Plain bill, no GST' : f.gstScheme === GST_SCHEME.COMPOSITION ? 'Bill of supply (no GST)' : f.pickedRates.length ? 'Tax invoice with GST' : 'No GST until rates are added'],
                                ...(f.gstRegistered === 'yes' && f.gstScheme === GST_SCHEME.REGULAR ? [['GST rates', f.pickedRates.length ? [...f.pickedRates].sort((a, b) => a - b).map((n) => `${n}%`).join(', ') : 'None yet']] : []),
                                ['Billing login', f.cashierUser],
                                ['Receipt', { '80mm': '80 mm roll', '58mm': '58 mm roll', a4: 'A4' }[f.receiptFormat]],
                            ].map(([k, v]) => (
                                <div key={k} className="flex flex-wrap justify-between gap-2 px-4 py-2.5"><dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-900 text-right break-all">{v}</dd></div>
                            ))}
                        </dl>
                        <p className="text-xs text-slate-500">Features on: {Object.entries(featuresForProfile(f.storeType)).filter(([, on]) => on).map(([k]) => FEATURES[k].label).join(', ')}.</p>
                        <p className="text-xs text-slate-500">Your {14}-day free trial starts now.</p>
                        {error && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
                    </section>
                )}
            </main>

            <footer className="sticky bottom-0 bg-white border-t border-slate-200 px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
                <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || busy}>
                    <ChevronLeft className="h-4 w-4" /> Back
                </Button>
                {step < STEPS.length - 1 ? (
                    <Button type="button" onClick={next}>Next <ChevronRight className="h-4 w-4" /></Button>
                ) : (
                    <Button type="button" onClick={finish} disabled={busy}>{busy ? 'Setting up…' : 'Finish setup'}</Button>
                )}
            </footer>
        </div>
    );
};

export default SetupWizard;
