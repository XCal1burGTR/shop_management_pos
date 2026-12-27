import PropTypes from 'prop-types';
import { toReceiptModel, stateLabel } from '../../lib/receipt';

// Printed with inline styles only: the HTML is copied into a separate print window,
// so Tailwind classes would not reach it.

const rs = (n) => `₹${(Number(n) || 0).toFixed(2)}`;
const PAY_LABEL = { cash: 'Cash', upi: 'UPI', card: 'Card' };

const S = {
    page: { fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '12px', color: '#111', lineHeight: '1.4' },
    header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', marginBottom: '14px', paddingBottom: '14px', borderBottom: '2px solid #1e1e2e' },
    storeName: { fontSize: '20px', fontWeight: '800', color: '#1e1e2e', margin: '0 0 2px' },
    sub: { fontSize: '11px', color: '#555', margin: '1px 0' },
    title: { fontSize: '20px', fontWeight: '800', color: '#4f46e5', letterSpacing: '1px', margin: '0 0 6px', textAlign: 'right' },
    meta: { fontSize: '11px', color: '#444', margin: '2px 0', textAlign: 'right' },
    party: { display: 'flex', gap: '16px', marginBottom: '12px', fontSize: '11px' },
    partyBox: { flex: 1, border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px' },
    partyLabel: { fontSize: '9px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '3px' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: '11px', marginBottom: '12px' },
    th: { background: '#1e1e2e', color: '#fff', padding: '6px 6px', textAlign: 'left', fontWeight: '700', fontSize: '10px', textTransform: 'uppercase' },
    thR: { background: '#1e1e2e', color: '#fff', padding: '6px 6px', textAlign: 'right', fontWeight: '700', fontSize: '10px', textTransform: 'uppercase' },
    td: { padding: '6px', verticalAlign: 'top', borderBottom: '1px solid #f1f5f9' },
    tdR: { padding: '6px', verticalAlign: 'top', borderBottom: '1px solid #f1f5f9', textAlign: 'right' },
    row: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '3px 0', color: '#444' },
    totalBox: { background: '#1e1e2e', color: '#fff', borderRadius: '6px', padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' },
    box: { border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 12px', marginTop: '12px', fontSize: '11px', background: '#f8fafc' },
    footer: { marginTop: '18px', paddingTop: '10px', borderTop: '1px solid #e2e8f0', textAlign: 'center', fontSize: '11px', color: '#666' },
};

export const A4Invoice = ({ m, settings }) => {
    const showTax = !m.isComposition && !m.isUnregistered;
    const showHsn = !m.isUnregistered; // plain bills from a shop that isn't GST registered
    const taxCols = showTax ? (m.interState ? ['IGST'] : ['CGST', 'SGST']) : [];
    return (
        <div style={S.page}>
            <div style={S.header}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {settings.logo && <img src={settings.logo} alt="" style={{ height: '60px', width: '60px', objectFit: 'contain' }} />}
                    <div>
                        <p style={S.storeName}>{settings.storeName || 'My Store'}</p>
                        {settings.address && <p style={S.sub}>{settings.address}</p>}
                        {(settings.phone || settings.email) && (
                            <p style={S.sub}>{[settings.phone && `Tel: ${settings.phone}`, settings.email].filter(Boolean).join('  |  ')}</p>
                        )}
                        {settings.gstin && showHsn && <p style={{ ...S.sub, fontWeight: '700' }}>GSTIN: {settings.gstin}</p>}
                        {settings.drugLicenceNo && <p style={S.sub}>Drug Lic. No: {settings.drugLicenceNo}</p>}
                    </div>
                </div>
                <div>
                    <p style={S.title}>{m.title}</p>
                    <p style={S.meta}><b>{m.isReturn ? 'Credit note #' : 'Invoice #'}:</b> {m.id}</p>
                    {m.refOrderId && <p style={S.meta}><b>Against invoice:</b> {m.refOrderId}</p>}
                    <p style={S.meta}><b>Date:</b> {m.date} {m.time}</p>
                    {m.placeOfSupply && showHsn && <p style={S.meta}><b>Place of supply:</b> {stateLabel(m.placeOfSupply)}</p>}
                    {m.status === 'cancelled' && <p style={{ ...S.meta, color: '#dc2626', fontWeight: '700' }}>CANCELLED</p>}
                </div>
            </div>

            {m.buyer && (m.buyer.name || m.buyer.gstin || m.buyer.phone) && (
                <div style={S.party}>
                    <div style={S.partyBox}>
                        <div style={S.partyLabel}>Bill to</div>
                        {m.buyer.name && <div style={{ fontWeight: '700' }}>{m.buyer.name}</div>}
                        {m.buyer.address && <div>{m.buyer.address}</div>}
                        {m.buyer.phone && <div>Ph: {m.buyer.phone}</div>}
                        {m.buyer.gstin && <div><b>GSTIN:</b> {m.buyer.gstin}</div>}
                        {m.buyer.patientName && <div>Patient: {m.buyer.patientName}</div>}
                        {m.buyer.doctorName && <div>Doctor: {m.buyer.doctorName}</div>}
                    </div>
                </div>
            )}

            <table style={S.table}>
                <thead>
                    <tr>
                        <th style={S.th}>#</th>
                        <th style={S.th}>Description</th>
                        {showHsn && <th style={S.th}>HSN</th>}
                        <th style={S.thR}>Qty</th>
                        <th style={S.thR}>Rate</th>
                        <th style={S.thR}>{showTax ? 'Taxable' : 'Amount'}</th>
                        {taxCols.map((c) => <th key={c} style={S.thR}>{c}</th>)}
                        <th style={S.thR}>Total</th>
                    </tr>
                </thead>
                <tbody>
                    {m.lines.map((l, i) => (
                        <tr key={`${l.id}-${i}`}>
                            <td style={S.td}>{i + 1}</td>
                            <td style={S.td}>
                                <div style={{ fontWeight: '600' }}>{l.baseName}</div>
                                {l.variantPart && <div style={{ fontSize: '10px', color: '#666' }}>{l.variantPart}</div>}
                                {l.batchNo && <div style={{ fontSize: '10px', color: '#666' }}>Batch {l.batchNo}{l.expiryDate ? ` · Exp ${l.expiryDate}` : ''}</div>}
                                {l.serialNo && <div style={{ fontSize: '10px', color: '#666' }}>S/N {l.serialNo}</div>}
                                {l.warrantyUntil && <div style={{ fontSize: '10px', color: '#666' }}>Warranty till {l.warrantyUntil}</div>}
                                {l.mrp > 0 && <div style={{ fontSize: '10px', color: '#666' }}>MRP ₹{Number(l.mrp).toFixed(2)}</div>}
                            </td>
                            {showHsn && <td style={{ ...S.td, fontSize: '10px', color: '#555' }}>{l.hsnCode || '—'}</td>}
                            <td style={S.tdR}>{l.quantity}{l.unit && l.unit !== 'pcs' ? ` ${l.unit}` : ''}</td>
                            <td style={S.tdR}>{rs(l.price)}</td>
                            <td style={S.tdR}>{rs(l.taxableValue)}</td>
                            {m.interState && showTax && <td style={S.tdR}>{rs(l.igst)}<div style={{ fontSize: '9px', color: '#888' }}>{l.igstRate}%</div></td>}
                            {!m.interState && showTax && <td style={S.tdR}>{rs(l.cgst)}<div style={{ fontSize: '9px', color: '#888' }}>{l.cgstRate}%</div></td>}
                            {!m.interState && showTax && <td style={S.tdR}>{rs(l.sgst)}<div style={{ fontSize: '9px', color: '#888' }}>{l.sgstRate}%</div></td>}
                            <td style={{ ...S.tdR, fontWeight: '700' }}>{rs(l.lineTotal)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <div style={{ width: '290px', maxWidth: '100%' }}>
                    {m.totals.discountAmount > 0 && (
                        <div style={{ ...S.row, color: '#16a34a' }}><span>Discount (included above)</span><span>−{rs(m.totals.discountAmount)}</span></div>
                    )}
                    <div style={S.row}><span>{showTax ? 'Taxable value' : 'Subtotal'}</span><span>{rs(m.totals.taxableValue)}</span></div>
                    {showTax && m.interState && <div style={S.row}><span>IGST</span><span>{rs(m.totals.igst)}</span></div>}
                    {showTax && !m.interState && <div style={S.row}><span>CGST</span><span>{rs(m.totals.cgst)}</span></div>}
                    {showTax && !m.interState && <div style={S.row}><span>SGST</span><span>{rs(m.totals.sgst)}</span></div>}
                    {m.totals.roundOff !== 0 && <div style={S.row}><span>Round off</span><span>{m.totals.roundOff > 0 ? '+' : '−'}{rs(Math.abs(m.totals.roundOff))}</span></div>}
                    <div style={S.totalBox}>
                        <span style={{ fontSize: '14px', fontWeight: '700' }}>GRAND TOTAL</span>
                        <span style={{ fontSize: '20px', fontWeight: '800' }}>{rs(m.totals.grandTotal)}</span>
                    </div>
                </div>
            </div>

            {showTax && m.hsnSummary.length > 1 && (
                <table style={{ ...S.table, marginTop: '12px' }}>
                    <thead>
                        <tr>
                            <th style={S.th}>HSN</th><th style={S.thR}>Rate</th><th style={S.thR}>Taxable</th>
                            {m.interState ? <th style={S.thR}>IGST</th> : <><th style={S.thR}>CGST</th><th style={S.thR}>SGST</th></>}
                        </tr>
                    </thead>
                    <tbody>
                        {m.hsnSummary.map((r) => (
                            <tr key={`${r.hsnCode}-${r.gstRate}`}>
                                <td style={S.td}>{r.hsnCode || '—'}</td>
                                <td style={S.tdR}>{r.gstRate}%</td>
                                <td style={S.tdR}>{rs(r.taxableValue)}</td>
                                {m.interState ? <td style={S.tdR}>{rs(r.igst)}</td> : <><td style={S.tdR}>{rs(r.cgst)}</td><td style={S.tdR}>{rs(r.sgst)}</td></>}
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}

            {m.savings > 0 && <p style={{ textAlign: 'right', fontWeight: '700', color: '#16a34a', margin: '8px 0 0' }}>You saved {rs(m.savings)} on MRP</p>}

            <div style={S.box}>
                <b>{m.isReturn ? 'Refund:' : 'Payment:'}</b> {PAY_LABEL[m.paymentMethod] || 'Cash'}
                {m.tenderedAmount != null && <span style={{ marginLeft: '16px' }}>Tendered: {rs(m.tenderedAmount)}</span>}
                {m.changeGiven > 0 && <span style={{ marginLeft: '16px' }}>Change: {rs(m.changeGiven)}</span>}
                {m.cashier && <span style={{ marginLeft: '16px' }}>Billed by: {m.cashier.name || m.cashier.username}</span>}
            </div>

            {m.isComposition && (
                <p style={{ fontSize: '10px', color: '#555', marginTop: '8px' }}>
                    Composition taxable person, not eligible to collect tax on supplies.
                </p>
            )}
            {m.pricesIncludeGst && !m.isComposition && (
                <p style={{ fontSize: '10px', color: '#555', marginTop: '8px' }}>Prices are inclusive of GST.</p>
            )}
            {m.legacy && (
                <p style={{ fontSize: '10px', color: '#888', marginTop: '8px' }}>Older bill: amounts shown as saved at the time.</p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '28px', fontSize: '11px', color: '#444' }}>
                <div style={{ textAlign: 'center' }}>
                    <div>For {settings.storeName || 'My Store'}</div>
                    <div style={{ marginTop: '28px', borderTop: '1px solid #999', paddingTop: '2px' }}>Authorised signatory</div>
                </div>
            </div>

            <div style={S.footer}>
                <p style={{ fontWeight: '700', fontSize: '13px', margin: '0 0 4px' }}>{settings.footerMessage || 'Thank you for your business!'}</p>
                {settings.softwareCredit && <p style={{ color: '#aaa', fontSize: '10px', margin: 0 }}>{settings.softwareCredit}</p>}
            </div>
        </div>
    );
};

A4Invoice.propTypes = { m: PropTypes.object.isRequired, settings: PropTypes.object.isRequired };

// ── Thermal roll receipt (80 mm / 58 mm) ─────────────────────────────────────
// 80 mm paper prints about 72 mm wide; 58 mm prints about 48 mm.
const T = (w) => ({
    page: { width: w === '58mm' ? '48mm' : '72mm', fontFamily: '"Courier New", Courier, monospace', fontSize: w === '58mm' ? '10px' : '11px', color: '#000', lineHeight: '1.35' },
    center: { textAlign: 'center' },
    hr: { borderTop: '1px dashed #000', margin: '4px 0' },
    row: { display: 'flex', justifyContent: 'space-between', gap: '6px' },
    big: { fontSize: w === '58mm' ? '13px' : '15px', fontWeight: '700' },
});

const n2 = (n) => (Number(n) || 0).toFixed(2);

export const ThermalReceipt = ({ m, settings, width }) => {
    const t = T(width);
    const showTax = !m.isComposition && !m.isUnregistered;
    const showHsn = !m.isUnregistered; // plain bills from a shop that isn't GST registered
    return (
        <div style={t.page}>
            <div style={t.center}>
                <div style={t.big}>{settings.storeName || 'My Store'}</div>
                {settings.address && <div>{settings.address}</div>}
                {settings.phone && <div>Ph: {settings.phone}</div>}
                {settings.gstin && showHsn && <div>GSTIN: {settings.gstin}</div>}
                {settings.drugLicenceNo && <div>DL: {settings.drugLicenceNo}</div>}
                <div style={{ fontWeight: '700', marginTop: '3px' }}>{m.title}</div>
            </div>
            <div style={t.hr} />
            <div>{m.isReturn ? 'Credit note' : 'Bill'}: {m.id}</div>
            {m.refOrderId && <div>Against bill: {m.refOrderId}</div>}
            <div>{m.date} {m.time}</div>
            {m.cashier && <div>Cashier: {m.cashier.name || m.cashier.username}</div>}
            {m.buyer?.name && <div>To: {m.buyer.name}</div>}
            {m.buyer?.gstin && <div>GSTIN: {m.buyer.gstin}</div>}
            {m.buyer?.patientName && <div>Patient: {m.buyer.patientName}</div>}
            {m.buyer?.doctorName && <div>Dr: {m.buyer.doctorName}</div>}
            {m.placeOfSupply && m.interState && <div>Place of supply: {stateLabel(m.placeOfSupply)}</div>}
            {m.status === 'cancelled' && <div style={{ fontWeight: '700' }}>*** CANCELLED ***</div>}
            <div style={t.hr} />
            {m.lines.map((l, i) => (
                <div key={`${l.id}-${i}`} style={{ marginBottom: '3px' }}>
                    <div style={{ fontWeight: '700', wordBreak: 'break-word' }}>{l.baseName}{l.variantPart && l.variantPart !== 'Default' ? ` (${l.variantPart})` : ''}</div>
                    {(l.batchNo || l.serialNo) && <div style={{ fontSize: '0.9em' }}>{l.batchNo ? `B:${l.batchNo}${l.expiryDate ? ` E:${l.expiryDate}` : ''}` : `S/N ${l.serialNo}`}</div>}
                    {l.warrantyUntil && <div style={{ fontSize: '0.9em' }}>Warranty till {l.warrantyUntil}</div>}
                    {l.mrp > 0 && <div style={{ fontSize: '0.85em' }}>MRP {n2(l.mrp)}</div>}
                    <div style={t.row}>
                        <span>{l.quantity}{l.unit && l.unit !== 'pcs' ? l.unit : ''} x {n2(l.price)}{l.hsnCode && showHsn ? `  HSN ${l.hsnCode}` : ''}</span>
                        <span>{n2(l.lineTotal)}</span>
                    </div>
                    {showTax && l.gstRate > 0 && <div style={{ fontSize: '0.85em' }}>GST {l.gstRate}%</div>}
                </div>
            ))}
            <div style={t.hr} />
            {m.totals.discountAmount > 0 && <div style={t.row}><span>Discount</span><span>-{n2(m.totals.discountAmount)}</span></div>}
            <div style={t.row}><span>{showTax ? 'Taxable' : 'Subtotal'}</span><span>{n2(m.totals.taxableValue)}</span></div>
            {showTax && m.interState && <div style={t.row}><span>IGST</span><span>{n2(m.totals.igst)}</span></div>}
            {showTax && !m.interState && <div style={t.row}><span>CGST</span><span>{n2(m.totals.cgst)}</span></div>}
            {showTax && !m.interState && <div style={t.row}><span>SGST</span><span>{n2(m.totals.sgst)}</span></div>}
            {m.totals.roundOff !== 0 && <div style={t.row}><span>Round off</span><span>{m.totals.roundOff > 0 ? '+' : '-'}{n2(Math.abs(m.totals.roundOff))}</span></div>}
            <div style={{ ...t.row, ...t.big, marginTop: '3px' }}><span>TOTAL</span><span>{rs(m.totals.grandTotal)}</span></div>
            {m.savings > 0 && <div style={{ ...t.center, fontWeight: '700' }}>You saved {rs(m.savings)} on MRP</div>}
            <div style={t.hr} />
            <div style={t.row}><span>{m.isReturn ? 'Refund by' : 'Paid by'} {PAY_LABEL[m.paymentMethod] || 'Cash'}</span>{m.tenderedAmount != null && <span>{rs(m.tenderedAmount)}</span>}</div>
            {m.changeGiven > 0 && <div style={t.row}><span>Change</span><span>{rs(m.changeGiven)}</span></div>}
            {showTax && m.hsnSummary.length > 1 && (
                <>
                    <div style={t.hr} />
                    {m.hsnSummary.map((r) => (
                        <div key={`${r.hsnCode}-${r.gstRate}`} style={{ ...t.row, fontSize: '0.85em' }}>
                            <span>{r.hsnCode || '—'} @{r.gstRate}%</span>
                            <span>{n2(r.taxableValue)} / {n2(r.cgst + r.sgst + r.igst)}</span>
                        </div>
                    ))}
                </>
            )}
            {m.isComposition && <div style={{ fontSize: '0.85em', marginTop: '3px' }}>Composition taxable person, not eligible to collect tax on supplies.</div>}
            {m.pricesIncludeGst && !m.isComposition && <div style={{ fontSize: '0.85em', marginTop: '3px' }}>Prices inclusive of GST.</div>}
            <div style={t.hr} />
            <div style={t.center}>{settings.footerMessage || 'Thank you!'}</div>
            {settings.softwareCredit && <div style={{ ...t.center, fontSize: '0.8em' }}>{settings.softwareCredit}</div>}
        </div>
    );
};

ThermalReceipt.propTypes = { m: PropTypes.object.isRequired, settings: PropTypes.object.isRequired, width: PropTypes.oneOf(['80mm', '58mm']).isRequired };

/** Prints any saved order as an A4 invoice or a thermal roll receipt. */
export const Invoice = ({ order, settings, format = 'a4' }) => {
    const m = toReceiptModel(order);
    if (format === '80mm' || format === '58mm') return <ThermalReceipt m={m} settings={settings} width={format} />;
    return <A4Invoice m={m} settings={settings} />;
};

Invoice.propTypes = {
    order: PropTypes.object.isRequired,
    settings: PropTypes.object.isRequired,
    format: PropTypes.oneOf(['a4', '80mm', '58mm']),
};

export default Invoice;
