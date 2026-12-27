import { useEffect, useState, useCallback } from 'react';
import { HardDriveDownload, FolderOpen, RotateCcw, Save, ShieldCheck, Upload, FileWarning } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal, ModalBody, ModalFooter } from '../ui/Modal';
import { invoke, hasIpc } from '../../lib/ipc';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

const fmtSize = (b) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (iso) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const kind = (name) => (name.startsWith('auto-') ? 'Daily' : name.startsWith('before-restore') ? 'Before restore' : name.startsWith('before-wipe') ? 'Before wipe' : 'Manual');

export const BackupSettings = () => {
    const { toast } = useToast();
    const { isAdmin } = useAuth();
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [confirm, setConfirm] = useState(null); // { file, info }

    const load = useCallback(async () => {
        setError('');
        try { setList((await invoke('backup:list')) || []); }
        catch { setError('Couldn’t read the backups folder.'); setList([]); }
    }, []);

    useEffect(() => { load(); }, [load]);

    const run = async (label, fn) => {
        setBusy(label);
        try { await fn(); } catch (e) { toast({ title: 'Something went wrong', description: e.message, type: 'error' }); }
        finally { setBusy(''); }
    };

    const backupNow = () => run('now', async () => {
        const res = await invoke('backup:now');
        if (res?.ok) { toast({ title: 'Backup saved', description: 'A copy of all your data is in the backups list.', type: 'success' }); load(); }
    });

    const saveAs = () => run('saveas', async () => {
        const res = await invoke('backup:save-as');
        if (res?.ok) toast({ title: 'Backup copied', description: 'Keep it on a pen drive or in Google Drive too.', type: 'success' });
        else if (res && !res.cancelled) toast({ title: 'Couldn’t save the copy', description: res.error, type: 'error' });
    });

    const askRestore = async (file) => {
        const info = await invoke('backup:inspect', file);
        if (!info?.ok) { toast({ title: 'Can’t restore this file', description: info?.error, type: 'error' }); return; }
        setConfirm({ file, info });
    };

    const pickFile = () => run('pick', async () => {
        const res = await invoke('backup:pick');
        if (!res?.ok) return;
        if (!res.info?.ok) { toast({ title: 'Can’t restore this file', description: res.info?.error, type: 'error' }); return; }
        setConfirm({ file: res.file, info: res.info });
    });

    const doRestore = () => run('restore', async () => {
        const res = await invoke('backup:restore', confirm.file);
        if (res?.ok) {
            toast({ title: 'Backup restored', description: 'The app is reloading with the restored data.', type: 'success' });
            setConfirm(null);
        } else {
            toast({ title: 'Restore failed', description: res?.error || 'Your current data is unchanged.', type: 'error' });
        }
    });

    if (!hasIpc) return <p className="text-sm text-slate-500">Backups are available in the desktop app.</p>;

    return (
        <div className="max-w-2xl space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <ShieldCheck className="h-5 w-5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-slate-700">The app saves a backup by itself once a day and keeps the last 30. For safety against a broken computer, also copy one to a pen drive or cloud drive every week.</p>
            </div>

            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={backupNow} disabled={!!busy}><Save className="h-3.5 w-3.5" /> {busy === 'now' ? 'Saving…' : 'Back up now'}</Button>
                <Button type="button" size="sm" variant="outline" onClick={saveAs} disabled={!!busy}><HardDriveDownload className="h-3.5 w-3.5" /> Save a copy to…</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => invoke('backup:open-folder')}><FolderOpen className="h-3.5 w-3.5" /> Open backups folder</Button>
                {isAdmin && <Button type="button" size="sm" variant="outline" onClick={pickFile} disabled={!!busy}><Upload className="h-3.5 w-3.5" /> Restore from a file…</Button>}
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Backups on this computer</div>
                {list === null && (
                    <div className="p-4 space-y-2 animate-pulse" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-9 bg-slate-100 rounded-lg" />)}</div>
                )}
                {error && <p className="p-4 text-sm text-rose-600">{error} <button type="button" className="underline" onClick={load}>Try again</button></p>}
                {list && list.length === 0 && !error && (
                    <p className="p-4 text-sm text-slate-500">No backups yet. The first daily backup is made when the app starts, or press Back up now.</p>
                )}
                {list && list.length > 0 && (
                    <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {list.map((b) => (
                            <li key={b.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                                <span className="font-medium text-slate-800 min-w-0 flex-1 basis-40">{fmtDate(b.modifiedAt)}</span>
                                <span className="text-xs text-slate-500">{kind(b.name)}</span>
                                <span className="text-xs text-slate-400 w-16 text-right">{fmtSize(b.size)}</span>
                                {isAdmin && (
                                    <Button type="button" size="xs" variant="ghost" onClick={() => askRestore(b.path)} disabled={!!busy}>
                                        <RotateCcw className="h-3 w-3" /> Restore
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            {!isAdmin && <p className="text-xs text-slate-500">Only the administrator can restore a backup.</p>}

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                <Button type="button" size="sm" variant="ghost" onClick={() => invoke('log:open-folder')}><FileWarning className="h-3.5 w-3.5" /> Open problem log</Button>
                <span className="text-xs text-slate-500">If something goes wrong, send the newest file from this folder to support.</span>
            </div>

            <Modal isOpen={!!confirm} onClose={() => setConfirm(null)} title="Restore this backup?" size="sm">
                {confirm && (
                    <>
                        <ModalBody className="space-y-3 text-sm text-slate-600">
                            <p>This replaces <b>all current data</b> with the backup{confirm.info.storeName ? ` of ${confirm.info.storeName}` : ''}:</p>
                            <ul className="list-disc pl-5 text-slate-700">
                                <li>{confirm.info.products} products</li>
                                <li>{confirm.info.bills} bills</li>
                                <li>{confirm.info.credits} credit records</li>
                            </ul>
                            <p className="text-xs text-slate-500">A safety copy of your current data is saved first, so you can undo this from the backups list.</p>
                        </ModalBody>
                        <ModalFooter>
                            <Button type="button" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                            <Button type="button" variant="danger" onClick={doRestore} disabled={busy === 'restore'}>{busy === 'restore' ? 'Restoring…' : 'Restore'}</Button>
                        </ModalFooter>
                    </>
                )}
            </Modal>
        </div>
    );
};

export default BackupSettings;
