import { formatTradeInMoney, getTradeInPrices } from './tradeInPresentation';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

const formatBillDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};

export function canGenerateTradeInBill(order) {
  const approvedAmount = getTradeInPrices(order).approved;
  return order?.status === 'completed' && typeof approvedAmount === 'number' && Number.isFinite(approvedAmount);
}

export function buildTradeInBillHtml(order) {
  if (!canGenerateTradeInBill(order)) return '';

  const details = order.tradeInDetails || {};
  const prices = getTradeInPrices(order);
  const billId = String(order._id || 'order').slice(-8).toUpperCase();
  const customerName = details.customerName || order.customerId?.name || 'Customer';
  const deviceName = [details.model, details.storage].filter(Boolean).join(' · ') || 'Trade-in device';
  const billDate = formatBillDate(details.priceApproval?.approvedAt || order.updatedAt || order.createdAt);
  const rows = [
    ['Original estimated offer', prices.estimate],
    ['Inspection value', prices.inspection],
    ['Original admin offer', prices.initialAdminOffer],
    ['Member-agreed amount', prices.agreed],
    ['Final approved amount', prices.approved],
  ].filter(([, amount]) => amount !== undefined)
    .map(([label, amount], index, filteredRows) => `<tr${index === filteredRows.length - 1 ? ' class="final-row"' : ''}><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(formatTradeInMoney(amount))}</td></tr>`);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Phoneify Trade-in Bill - ${escapeHtml(billId)}</title>
  <style>
    :root { color-scheme: light; font-family: Arial, Helvetica, sans-serif; color: #172033; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #f3f6f8; padding: 32px 16px; }
    .bill { width: min(100%, 760px); margin: 0 auto; background: #fff; border: 1px solid #dfe6eb; border-radius: 14px; overflow: hidden; }
    .header { padding: 28px 34px; border-bottom: 3px solid #09a978; display: flex; justify-content: space-between; gap: 20px; align-items: flex-start; }
    .brand { color: #07966c; font-size: 18px; font-weight: 700; letter-spacing: .2px; }
    h1 { margin: 14px 0 5px; font-size: 25px; }
    .muted { color: #5b6778; font-size: 13px; line-height: 1.5; }
    .bill-meta { text-align: right; font-size: 13px; line-height: 1.7; }
    main { padding: 28px 34px 34px; }
    .status { display: inline-block; color: #087553; background: #e9fbf3; border: 1px solid #b8ecd5; padding: 6px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .details { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; padding: 18px 0 22px; border-bottom: 1px solid #e6ebef; }
    .details p { margin: 5px 0 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
    .label { color: #667386; font-size: 12px; }
    h2 { margin: 25px 0 10px; font-size: 16px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border-bottom: 1px solid #e6ebef; padding: 13px 8px; text-align: left; font-size: 14px; }
    th { color: #4d5b6c; font-weight: 500; }
    td { text-align: right; font-weight: 600; white-space: nowrap; }
    .final-row th, .final-row td { color: #087553; font-size: 16px; font-weight: 700; border-bottom: 0; }
    .payout { margin-top: 22px; padding: 14px 16px; background: #f5f8fa; border-radius: 9px; color: #4d5b6c; font-size: 12px; line-height: 1.6; }
    .footer { padding: 16px 34px 24px; color: #667386; font-size: 12px; border-top: 1px solid #e6ebef; line-height: 1.6; }
    .print-action { display: block; margin: 18px auto 0; border: 0; border-radius: 8px; background: #07966c; color: #fff; padding: 11px 18px; font-size: 14px; font-weight: 700; cursor: pointer; }
    @media (max-width: 520px) { .header { padding: 22px; } main { padding: 22px; } .footer { padding: 16px 22px 22px; } .details { grid-template-columns: 1fr; } }
    @media print {
      @page { size: A4; margin: 16mm; }
      body { background: #fff; padding: 0; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .bill { width: 100%; border: 0; border-radius: 0; }
      .print-action { display: none; }
    }
  </style>
</head>
<body>
  <article class="bill">
    <header class="header">
      <div><div class="brand">Phoneify</div><h1>Trade-in Final Bill</h1><div class="muted">Final settlement summary</div></div>
      <div class="bill-meta"><span class="status">DEAL APPROVED</span><br><strong>Bill #${escapeHtml(billId)}</strong><br><span class="muted">Date: ${escapeHtml(billDate)}</span></div>
    </header>
    <main>
      <section class="details" aria-label="Order and member details">
        <div><div class="label">Member</div><p>${escapeHtml(customerName)}</p></div>
        <div><div class="label">Device</div><p>${escapeHtml(deviceName)}</p></div>
        <div><div class="label">Order reference</div><p>#${escapeHtml(billId)}</p></div>
        <div><div class="label">Order date</div><p>${escapeHtml(formatBillDate(order.createdAt))}</p></div>
      </section>
      <h2>Price breakdown</h2>
      <table aria-label="Trade-in price breakdown"><tbody>${rows.join('')}</tbody></table>
      <div class="payout">This bill records the approved trade-in amount. Payout processing is handled separately; this document does not confirm that payment has been completed.</div>
      <button class="print-action" id="print-action" type="button">Print / Save as PDF</button>
    </main>
    <footer class="footer">Thank you for choosing Phoneify. Keep this bill for your records.</footer>
  </article>
</body>
</html>`;
}

export function openTradeInBill(order, browserWindow = window) {
  if (!canGenerateTradeInBill(order)) return false;
  const printWindow = browserWindow.open('', '_blank');
  if (!printWindow) return false;

  printWindow.opener = null;
  printWindow.addEventListener('load', () => {
    printWindow.focus();
    printWindow.print();
  }, { once: true });
  printWindow.document.open();
  printWindow.document.write(buildTradeInBillHtml(order));
  printWindow.document.close();
  printWindow.document.getElementById('print-action')?.addEventListener('click', () => {
    printWindow.focus();
    printWindow.print();
  });
  return true;
}
