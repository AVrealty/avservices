import type { PaymentsService } from "./payments.service.js";

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
export function paymentInvoice(invoice: Awaited<ReturnType<PaymentsService["invoice"]>>) {
  const money = (cents: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: invoice.currency }).format(
      cents / 100,
    );
  const date = invoice.paidAt
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/Chicago" }).format(
        invoice.paidAt,
      )
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Paid invoice · ${escape(invoice.reference)}</title><style>
  *{box-sizing:border-box}body{margin:0;padding:40px 20px;background:#f6f5f2;color:#0d1828;font:15px/1.6 system-ui,sans-serif}main{max-width:840px;margin:auto;padding:40px;background:white;border:1px solid #dfe3e8;border-radius:16px}header{display:flex;justify-content:space-between;align-items:center;gap:20px;border-bottom:2px solid #0d1828;padding-bottom:20px}h1{font-size:24px;margin:0}h2{font-size:20px;margin-top:28px}.paid{background:#edf9ef;color:#166534;border-radius:20px;padding:5px 14px;font-weight:600}.meta{color:#53647a;font-size:13px;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin:28px 0}caption{text-align:left;font-weight:600;margin-bottom:12px}th,td{text-align:right;padding:12px;border-bottom:1px solid #dfe3e8}th{background:#f6f8fa;font-size:12px;color:#53647a}th:first-child,td:first-child{text-align:left}.total{text-align:right;border-top:2px solid #0d1828;padding-top:16px}footer{border-top:1px solid #dfe3e8;margin-top:32px;padding-top:16px;color:#53647a;font-size:12px}@media(max-width:560px){main{padding:20px}header{align-items:flex-start}th,td{padding:8px;font-size:12px}}@media print{body{background:white;padding:0}main{border:0;padding:0}footer{color:#333}}
  </style></head><body><main><header><h1>AV Services · Paid invoice</h1><span class="paid">Paid in full</span></header>
  <p class="meta">Invoice ID: ${escape(invoice.id)}</p><h2>${escape(invoice.serviceName)}</h2><p>Service request: ${escape(invoice.reference)}</p><p class="meta">Paid on ${escape(date)} (Central Time) · ${invoice.method === "cash" ? "Cash, confirmed by staff" : "Online payment"}</p><p>${escape(invoice.scope)}</p>
  <table><caption>Approved service charges</caption><thead><tr><th scope="col">Service / labor</th><th scope="col">Quantity</th><th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead><tbody>${invoice.items.map((item) => `<tr><td>${escape(item.description)}</td><td>${item.quantity}</td><td>${money(item.unitPriceCents)}</td><td>${money(item.quantity * item.unitPriceCents)}</td></tr>`).join("")}</tbody></table><div class="total"><h2>Total paid: ${money(invoice.amountCents)}</h2><p>Balance due: ${money(0)}</p></div><footer>You can print this invoice or save it as a PDF using your browser.</footer></main></body></html>`;
}
