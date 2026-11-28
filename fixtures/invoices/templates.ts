/**
 * Four invoice layouts, as different from each other as real vendors' invoices:
 *
 * - classic:     letterhead, bordered table, CGST/SGST summary (Acme, Fortune)
 * - modern:      minimal, accent colour, sans-serif (Bharat, Coastal)
 * - tally:       dense accounting-software GST invoice grid (Deccan, Ganga)
 * - handwritten: pre-printed bill book filled in by hand, prices incl. GST (Evergreen)
 */
import { STATE_CODES } from "../../src/lib/gstin";
import { amountInWords, formatINR } from "../../src/lib/money";
import type { InvoiceDoc } from "./compute";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function fmtDate(iso: string, style: "dmy" | "long" | "dot" = "dmy"): string {
  const [y, m, d] = iso.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (style === "long") return `${Number(d)} ${months[Number(m) - 1]} ${y}`;
  if (style === "dot") return `${d}.${m}.${y.slice(2)}`;
  return `${d}/${m}/${y}`;
}

const qtyFmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-IN") : n.toFixed(3));

function page(css: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { width: 210mm; min-height: 297mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${css}
</style></head><body>${body}</body></html>`;
}

// ---------------------------------------------------------------- classic

function classic(doc: InvoiceDoc): string {
  const s = doc.scenario;
  const v = doc.vendor;
  const initials = v.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("");
  const css = `
body { font-family: Georgia, "Times New Roman", serif; color: #1b1b1b; padding: 16mm 15mm; font-size: 11.5px; }
.head { display: flex; align-items: center; gap: 14px; border-bottom: 3px double #333; padding-bottom: 10px; }
.logo { width: 58px; height: 58px; border-radius: 50%; background: #7a1f1f; color: #fff; display: grid; place-items: center; font-size: 22px; font-weight: bold; letter-spacing: 1px; }
.co h1 { margin: 0; font-size: 20px; letter-spacing: .5px; }
.co div { color: #444; }
.title { text-align: center; font-size: 15px; letter-spacing: 4px; margin: 12px 0; font-weight: bold; }
.meta { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #333; }
.meta > div { padding: 8px 10px; }
.meta > div + div { border-left: 1px solid #333; }
.meta b { display: inline-block; min-width: 92px; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
th, td { border: 1px solid #333; padding: 6px 7px; }
th { background: #efe9e1; font-weight: bold; }
td.n { text-align: right; white-space: nowrap; }
.totals { width: 46%; margin-left: auto; margin-top: 8px; }
.totals td { border: none; padding: 3px 7px; }
.totals tr.grand td { border-top: 2px solid #333; font-weight: bold; font-size: 13px; }
.words { margin-top: 8px; font-style: italic; }
.note { margin-top: 12px; padding: 8px 10px; border: 1px dashed #7a1f1f; color: #7a1f1f; font-weight: bold; }
.foot { display: flex; justify-content: space-between; margin-top: 22px; }
.sign { text-align: right; }
.sign .line { margin-top: 40px; border-top: 1px solid #333; padding-top: 4px; width: 200px; margin-left: auto; }
`;
  const rows = doc.lines
    .map(
      (l) => `<tr><td>${l.no}</td><td>${esc(l.description)}</td><td>${l.hsn}</td><td class="n">${qtyFmt(l.qty)} ${l.unit}</td><td class="n">${formatINR(l.rate)}</td><td class="n">${formatINR(l.printedAmount)}</td></tr>`,
    )
    .join("");
  const taxRows = doc.taxes.map((t) => `<tr><td>${t.label}</td><td class="n">${formatINR(t.amount)}</td></tr>`).join("");
  return page(
    css,
    `
<div class="head">
  <div class="logo">${initials}</div>
  <div class="co"><h1>${esc(v.name.toUpperCase())}</h1>
    <div>${v.address.map(esc).join(", ")}</div>
    <div>Ph: ${v.phone} &nbsp;|&nbsp; ${v.email}</div>
    <div><b>GSTIN:</b> ${doc.vendorGstin}</div></div>
</div>
<div class="title">TAX INVOICE</div>
<div class="meta">
  <div><b>Bill To:</b><br><strong>${esc(doc.buyer.name)}</strong><br>${doc.buyer.address.map(esc).join("<br>")}<br>GSTIN: ${doc.buyer.gstin}</div>
  <div><b>Invoice No:</b> ${esc(s.invoiceNumber)}<br><b>Invoice Date:</b> ${fmtDate(s.invoiceDate)}<br>
  ${s.dueDate ? `<b>Due Date:</b> ${fmtDate(s.dueDate)}<br>` : ""}
  ${s.poRef ? `<b>PO Number:</b> ${esc(s.poRef)}<br>` : ""}
  <b>Place of Supply:</b> Karnataka (29)</div>
</div>
<table><thead><tr><th>#</th><th>Description of Goods / Services</th><th>HSN/SAC</th><th>Quantity</th><th>Rate (₹)</th><th>Amount (₹)</th></tr></thead><tbody>${rows}</tbody></table>
<table class="totals"><tbody>
  <tr><td>Taxable Value</td><td class="n">${formatINR(doc.subtotal)}</td></tr>
  ${taxRows}
  <tr class="grand"><td>Total Amount (₹)</td><td class="n">${formatINR(doc.total)}</td></tr>
</tbody></table>
<div class="words">${amountInWords(doc.total)}</div>
${s.note ? `<div class="note">${esc(s.note)}</div>` : ""}
<div class="foot">
  <div><b>Bank Details</b><br>${esc(doc.bank.name)}<br>A/c No: ${doc.bank.account}<br>IFSC: ${doc.bank.ifsc}<br><br>Payment terms: ${v.paymentTermsDays} days from invoice date.</div>
  <div class="sign">For ${esc(v.name)}<div class="line">Authorised Signatory</div></div>
</div>`,
  );
}

// ---------------------------------------------------------------- modern

function modern(doc: InvoiceDoc): string {
  const s = doc.scenario;
  const v = doc.vendor;
  const accent = v.key === "coastal" ? "#0f766e" : "#4338ca";
  const css = `
body { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; color: #222; font-size: 11px; }
.band { background: ${accent}; color: #fff; padding: 22px 18mm 18px; display: flex; justify-content: space-between; align-items: flex-end; }
.band h1 { margin: 0; font-size: 22px; font-weight: 600; }
.band .sub { opacity: .85; margin-top: 4px; }
.band .inv { text-align: right; }
.band .inv .big { font-size: 26px; font-weight: 300; letter-spacing: 2px; }
.wrap { padding: 12mm 18mm; }
.cols { display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 18px; }
.label { text-transform: uppercase; font-size: 9px; letter-spacing: 1px; color: #888; margin-bottom: 4px; }
table { width: 100%; border-collapse: collapse; margin-top: 24px; }
th { text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 1px; color: #888; border-bottom: 2px solid ${accent}; padding: 6px 4px; }
td { padding: 9px 4px; border-bottom: 1px solid #eee; }
.r { text-align: right; }
.sum { width: 40%; margin-left: auto; margin-top: 14px; }
.sum div { display: flex; justify-content: space-between; padding: 4px 0; }
.sum .grand { border-top: 2px solid ${accent}; margin-top: 6px; padding-top: 8px; font-size: 15px; font-weight: 600; color: ${accent}; }
.foot { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 18px; color: #555; }
`;
  const rows = doc.lines
    .map(
      (l) => `<tr><td>${esc(l.description)}<div style="color:#999;font-size:9px">HSN/SAC ${l.hsn}</div></td><td class="r">${qtyFmt(l.qty)} ${l.unit}</td><td class="r">₹${formatINR(l.rate)}</td><td class="r">${l.taxRate}%</td><td class="r">₹${formatINR(l.printedAmount)}</td></tr>`,
    )
    .join("");
  return page(
    css,
    `
<div class="band">
  <div><h1>${esc(v.name)}</h1><div class="sub">${v.address.map(esc).join(" · ")}</div><div class="sub">GSTIN ${doc.vendorGstin}</div></div>
  <div class="inv"><div class="big">INVOICE</div><div>${esc(s.invoiceNumber)}</div></div>
</div>
<div class="wrap">
  <div class="cols">
    <div><div class="label">Billed to</div><strong>${esc(doc.buyer.name)}</strong><br>${doc.buyer.address.map(esc).join("<br>")}<br>GSTIN ${doc.buyer.gstin}</div>
    <div><div class="label">Issued</div>${fmtDate(s.invoiceDate, "long")}${s.dueDate ? `<div class="label" style="margin-top:10px">Due</div>${fmtDate(s.dueDate, "long")}` : ""}</div>
    <div>${s.poRef ? `<div class="label">Your reference</div>${esc(s.poRef)}` : ""}<div class="label" style="margin-top:10px">Place of supply</div>Karnataka</div>
  </div>
  <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="sum">
    <div><span>Subtotal</span><span>₹${formatINR(doc.subtotal)}</span></div>
    ${doc.taxes.map((t) => `<div><span>${t.label}</span><span>₹${formatINR(t.amount)}</span></div>`).join("")}
    <div class="grand"><span>Amount due</span><span>₹${formatINR(doc.total)}</span></div>
  </div>
  <div class="foot">
    <div><div class="label">Pay to</div>${esc(doc.bank.name)}<br>Account ${doc.bank.account}<br>IFSC ${doc.bank.ifsc}</div>
    <div><div class="label">Questions</div>${v.email}<br>${v.phone}<br><br>Thank you for your business.</div>
  </div>
</div>`,
  );
}

// ---------------------------------------------------------------- tally

function tally(doc: InvoiceDoc): string {
  const s = doc.scenario;
  const v = doc.vendor;
  const css = `
body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #000; padding: 10mm; }
.box { border: 1px solid #000; }
.t { text-align: center; font-weight: bold; font-size: 13px; padding: 4px; border-bottom: 1px solid #000; }
.g2 { display: grid; grid-template-columns: 1fr 1fr; }
.g2 > div { padding: 5px 6px; }
.g2 > div:first-child { border-right: 1px solid #000; }
.kv { display: grid; grid-template-columns: 1fr 1fr; }
.kv > div { border-bottom: 1px solid #000; padding: 3px 5px; min-height: 30px; }
.kv > div:nth-child(odd) { border-right: 1px solid #000; }
.kv span { display: block; color: #333; font-size: 9px; }
.bt { border-top: 1px solid #000; }
table { width: 100%; border-collapse: collapse; }
th, td { border-right: 1px solid #000; padding: 3px 4px; vertical-align: top; }
th { border-bottom: 1px solid #000; font-size: 9px; }
th:last-child, td:last-child { border-right: none; }
td.n { text-align: right; }
tr.filler td { height: 120px; }
tr.tot td { border-top: 1px solid #000; font-weight: bold; }
.small { font-size: 9px; }
`;
  const rows = doc.lines
    .map(
      (l) => `<tr><td>${l.no}</td><td><b>${esc(l.description)}</b></td><td>${l.hsn}</td><td class="n">${qtyFmt(l.qty)} ${l.unit}</td><td class="n">${formatINR(l.rate)}</td><td>${l.unit}</td><td class="n">${formatINR(l.printedAmount)}</td></tr>`,
    )
    .join("");
  const taxRows = doc.taxes
    .map((t) => `<tr><td></td><td class="n"><b>${t.label.replace(" @ ", " Output @ ")}</b></td><td></td><td></td><td></td><td></td><td class="n">${formatINR(t.amount)}</td></tr>`)
    .join("");
  const hsnRows = doc.lines
    .map((l) => {
      const tax = (l.amount * l.taxRate) / 100;
      return `<tr><td>${l.hsn}</td><td class="n">${formatINR(l.amount)}</td><td class="n">${l.taxRate}%</td><td class="n">${formatINR(tax)}</td></tr>`;
    })
    .join("");
  return page(
    css,
    `
<div class="box">
  <div class="t">Tax Invoice</div>
  <div class="g2">
    <div><b>${esc(v.name)}</b><br>${v.address.map(esc).join("<br>")}<br>GSTIN/UIN: ${doc.vendorGstin}<br>State Name: ${STATE_CODES[v.stateCode]}, Code: ${v.stateCode}<br>E-Mail: ${v.email}</div>
    <div style="padding:0"><div class="kv">
      <div><span>Invoice No.</span><b>${esc(s.invoiceNumber)}</b></div><div><span>Dated</span><b>${fmtDate(s.invoiceDate, "long").replace(/ /g, "-")}</b></div>
      <div><span>Delivery Note</span></div><div><span>Mode/Terms of Payment</span>${v.paymentTermsDays} Days</div>
      <div><span>Buyer's Order No.</span><b>${s.poRef ? esc(s.poRef) : ""}</b></div><div><span>Dated</span></div>
      <div><span>Dispatched through</span>Road</div><div><span>Destination</span>Bengaluru</div>
    </div></div>
  </div>
  <div class="bt" style="padding:5px 6px">Buyer (Bill to)<br><b>${esc(doc.buyer.name)}</b><br>${doc.buyer.address.map(esc).join(", ")}<br>GSTIN/UIN: ${doc.buyer.gstin} &nbsp; State Name: Karnataka, Code: 29</div>
  <table class="bt"><thead><tr><th>Sl No.</th><th>Description of Goods</th><th>HSN/SAC</th><th>Quantity</th><th>Rate</th><th>per</th><th>Amount</th></tr></thead>
  <tbody>${rows}${taxRows}<tr class="filler"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr class="tot"><td></td><td class="n">Total</td><td></td><td></td><td></td><td></td><td class="n">₹ ${formatINR(doc.total)}</td></tr></tbody></table>
  <div class="bt" style="padding:4px 6px">Amount Chargeable (in words)<br><b>INR ${amountInWords(doc.total).replace(/^Rupees /, "")}</b></div>
  <table class="bt small"><thead><tr><th>HSN/SAC</th><th>Taxable Value</th><th>${doc.interState ? "IGST" : "GST"} Rate</th><th>Tax Amount</th></tr></thead><tbody>${hsnRows}
  <tr class="tot"><td>Total</td><td class="n">${formatINR(doc.subtotal)}</td><td></td><td class="n">${formatINR(doc.taxTotal)}</td></tr></tbody></table>
  <div class="g2 bt"><div class="small">Company's Bank Details<br>Bank Name: ${esc(doc.bank.name)}<br>A/c No.: ${doc.bank.account}<br>Branch &amp; IFS Code: ${doc.bank.ifsc}<br><br>Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
  <div style="text-align:right">for ${esc(v.name)}<br><br><br><br>Authorised Signatory</div></div>
</div>
<div style="text-align:center;margin-top:4px" class="small">This is a Computer Generated Invoice</div>`,
  );
}

// ---------------------------------------------------------------- handwritten

function handwritten(doc: InvoiceDoc): string {
  const s = doc.scenario;
  const v = doc.vendor;
  const hand = `font-family: "Bradley Hand", "Noteworthy", "Segoe Print", "Comic Sans MS", cursive; color: #1d2c6b; font-size: 15px;`;
  const css = `
body { font-family: "Times New Roman", serif; background: #fbf8ef; padding: 12mm 14mm; color: #8b1a1a; font-size: 11px; }
.hdr { text-align: center; border-bottom: 2px solid #8b1a1a; padding-bottom: 6px; }
.hdr h1 { margin: 0; font-size: 24px; letter-spacing: 1px; }
.h { ${hand} }
.row { display: flex; justify-content: space-between; margin-top: 10px; }
.fill { border-bottom: 1px dotted #8b1a1a; min-width: 160px; display: inline-block; padding: 0 4px; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; }
th, td { border: 1px solid #8b1a1a; padding: 5px 6px; }
th { font-weight: normal; }
td { height: 30px; }
td.n { text-align: right; }
.stamp { margin-top: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
.round { width: 110px; height: 110px; border: 3px solid #5b4bb7; border-radius: 50%; color: #5b4bb7; display: grid; place-items: center; text-align: center; font-size: 10px; transform: rotate(-12deg); opacity: .75; font-weight: bold; }
`;
  const rows = doc.lines
    .map(
      (l) => `<tr><td class="h">${l.no}</td><td class="h">${esc(l.description)}</td><td class="h n">${qtyFmt(l.qty)} ${l.unit}</td><td class="h n">${formatINR(l.rate)}</td><td class="h n">${formatINR(l.printedAmount)}</td></tr>`,
    )
    .join("");
  const blanks = Array.from({ length: 4 }, () => `<tr><td></td><td></td><td></td><td></td><td></td></tr>`).join("");
  const gstLine = doc.taxes.map((t) => `${t.label.split(" ")[0]} ${formatINR(t.amount)}`).join(" + ");
  return page(
    css,
    `
<div class="hdr"><div>|| Sri Manjunatha Prasanna ||</div><h1>${esc(v.name.toUpperCase())}</h1>
<div>Wholesale Dealers in Rice, Pulses &amp; Spices</div><div>${v.address.map(esc).join(", ")} · Ph: ${v.phone}</div>
<div>GSTIN: ${doc.vendorGstin}</div></div>
<div class="row"><div>Bill No: <span class="fill h">${esc(s.invoiceNumber)}</span></div><div>Date: <span class="fill h">${fmtDate(s.invoiceDate, "dot")}</span></div></div>
<div class="row"><div>M/s: <span class="fill h" style="min-width:320px">${esc(doc.buyer.name)}, Peenya</span></div><div>${s.poRef ? `Order Ref: <span class="fill h">${esc(s.poRef.replace(/^Order Ref\s*/i, ""))}</span>` : ""}</div></div>
<table><thead><tr><th style="width:36px">Sl.</th><th>Particulars</th><th style="width:110px">Qty</th><th style="width:100px">Rate</th><th style="width:120px">Amount Rs.</th></tr></thead>
<tbody>${rows}${blanks}
<tr><td colspan="4" class="n">TOTAL (incl. GST)</td><td class="h n"><b>${formatINR(doc.total)}</b></td></tr></tbody></table>
<div style="margin-top:8px">Rupees in words: <span class="h">${amountInWords(doc.total).replace(/^Rupees /, "")}</span></div>
<div style="margin-top:6px">All rates are inclusive of GST @ 5%. Taxable value <span class="h">${formatINR(doc.subtotal)}</span>, GST <span class="h">${gstLine}</span></div>
<div class="stamp"><div>Bank: ${esc(doc.bank.name)}<br>A/c ${doc.bank.account} · IFSC ${doc.bank.ifsc}<br><br>E. &amp; O.E. · Goods once sold will not be taken back.</div>
<div class="round">${esc(v.name.toUpperCase())}<br>BENGALURU</div>
<div style="text-align:center"><span class="h" style="font-size:20px">R. Gowda</span><br>Signature</div></div>`,
  );
}

export function renderInvoiceHtml(doc: InvoiceDoc): string {
  switch (doc.scenario.template) {
    case "classic":
      return classic(doc);
    case "modern":
      return modern(doc);
    case "tally":
      return tally(doc);
    case "handwritten":
      return handwritten(doc);
  }
}
