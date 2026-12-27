// Shop types ("profiles"). Each one switches a set of modules on. Shops can change the type or
// turn single modules on/off later in Settings > Shop type. Nothing here deletes data: turning a
// module off only hides its fields and screens.

export const FEATURES = {
    looseItems:   { label: 'Loose items by weight or volume', desc: 'Sell rice by the kg, oil by the litre: units and decimal quantities.' },
    mrp:          { label: 'MRP on products', desc: 'Record MRP, block selling above it, show savings on the bill.' },
    purchases:    { label: 'Purchase entry', desc: 'Record supplier bills: supplier, bill number, items and cost.' },
    returns:      { label: 'Returns and exchanges', desc: 'Take items back against a bill, restock them, print a credit note.' },
    customers:    { label: 'Customer list', desc: 'Save regular customers and pick them at checkout by phone.' },
    barcodeFirst: { label: 'Barcode-first billing', desc: 'Billing screen opens ready to scan, with a compact list.' },
    batchExpiry:  { label: 'Batches and expiry dates', desc: 'Stock by batch with expiry, sells the earliest expiry first, expiry alerts.' },
    scheduleH:    { label: 'Schedule H register', desc: 'Patient and doctor required for scheduled drugs, with a register to print.' },
    drugLicence:  { label: 'Drug licence number on bills', desc: 'Prints your drug licence number on every bill.' },
    patientDoctor:{ label: 'Patient and doctor on bills', desc: 'Optional patient and doctor names at checkout.' },
    bookFields:   { label: 'Book details', desc: 'ISBN, author and publisher, searchable at billing.' },
    sizeColour:   { label: 'Sizes and colours', desc: 'Make every size and colour combination of a product in one go.' },
    serials:      { label: 'IMEI / serial numbers', desc: 'Asks for the IMEI or serial number of each unit sold and prints it.' },
    warranty:     { label: 'Warranty', desc: 'Warranty months per product, warranty end date printed on the bill.' },
    recharge:     { label: 'Mobile and DTH recharge', desc: 'Products named “recharge” ask for the number and amount.' },
};

export const PROFILES = {
    general: {
        label: 'General store / Kirana',
        desc: 'Groceries and daily needs, loose items by weight.',
        icon: 'ShoppingBasket',
        features: ['looseItems', 'mrp', 'purchases', 'returns', 'customers'],
        defaults: { pricesIncludeGst: true, receiptFormat: '80mm' },
    },
    supermarket: {
        label: 'Supermarket',
        desc: 'Bigger store, lots of barcoded products.',
        icon: 'Store',
        features: ['looseItems', 'mrp', 'purchases', 'returns', 'customers', 'barcodeFirst'],
        defaults: { pricesIncludeGst: true, receiptFormat: '80mm', printMode: 'silent' },
    },
    medicine: {
        label: 'Medical store / Pharmacy',
        desc: 'Batches, expiry dates, Schedule H register.',
        icon: 'Pill',
        features: ['batchExpiry', 'scheduleH', 'drugLicence', 'patientDoctor', 'mrp', 'purchases', 'returns', 'customers'],
        defaults: { pricesIncludeGst: true, receiptFormat: '80mm' },
    },
    books: {
        label: 'Book and stationery store',
        desc: 'ISBN, author and publisher. Stationery works too.',
        icon: 'BookOpen',
        features: ['bookFields', 'mrp', 'returns', 'customers'],
        defaults: { pricesIncludeGst: true, receiptFormat: '80mm' },
    },
    clothing: {
        label: 'Clothing and footwear',
        desc: 'Sizes and colours, exchanges.',
        icon: 'Shirt',
        features: ['sizeColour', 'mrp', 'returns', 'customers'],
        defaults: { pricesIncludeGst: true, receiptFormat: '80mm' },
    },
    electronics: {
        label: 'Mobile and electronics',
        desc: 'IMEI or serial numbers, warranty, recharges.',
        icon: 'Smartphone',
        features: ['serials', 'warranty', 'recharge', 'returns', 'customers'],
        defaults: { pricesIncludeGst: false, receiptFormat: 'a4' },
    },
};

export const DEFAULT_PROFILE = 'general';
// Shops that used the app before shop types existed were set up as a mobile and recharge shop.
export const LEGACY_PROFILE = 'electronics';

export const featuresForProfile = (type) => {
    const p = PROFILES[type] || PROFILES[DEFAULT_PROFILE];
    return Object.fromEntries(Object.keys(FEATURES).map((k) => [k, p.features.includes(k)]));
};

/** Effective modules: the profile's set, then any overrides the shop made in Settings. */
export const getFeatures = (settings = {}) => {
    const type = settings.storeType || LEGACY_PROFILE;
    return { ...featuresForProfile(type), ...(settings.features || {}) };
};

export const UNITS = [
    { id: 'pcs', label: 'pcs', decimal: false },
    { id: 'kg', label: 'kg', decimal: true },
    { id: 'g', label: 'g', decimal: true },
    { id: 'L', label: 'litre', decimal: true },
    { id: 'ml', label: 'ml', decimal: true },
    { id: 'm', label: 'metre', decimal: true },
    { id: 'box', label: 'box', decimal: false },
    { id: 'strip', label: 'strip', decimal: false },
    { id: 'dozen', label: 'dozen', decimal: false },
];
export const isDecimalUnit = (unit) => Boolean(UNITS.find((u) => u.id === unit)?.decimal);
