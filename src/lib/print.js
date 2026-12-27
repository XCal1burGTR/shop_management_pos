import { invoke } from './ipc';

/**
 * Print the receipt currently rendered in `.receipt-print-area`.
 * Returns { ok, error }. A cancelled print dialog is not an error.
 */
export const printRenderedReceipt = async (settings, overrides = {}) => {
    const area = document.querySelector('.receipt-print-area');
    if (!area) return { ok: false, error: 'Nothing to print.' };
    const res = await invoke('print-receipt', area.innerHTML, {
        format: overrides.format || settings.receiptFormat || 'a4',
        mode: overrides.mode || settings.printMode || 'dialog',
        printerName: settings.printerName || '',
        copies: settings.printCopies || 1,
    });
    if (!res) return { ok: false, error: 'Printing is only available in the desktop app.' };
    if (res === true) return { ok: true };
    return res.error === 'cancelled' ? { ok: true, cancelled: true } : res;
};
