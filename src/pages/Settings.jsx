import { useState, useEffect, useCallback } from 'react';
import { useShop } from '../context/ShopContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal, ModalBody, ModalFooter } from '../components/ui/Modal';
import {
    Save, Upload, Building, Phone, Mail, FileText,
    ImageIcon, ZoomIn, Crop as CropIcon, AlertTriangle, Trash2, Receipt, User, KeyRound, Printer, DatabaseBackup, Store
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { cn } from '../utils/cn';
import PropTypes from 'prop-types';
import Cropper from 'react-easy-crop';
import { gstinError, stateCodeFromGstin, INDIAN_STATES, GST_SCHEME } from '../lib/gst';
import { Select } from '../components/ui/Select';
import { LicencePanel } from '../components/licence/LicencePanel';
import { PrinterSettings } from '../components/settings/PrinterSettings';
import { BackupSettings } from '../components/settings/BackupSettings';
import { ShopTypeSettings } from '../components/settings/ShopTypeSettings';
import { useAuth } from '../context/AuthContext';

const getCroppedImg = async (imageSrc, pixelCrop) => {
    const image = new Image();
    image.src = imageSrc;
    await new Promise((resolve) => { image.onload = resolve; });
    const canvas = document.createElement('canvas');
    canvas.width = pixelCrop.width;
    canvas.height = pixelCrop.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, pixelCrop.width, pixelCrop.height);
    return canvas.toDataURL('image/png');
};

const FormField = ({ label, required, children, className = '' }) => (
    <div className={`space-y-1 ${className}`}>
        <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
            {label} {required && <span className="text-rose-500 normal-case">*</span>}
        </label>
        {children}
    </div>
);

FormField.propTypes = {
    label: PropTypes.string.isRequired,
    required: PropTypes.bool,
    children: PropTypes.node.isRequired,
    className: PropTypes.string,
};

const IconInput = ({ icon: Icon, ...props }) => (
    <div className="relative">
        {Icon && <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />}
        <Input {...props} className={Icon ? 'pl-9' : ''} />
    </div>
);

IconInput.propTypes = {
    icon: PropTypes.elementType,
};

const TABS = [
    { id: 'store',   label: 'Store',   icon: Building },
    { id: 'shoptype', label: 'Shop type', icon: Store },
    { id: 'gst',     label: 'GST',     icon: FileText },
    { id: 'receipt', label: 'Receipt', icon: Receipt  },
    { id: 'printing', label: 'Printing', icon: Printer },
    { id: 'owner',   label: 'Owner',   icon: User     },
    { id: 'backup',  label: 'Backup',  icon: DatabaseBackup },
    { id: 'licence', label: 'Licence', icon: KeyRound },
    { id: 'danger',  label: 'Danger',  icon: AlertTriangle, adminOnly: true },
];

const Settings = ({ initialTab = 'store' }) => {
    const { settings, updateSettings, resetAllData } = useShop();
    const { toast } = useToast();
    const { isAdmin } = useAuth();
    const tabs = TABS.filter((t) => !t.adminOnly || isAdmin);

    const [formData, setFormData]   = useState(settings);
    const [activeTab, setActiveTab] = useState(initialTab);
    const [isSaving, setIsSaving]   = useState(false);

    const [imageSrc,          setImageSrc]          = useState(null);
    const [crop,              setCrop]               = useState({ x: 0, y: 0 });
    const [zoom,              setZoom]               = useState(1);
    const [croppedAreaPixels, setCroppedAreaPixels]  = useState(null);
    const [showCropper,       setShowCropper]        = useState(false);
    const [showResetConfirm,  setShowResetConfirm]   = useState(false);

    useEffect(() => { setFormData(settings); }, [settings]);

    const handleChange = (e) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    const setField = (name, value) => setFormData(prev => ({ ...prev, [name]: value }));

    const gstinMsg = formData.gstin?.trim() ? gstinError(formData.gstin) : '';
    const gstinState = stateCodeFromGstin(formData.gstin);
    const stateMismatch = gstinState && formData.stateCode && gstinState !== formData.stateCode;

    const handleFileChange = (e) => {
        if (e.target.files?.length > 0) {
            const file = e.target.files[0];
            if (file.size > 5 * 1024 * 1024) {
                toast({ title: 'File too large', description: 'Logo must be under 5 MB.', type: 'error' });
                e.target.value = '';
                return;
            }
            const reader = new FileReader();
            reader.addEventListener('load', () => { setImageSrc(reader.result); setShowCropper(true); });
            reader.readAsDataURL(file);
        }
    };

    const onCropComplete = useCallback((_, pixels) => { setCroppedAreaPixels(pixels); }, []);

    const handleCropSave = async () => {
        try {
            const cropped = await getCroppedImg(imageSrc, croppedAreaPixels);
            setFormData(prev => ({ ...prev, logo: cropped }));
            setShowCropper(false);
            setImageSrc(null);
            toast({ title: 'Logo updated', description: 'Click Save to apply.', type: 'info' });
        } catch {
            toast({ title: 'Crop failed', type: 'error' });
        }
    };

    const handleSubmit = (e) => {
        e?.preventDefault?.();
        if (!formData.storeName?.trim()) {
            setActiveTab('store');
            toast({ title: 'Store name is required', description: 'It prints at the top of every bill.', type: 'error' });
            return;
        }
        if (gstinMsg) {
            setActiveTab('store');
            toast({ title: 'Check the GSTIN', description: gstinMsg, type: 'error' });
            return;
        }
        setIsSaving(true);
        updateSettings(formData);
        setTimeout(() => {
            setIsSaving(false);
            toast({ title: 'Settings saved', description: 'Store details updated.', type: 'success' });
        }, 600);
    };

    const handleReset = async () => {
        if (!isAdmin) return;
        const ok = await resetAllData();
        setShowResetConfirm(false);
        if (ok) toast({ title: 'All data wiped', description: 'Products, bills, stock entries and credits cleared. A backup was saved first (Settings > Backup).', type: 'info' });
        else toast({ title: 'Nothing was wiped', description: 'The safety backup couldn’t be made, so your data was left as it was.', type: 'error' });
    };

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 h-[calc(100vh-8rem)]">

            {/* ── Tab bar ── */}
            <div className="flex gap-1 bg-slate-100 rounded-xl p-1 flex-shrink-0 overflow-x-auto custom-scrollbar" role="tablist" aria-label="Settings sections">
                {tabs.map(({ id, label, icon: Icon }) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === id}
                        onClick={() => setActiveTab(id)}
                        className={cn(
                            'flex-1 flex-none sm:flex-1 flex items-center justify-center gap-1.5 py-2 px-3 sm:px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all',
                            activeTab === id && id === 'danger' && 'bg-white text-rose-600 shadow-sm',
                            activeTab === id && id !== 'danger' && 'bg-white text-slate-900 shadow-sm',
                            activeTab !== id && id === 'danger' && 'text-rose-400 hover:text-rose-600',
                            activeTab !== id && id !== 'danger' && 'text-slate-500 hover:text-slate-700'
                        )}
                    >
                        <Icon className="h-3.5 w-3.5" />
                        {label}
                    </button>
                ))}
            </div>

            {/* ── Tab content ── */}
            <div className="flex-1 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 min-h-0 overflow-y-auto custom-scrollbar">

                {/* Store tab */}
                {activeTab === 'store' && (
                    <div className="flex flex-col md:flex-row gap-5 md:items-stretch">
                        {/* Logo — stretches to match all 4 field rows; a short strip on narrow screens */}
                        <div className="flex-shrink-0 w-full md:w-64 h-40 md:h-auto flex flex-col gap-2.5">
                            {formData.logo ? (
                                <img src={formData.logo} alt="Logo"
                                    className="flex-1 w-full object-cover rounded-xl shadow border-2 border-white ring-1 ring-slate-200 min-h-0" />
                            ) : (
                                <div className="flex-1 w-full rounded-xl bg-slate-100 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 text-slate-300 min-h-0">
                                    <ImageIcon className="h-8 w-8" />
                                    <span className="text-[9px] mt-1.5 font-medium">No logo</span>
                                </div>
                            )}
                            <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" id="logo-upload" />
                            <label htmlFor="logo-upload" className="cursor-pointer flex-shrink-0">
                                <Button type="button" variant="outline" className="pointer-events-none h-7 text-xs px-2.5 w-full" size="sm">
                                    <Upload className="h-3 w-3" /> Upload
                                </Button>
                            </label>
                        </div>

                        {/* Fields */}
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0 content-start">
                            <FormField label="Store Name" required className="sm:col-span-2">
                                <Input name="storeName" value={formData.storeName || ''} onChange={handleChange}
                                    placeholder="e.g. Sharma General Store" required />
                            </FormField>
                            <FormField label="GSTIN">
                                <IconInput icon={FileText} name="gstin" value={formData.gstin || ''} maxLength={15}
                                    onChange={e => setField('gstin', e.target.value.toUpperCase().replaceAll(' ', ''))} placeholder="21ABCDE1234F1Z5" />
                                {gstinMsg && <p className="text-[11px] text-rose-600">{gstinMsg}</p>}
                            </FormField>
                            <FormField label="PAN">
                                <IconInput icon={FileText} name="pan" value={formData.pan || ''} onChange={handleChange} placeholder="AAAAA0000A" />
                            </FormField>
                            <FormField label="Phone">
                                <IconInput icon={Phone} name="phone" value={formData.phone || ''} onChange={handleChange} placeholder="+91..." />
                            </FormField>
                            <FormField label="Email">
                                <IconInput icon={Mail} name="email" value={formData.email || ''} onChange={handleChange} placeholder="shop@example.com" />
                            </FormField>
                            <FormField label="Address" className="sm:col-span-2">
                                <Input name="address" value={formData.address || ''} onChange={handleChange} placeholder="Shop No, Market, City..." />
                            </FormField>
                        </div>
                    </div>
                )}

                {/* Shop type tab */}
                {activeTab === 'shoptype' && <ShopTypeSettings formData={formData} setField={setField} />}

                {/* GST tab */}
                {activeTab === 'gst' && (
                    <div className="max-w-xl space-y-4">
                        <FormField label="GST registration">
                            <Select value={formData.gstScheme || GST_SCHEME.REGULAR} onChange={e => setField('gstScheme', e.target.value)}>
                                <option value={GST_SCHEME.REGULAR}>Regular: tax invoice with GST</option>
                                <option value={GST_SCHEME.COMPOSITION}>Composition: bill of supply, no GST charged</option>
                            </Select>
                        </FormField>
                        <FormField label="Shop's state (for place of supply)">
                            <Select value={formData.stateCode || gstinState || ''} onChange={e => setField('stateCode', e.target.value)}>
                                <option value="">Choose your state</option>
                                {Object.entries(INDIAN_STATES).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                            </Select>
                            {stateMismatch && <p className="text-[11px] text-amber-600">Your GSTIN says state {gstinState}. Bills use the state you pick here.</p>}
                            {!formData.stateCode && !gstinState && <p className="text-[11px] text-slate-500">Without a state, every bill is treated as same-state (CGST + SGST).</p>}
                        </FormField>
                        <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer">
                            <input type="checkbox" className="mt-0.5" checked={Boolean(formData.pricesIncludeGst)}
                                onChange={e => setField('pricesIncludeGst', e.target.checked)} />
                            <span>
                                <span className="block text-sm font-semibold text-slate-800">Selling prices include GST (MRP style)</span>
                                <span className="block text-xs text-slate-500">On: the price you enter is what the customer pays, and GST is worked out inside it. Off: GST is added on top.</span>
                            </span>
                        </label>
                        <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer">
                            <input type="checkbox" className="mt-0.5" checked={formData.roundOff !== false}
                                onChange={e => setField('roundOff', e.target.checked)} />
                            <span>
                                <span className="block text-sm font-semibold text-slate-800">Round the bill total to the rupee</span>
                                <span className="block text-xs text-slate-500">The bill shows a round-off line, like most shops.</span>
                            </span>
                        </label>
                    </div>
                )}

                {/* Receipt tab */}
                {activeTab === 'receipt' && (
                    <div className="max-w-lg space-y-4">
                        <p className="text-xs text-slate-500">This text appears at the bottom of every printed bill.</p>
                        <FormField label="Bill Footer Message">
                            <Input name="footerMessage" value={formData.footerMessage || ''} onChange={handleChange}
                                placeholder="e.g. Thank you for shopping with us!" />
                        </FormField>
                        <FormField label="Small print under the footer">
                            <Input name="softwareCredit" value={formData.softwareCredit ?? ''} onChange={handleChange}
                                placeholder="Leave empty to print nothing" />
                        </FormField>
                    </div>
                )}

                {/* Owner tab */}
                {activeTab === 'owner' && (
                    <div className="max-w-xl">
                        <p className="text-xs text-slate-500 mb-4">Owner contact details (for internal reference).</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <FormField label="Name">
                                <Input name="ownerName" value={formData.ownerName || ''} onChange={handleChange} placeholder="Full name" />
                            </FormField>
                            <FormField label="Mobile">
                                <Input name="ownerPhone" value={formData.ownerPhone || ''} onChange={handleChange} placeholder="Personal number" />
                            </FormField>
                            <FormField label="Email">
                                <Input name="ownerEmail" value={formData.ownerEmail || ''} onChange={handleChange} placeholder="Personal email" />
                            </FormField>
                        </div>
                    </div>
                )}

                {/* Printing tab */}
                {activeTab === 'printing' && <PrinterSettings formData={formData} setField={setField} />}

                {/* Backup tab */}
                {activeTab === 'backup' && <BackupSettings />}

                {/* Licence tab */}
                {activeTab === 'licence' && <LicencePanel />}

                {/* Danger tab */}
                {activeTab === 'danger' && isAdmin && (
                    <div className="max-w-lg">
                        <div className="flex items-start gap-4 p-4 bg-rose-50/60 border border-rose-200 rounded-xl">
                            <div className="h-10 w-10 rounded-full bg-rose-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                                <AlertTriangle className="h-5 w-5 text-rose-600" />
                            </div>
                            <div className="flex-1">
                                <p className="text-sm font-semibold text-slate-800">Wipe All Data</p>
                                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                    Deletes all products, stock entries, bills and credit records.
                                    Settings and logo are kept. A backup is saved first, so it can be undone from Settings &gt; Backup.
                                </p>
                                <Button type="button" variant="danger-outline" size="sm" className="mt-3"
                                    onClick={() => setShowResetConfirm(true)}>
                                    <Trash2 className="h-4 w-4" /> Reset All Data
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* ── Save button (hidden on danger tab) ── */}
            {!['danger', 'licence', 'backup'].includes(activeTab) && (
                <div className="flex items-center gap-3 flex-shrink-0">
                    <Button type="submit" size="sm" disabled={isSaving} variant={isSaving ? 'outline' : 'primary'} className="whitespace-nowrap">
                        {isSaving
                            ? <><div className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" /> Saving...</>
                            : <><Save className="h-3.5 w-3.5" /> Save Changes</>}
                    </Button>
                    <span className="hidden sm:inline text-xs text-slate-400">Changes apply immediately across the app.</span>
                </div>
            )}

            {/* ── Reset Confirm Modal ── */}
            <Modal isOpen={showResetConfirm} onClose={() => setShowResetConfirm(false)} title="Wipe All Data?" size="sm">
                <ModalBody>
                    <div className="flex gap-3">
                        <div className="flex-shrink-0 h-10 w-10 rounded-full bg-rose-100 flex items-center justify-center">
                            <AlertTriangle className="h-5 w-5 text-rose-600" />
                        </div>
                        <div className="space-y-2">
                            <p className="text-sm font-semibold text-slate-900">Everything except settings will be cleared.</p>
                            <p className="text-sm text-slate-600 leading-relaxed">
                                All <strong>products</strong>, <strong>stock entries</strong>, <strong>bills</strong> and <strong>credit records</strong> will be deleted. A backup is saved first; restore it from Settings &gt; Backup if you change your mind.
                            </p>
                            <p className="text-xs text-slate-400 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                                Store name, GSTIN, logo and other settings will be preserved.
                            </p>
                        </div>
                    </div>
                </ModalBody>
                <ModalFooter>
                    <Button variant="ghost" onClick={() => setShowResetConfirm(false)}>Cancel</Button>
                    <Button variant="danger" onClick={handleReset}>
                        <Trash2 className="h-4 w-4" /> Yes, Wipe Everything
                    </Button>
                </ModalFooter>
            </Modal>

            {/* ── Cropper Modal ── */}
            <Modal isOpen={showCropper} onClose={() => setShowCropper(false)} title="Adjust Logo" size="md">
                <ModalBody className="p-0">
                    <div className="relative h-72 bg-slate-900 w-full">
                        <Cropper image={imageSrc} crop={crop} zoom={zoom} aspect={1}
                            onCropChange={setCrop} onCropComplete={onCropComplete} onZoomChange={setZoom} />
                    </div>
                    <div className="p-5 space-y-4">
                        <div className="flex items-center gap-3">
                            <ZoomIn className="h-4 w-4 text-slate-400 flex-shrink-0" />
                            <input type="range" value={zoom} min={1} max={3} step={0.05}
                                onChange={e => setZoom(Number(e.target.value))}
                                className="w-full h-1.5 bg-slate-200 rounded-full appearance-none cursor-pointer accent-indigo-600" />
                        </div>
                        <Button onClick={handleCropSave} className="w-full" size="md">
                            <CropIcon className="h-4 w-4" /> Crop & Apply
                        </Button>
                    </div>
                </ModalBody>
            </Modal>
        </form>
    );
};

Settings.propTypes = { initialTab: PropTypes.string };

export default Settings;
