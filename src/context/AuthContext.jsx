import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import { invoke, send } from '../lib/ipc';

// Passwords are checked and hashed in the main process. The renderer never sees a hash.

const AuthContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components -- hook/helper kept beside its provider
export const useAuth = () => useContext(AuthContext);

// eslint-disable-next-line react-refresh/only-export-components -- hook/helper kept beside its provider
export const getUserStatus = (user) => {
    if (!user.isActive) return 'deactivated';
    const now = new Date();
    if (user.deactivationDate && new Date(user.deactivationDate) <= now) return 'deactivated';
    if (user.expiryDate && new Date(user.expiryDate) <= now) return 'expired';
    return 'active';
};

const loadUsers = async () => {
    const data = await invoke('get-data', 'users');
    return Array.isArray(data) ? data : [];
};

const saveUsers = (users) => send('save-data', 'users', users);

export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(() => {
        try {
            const saved = sessionStorage.getItem('auth_user');
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });
    const [users, setUsers] = useState([]);

    useEffect(() => { loadUsers().then(setUsers); }, []);

    const persistSession = (user) => {
        if (user) sessionStorage.setItem('auth_user', JSON.stringify(user));
        else sessionStorage.removeItem('auth_user');
    };

    const setSession = (user) => { setCurrentUser(user); persistSession(user); };

    const login = async (username, password) => {
        const res = await invoke('auth:login', username, password);
        if (!res) return { success: false, error: 'Sign-in only works in the desktop app.' };
        if (!res.success) return res;
        setSession(res.user);
        if (!res.user.isAdmin) loadUsers().then(setUsers);
        return { success: true };
    };

    const logout = () => setSession(null);

    const changeAdminPassword = async (currentPassword, newPassword) => {
        const res = await invoke('auth:admin-password', currentPassword, newPassword);
        if (res?.success && currentUser?.isAdmin) setSession({ ...currentUser, mustChangePassword: false });
        return res || { success: false, error: 'Not available here.' };
    };

    const createUsers = async (list) => {
        const res = await invoke('auth:create-users', list);
        if (res?.users) setUsers(res.users);
        return res?.created || [];
    };

    const createUser = async (u) => (await createUsers([u]))[0];

    const updateUser = useCallback((id, updates) => {
        setUsers((prev) => {
            const updated = prev.map((u) => (u.id === id ? { ...u, ...updates } : u));
            saveUsers(updated);
            return updated;
        });
    }, []);

    const updateOwnProfile = (updates) => {
        if (!currentUser || currentUser.isAdmin) return { success: false, error: 'Not available for this account.' };
        updateUser(currentUser.id, updates);
        setSession({ ...currentUser, ...updates });
        return { success: true };
    };

    const deleteUser = (id) => {
        const updated = users.filter((u) => u.id !== id);
        setUsers(updated);
        saveUsers(updated);
    };

    const resetUserPassword = async (id, newPassword) => invoke('auth:set-password', id, newPassword);

    const changeOwnPassword = async (currentPassword, newPassword) => {
        if (!currentUser || currentUser.isAdmin) return { success: false, error: 'Not available for this account.' };
        const res = await invoke('auth:set-password', currentUser.id, newPassword, currentPassword);
        return res || { success: false, error: 'Not available here.' };
    };

    const changeOwnUsername = (newUsername) => {
        if (!currentUser || currentUser.isAdmin) return { success: false, error: 'Not available for this account.' };
        const exists = users.some((u) => u.id !== currentUser.id && u.username.toLowerCase() === newUsername.toLowerCase());
        if (exists || newUsername === 'Administrator') return { success: false, error: 'That username is already taken.' };
        updateUser(currentUser.id, { username: newUsername });
        setSession({ ...currentUser, username: newUsername });
        return { success: true };
    };

    const value = useMemo(
        () => ({
            currentUser,
            isAdmin: currentUser?.isAdmin || false,
            users,
            getUserStatus,
            login,
            logout,
            changeAdminPassword,
            createUser,
            createUsers,
            updateUser,
            deleteUser,
            resetUserPassword,
            changeOwnPassword,
            changeOwnUsername,
            updateOwnProfile,
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [currentUser, users]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

AuthProvider.propTypes = {
    children: PropTypes.node.isRequired,
};
