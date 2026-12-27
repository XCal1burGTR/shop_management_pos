import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import { hasIpc, invoke } from '../lib/ipc';

const LicenceContext = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components -- hook/helper kept beside its provider
export const useLicence = () => useContext(LicenceContext);

// Outside Electron (plain browser preview) there's no licence service: allow billing.
const BROWSER_STATUS = { state: 'licensed', canBill: true, preview: true, machineId: '', keyConfigured: false, trial: { daysLeft: 0 } };

export const LicenceProvider = ({ children }) => {
    const [status, setStatus] = useState(null);
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        if (!hasIpc) { setStatus(BROWSER_STATUS); return; }
        try {
            setError('');
            setStatus(await invoke('licence:status'));
        } catch (e) {
            setError('Couldn’t check the licence. Restart the app; if it keeps happening, contact support.');
            console.error(e);
        }
    }, []);

    useEffect(() => {
        refresh();
        // Re-check every hour so a trial that ends while the app is open is noticed.
        const t = setInterval(refresh, 60 * 60 * 1000);
        return () => clearInterval(t);
    }, [refresh]);

    const activate = useCallback(async (key) => {
        const res = await invoke('licence:activate', key);
        if (res?.status) setStatus(res.status);
        return res || { ok: false, reason: 'Activation isn’t available in this preview.' };
    }, []);

    const deactivate = useCallback(async () => {
        const s = await invoke('licence:deactivate');
        if (s) setStatus(s);
    }, []);

    const value = useMemo(() => ({ status, error, loading: !status && !error, refresh, activate, deactivate }), [status, error, refresh, activate, deactivate]);
    return <LicenceContext.Provider value={value}>{children}</LicenceContext.Provider>;
};

LicenceProvider.propTypes = { children: PropTypes.node.isRequired };
