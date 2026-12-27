import { useState } from 'react';
import { ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

/** Shown after signing in with the default administrator password. Nothing else opens until it's changed. */
export const ForcePasswordChange = () => {
    const { changeAdminPassword, logout } = useAuth();
    const { toast } = useToast();
    const [pw, setPw] = useState('');
    const [confirm, setConfirm] = useState('');
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const tooShort = pw.length > 0 && pw.length < 8;
    const mismatch = confirm.length > 0 && confirm !== pw;

    const submit = async (e) => {
        e.preventDefault();
        if (pw.length < 8) return setError('Use at least 8 characters.');
        if (pw !== confirm) return setError('The two passwords don’t match.');
        setBusy(true); setError('');
        const res = await changeAdminPassword(null, pw);
        setBusy(false);
        if (!res.success) return setError(res.error);
        toast({ title: 'Administrator password set', description: 'Use it next time you sign in as Administrator.', type: 'success' });
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
            <form onSubmit={submit} className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-card p-6 space-y-4">
                <div className="h-11 w-11 rounded-xl bg-indigo-50 flex items-center justify-center">
                    <ShieldCheck className="h-6 w-6 text-indigo-600" />
                </div>
                <div>
                    <h1 className="text-lg font-bold text-slate-900">Set your own administrator password</h1>
                    <p className="text-sm text-slate-500 mt-1">You signed in with the default password that every copy of the app ships with. Choose a new one to protect your shop’s data.</p>
                </div>
                <div className="space-y-1">
                    <label htmlFor="new-admin-pw" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">New password</label>
                    <div className="relative">
                        <Input id="new-admin-pw" type={show ? 'text' : 'password'} value={pw} autoFocus autoComplete="new-password"
                            onChange={(e) => { setPw(e.target.value); setError(''); }} className="pr-10" aria-invalid={tooShort} />
                        <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-label={show ? 'Hide password' : 'Show password'}>
                            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                    </div>
                    {tooShort && <p className="text-[11px] text-rose-600">At least 8 characters.</p>}
                </div>
                <div className="space-y-1">
                    <label htmlFor="confirm-admin-pw" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Type it again</label>
                    <Input id="confirm-admin-pw" type={show ? 'text' : 'password'} value={confirm} autoComplete="new-password"
                        onChange={(e) => { setConfirm(e.target.value); setError(''); }} aria-invalid={mismatch} />
                    {mismatch && <p className="text-[11px] text-rose-600">Doesn’t match yet.</p>}
                </div>
                {error && <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
                <div className="flex flex-wrap gap-2 justify-between">
                    <Button type="button" variant="ghost" onClick={logout}>Sign out</Button>
                    <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
                </div>
            </form>
        </div>
    );
};

export default ForcePasswordChange;
