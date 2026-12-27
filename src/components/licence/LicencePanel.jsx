import { useState } from 'react';
import PropTypes from 'prop-types';
import { KeyRound, Copy, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { Button } from '../ui/Button';
import { useLicence } from '../../context/LicenceContext';
import { useToast } from '../../context/ToastContext';
import { cn } from '../../utils/cn';

/** Licence status + activation form. Used in Settings and on the "trial ended" screen. */
export const LicencePanel = ({ compact = false }) => {
    const { status, error, loading, activate, deactivate } = useLicence();
    const { toast } = useToast();
    const [key, setKey] = useState('');
    const [busy, setBusy] = useState(false);
    const [formError, setFormError] = useState('');

    if (loading) {
        return (
            <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Checking licence">
                <div className="h-16 rounded-xl bg-slate-100" />
                <div className="h-24 rounded-xl bg-slate-100" />
            </div>
        );
    }
    if (error) return <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3">{error}</p>;

    const submit = async (e) => {
        e?.preventDefault?.();
        if (!key.trim()) { setFormError('Paste the licence key you received.'); return; }
        setBusy(true); setFormError('');
        try {
            const res = await activate(key);
            if (res.ok) {
                setKey('');
                toast({ title: 'Licence activated', description: `Thanks, ${res.status?.licence?.name || 'you’re all set'}.`, type: 'success' });
            } else {
                setFormError(res.reason);
            }
        } catch {
            setFormError('Something went wrong while activating. Try again.');
        } finally { setBusy(false); }
    };

    const copyCode = async () => {
        try { await navigator.clipboard.writeText(status.machineId); toast({ title: 'Device code copied', type: 'success' }); }
        catch { toast({ title: 'Couldn’t copy', description: 'Select the code and copy it by hand.', type: 'error' }); }
    };

    const tone = status.state === 'licensed' ? 'emerald' : status.state === 'trial' ? 'indigo' : 'rose';
    const Icon = status.state === 'licensed' ? CheckCircle2 : status.state === 'trial' ? Clock : AlertTriangle;
    let headline = '';
    if (status.state === 'licensed') headline = `Licensed to ${status.licence?.name || 'this shop'}`;
    else if (status.state === 'trial') headline = `Free trial: ${status.trial.daysLeft} day${status.trial.daysLeft === 1 ? '' : 's'} left`;
    else headline = 'Billing is paused';

    let sub = '';
    if (status.state === 'licensed') sub = status.licence?.expiresAt ? `Valid until ${status.licence.expiresAt}.` : 'Lifetime licence.';
    else if (status.state === 'trial') sub = 'Everything works during the trial. Activate any time.';
    else sub = status.reason || 'Activate a licence to keep billing. Your data is safe.';

    return (
        <div className={cn('space-y-4', compact ? 'max-w-md' : 'max-w-xl')}>
            <div className={cn('flex items-start gap-3 p-4 rounded-xl border',
                tone === 'emerald' && 'bg-emerald-50 border-emerald-200',
                tone === 'indigo' && 'bg-indigo-50 border-indigo-200',
                tone === 'rose' && 'bg-rose-50 border-rose-200')}>
                <Icon className={cn('h-5 w-5 mt-0.5 flex-shrink-0', tone === 'emerald' && 'text-emerald-600', tone === 'indigo' && 'text-indigo-600', tone === 'rose' && 'text-rose-600')} />
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{headline}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{sub}</p>
                    {status.state === 'trial' && status.reason && <p className="text-xs text-amber-700 mt-1">Saved key: {status.reason}</p>}
                </div>
            </div>

            {status.state !== 'licensed' && (
                // Not a <form>: this panel sits inside the Settings form, and forms can't nest.
                <div className="space-y-2">
                    <label htmlFor="licence-key" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Licence key</label>
                    <textarea id="licence-key" rows={3} value={key} onChange={(e) => { setKey(e.target.value); setFormError(''); }}
                        placeholder="RTOS1.…" spellCheck={false}
                        aria-invalid={Boolean(formError)}
                        className={cn('w-full px-3 py-2 text-xs font-mono bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none break-all',
                            formError ? 'border-rose-300' : 'border-slate-200')} />
                    {formError && <p className="text-xs text-rose-600">{formError}</p>}
                    {!status.keyConfigured && !status.preview && (
                        <p className="text-xs text-amber-700">This build can’t accept keys yet (no licence public key). See docs/licensing.md.</p>
                    )}
                    <Button type="button" size="sm" disabled={busy} onClick={submit}>
                        {busy ? <><span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" /> Activating…</> : <><KeyRound className="h-3.5 w-3.5" /> Activate</>}
                    </Button>
                </div>
            )}

            {status.machineId && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>Device code:</span>
                    <code className="px-2 py-1 bg-slate-100 rounded-md text-slate-800 select-all">{status.machineId}</code>
                    <button type="button" onClick={copyCode} className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700 font-semibold">
                        <Copy className="h-3 w-3" /> Copy
                    </button>
                    <span className="basis-full text-slate-400">Send this code when you buy, if your key should work on this computer only.</span>
                </div>
            )}

            {status.state === 'licensed' && !compact && (
                <Button type="button" variant="ghost" size="sm" onClick={deactivate}>Remove key from this computer</Button>
            )}
        </div>
    );
};

LicencePanel.propTypes = { compact: PropTypes.bool };

/** Thin banner at the top of the app during the trial or when billing is paused. */
export const LicenceBanner = ({ onOpen }) => {
    const { status } = useLicence() || {};
    if (!status || status.preview || status.state === 'licensed') return null;
    const ended = !status.canBill;
    if (!ended && status.trial.daysLeft > 7) return null; // stay quiet for the first week
    return (
        <div className={cn('flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs border-b',
            ended ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-indigo-50 border-indigo-100 text-indigo-800')}>
            <span>{ended ? 'Trial ended: billing is paused. Your data is safe.' : `Free trial: ${status.trial.daysLeft} day${status.trial.daysLeft === 1 ? '' : 's'} left.`}</span>
            <button type="button" onClick={onOpen} className="font-semibold underline underline-offset-2">Activate licence</button>
        </div>
    );
};

LicenceBanner.propTypes = { onOpen: PropTypes.func.isRequired };
