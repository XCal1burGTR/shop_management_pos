// Sales and profit figures for the dashboards. Pure functions, unit tested.
// Profit = net sales (what the customer paid, minus the GST collected for the government) - cost.
// GST is not the shop's money, so it never counts as revenue for profit or margin.

const num = (n) => Number(n) || 0;

/** GST collected on one bill. Credit notes (returns) give a negative amount. */
export const orderTax = (order) => {
    if (order?.gst?.totals && order.gst.totals.totalTax != null) return num(order.gst.totals.totalTax);
    return num(order?.totalGst); // bills made before the GST module
};

/** Cost of the goods on one bill (negative on a credit note, whose quantities are negative). */
export const orderCost = (order) => (order?.items || []).reduce(
    (s, item) => (item.costAtSale != null ? s + num(item.costAtSale) * num(item.quantity) : s), 0);

/**
 * Totals for a list of completed bills.
 * revenue: what customers paid, GST included (unchanged meaning).
 * netSales: revenue minus GST. profit and margin are based on netSales.
 */
export const summariseSales = (orders = []) => {
    let revenue = 0; let tax = 0; let cost = 0; let hasCost = false;
    for (const o of orders) {
        revenue += num(o.finalTotal);
        tax += orderTax(o);
        cost += orderCost(o);
        if ((o.items || []).some((i) => i.costAtSale != null)) hasCost = true;
    }
    const r2 = (n) => Math.round(n * 100) / 100;
    const netSales = r2(revenue - tax);
    const profit = hasCost ? r2(netSales - cost) : null;
    const margin = profit != null && netSales > 0 ? (profit / netSales) * 100 : null;
    return { revenue: r2(revenue), tax: r2(tax), netSales, cost: r2(cost), hasCost, profit, margin };
};
