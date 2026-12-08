// Xero invoicing in Trade Hub: the Setup card (connect Xero, automatic
// invoicing on or off) and the invoice part of each trade order (make the
// invoice, open it in Xero, see or redraft its email). All of it runs on
// the trade server, so it only works at trade.tapedup.co.uk.
import { html, icon, toast, busy, armed, fmtDate, money } from '../ui.js';
import { serverApi, SERVER_FEATURES } from '../server.js';
import { TRADE_SERVER } from '../env.js';

// --- Setup -----------------------------------------------------------------
export function xeroSetupCard() {
  return html`<section class="card" data-xero-setup>
    <div class="card__head"><h2 class="h2">Xero invoices</h2><span class="muted small">Every order becomes an invoice in Xero</span></div>
    <div data-xero-body><p class="muted small" style="margin:0">${SERVER_FEATURES ? 'Checking Xero…' : ''}</p></div></section>`;
}

export async function mountXeroSetup(card) {
  if (!card) return;
  const body = card.querySelector('[data-xero-body]');
  if (!SERVER_FEATURES) {
    body.innerHTML = String(html`<p class="muted small" style="margin:0">Xero invoicing is set up at <a href="${TRADE_SERVER}/#/setup" target="_blank" rel="noopener">trade.tapedup.co.uk</a>.</p>`);
    return;
  }
  // Back from Xero's sign-in: say how it went, then tidy the address.
  const back = new URLSearchParams(location.search).get('xero');
  if (back) {
    toast(back === 'connected' ? 'Xero is connected' : `Xero: ${back}`, back === 'connected' ? '' : 'err');
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }
  let s;
  try { s = await serverApi('/api/xero/status'); } catch (err) {
    body.innerHTML = String(html`<div class="notice notice--err">${icon('circle-alert')}<div>${err.message}</div></div>`);
    return;
  }
  if (!card.isConnected) return;
  const draw = () => {
    body.innerHTML = String(!s.configured ? html`
      <p class="fn__desc" style="margin:0">Not set up on the server yet: add <code>XERO_CLIENT_ID</code> and <code>XERO_CLIENT_SECRET</code> in Coolify (from a Xero app at developer.xero.com) and redeploy. The README in tapedup-trade-server has the steps.</p>`
    : !s.connected ? html`
      <div class="fn" style="border-top:0;padding-top:0">
        <p class="fn__desc" style="margin:0">Connect TapedUp's Xero once. Then every order is invoiced in Xero within 5 minutes: trade orders to the dealer's contact (Sales - B2B), shop orders to one retail contact (Sales - Retail). You can also make one by hand here or from the order in Shopify.</p>
        <a class="btn btn--sm" href="/api/xero/connect">${icon('link', 'i--sm')}Connect Xero</a>
      </div>`
    : html`
      <div class="list">
        <div class="list__item"><span class="tl__icon">${icon('check', 'i--sm')}</span>
          <span class="list__main"><span class="strong">Connected to ${s.organisation}</span><span class="muted small">by ${s.connectedBy || 'someone'} · ${fmtDate(s.connectedAt)} · ${s.created} invoice${s.created === 1 ? '' : 's'} made${s.failed ? `, ${s.failed} needing a look` : ''}</span></span>
          <button class="btn btn--ghost btn--sm" data-disconnect>${icon('unlink', 'i--sm')}Disconnect</button></div>
      </div>
      <div class="list" style="margin-top:14px">
        <label class="check"><input type="checkbox" data-auto="trade" ${s.trade ? 'checked' : ''}>
          <span><span class="strong">Trade orders</span> <span class="muted small">→ the dealer's Xero contact, account ${s.accounts?.trade || '202'} (Sales - B2B)</span><br>
          <span class="muted small">The invoice email goes to the dealer using the Invoice templates: it waits in the Outbox unless the template is set to send automatically. Each one is logged on their CRM timeline.</span></span></label>
        <label class="check" style="margin-top:10px"><input type="checkbox" data-auto="retail" ${s.retail ? 'checked' : ''}>
          <span><span class="strong">Shop orders (B2C)</span> <span class="muted small">→ one "Shopify Retail Customers" contact, account ${s.accounts?.retail || '201'} (Sales - Retail)</span><br>
          <span class="muted small">No email to the customer: Shopify already sends their receipt.</span></span></label>
      </div>
      <p class="muted small" style="margin:12px 0 0">Checked every 5 minutes${s.since ? `, for orders since ${fmtDate(s.since)}` : '; only orders placed after you first switch one on'}.</p>
      <div class="notice notice--info" style="margin-top:12px">${icon('scale')}<div class="small">${s.recordsPayments
        ? 'Payments taken in Shopify are recorded on the invoice in Xero automatically.'
        : html`<strong>Reconciling:</strong> switch on "Shopify payouts" below and each payout's bank line matches with one click. Bank transfers from dealers match their invoice by amount and reference. Don't code payouts straight to Sales - Retail, or sales count twice.`}</div></div>
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle)">
        <p style="margin:0"><span class="strong">Catch up past orders</span><br>
        <span class="muted small">Invoices orders placed before automatic invoicing started, dated on the order day, with no emails and nothing on dealer timelines. Trade orders you already invoiced by hand are linked, not invoiced again. Preview first.</span></p>
        <div class="row row--wrap" style="gap:6px;align-items:center;margin-top:8px">
          <label class="small muted">From <input class="input input--sm" type="date" data-bf-from value="2026-08-01" style="width:auto"></label>
          <button class="btn btn--sm btn--outline" data-bf-preview>${icon('eye', 'i--sm')}Preview</button>
        </div>
        <div data-bf-out style="margin-top:10px"></div>
      </div>
      <div data-payouts style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle)"></div>
      <div data-stock style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle)"></div>
`);
    if (s.connected) { mountPayouts(body.querySelector('[data-payouts]')); mountStock(body.querySelector('[data-stock]')); }
    const dis = body.querySelector('[data-disconnect]');
    if (dis) armed(dis, () => busy(dis, () => serverApi('/api/xero/disconnect', { method: 'POST', body: {} })).then((r) => { s = r; toast('Xero disconnected'); draw(); }).catch(() => {}), 'Click again: stops invoicing');
    body.querySelectorAll('[data-auto]').forEach((box) => box.addEventListener('change', () => {
      const which = box.dataset.auto;
      busy(box, () => serverApi('/api/xero/auto', { method: 'POST', body: { [which]: box.checked } }))
        .then((r) => { s = r; toast(`${which === 'trade' ? 'Trade' : 'Shop'} orders: automatic invoicing ${r[which] ? 'on' : 'off'}`); draw(); })
        .catch(() => { box.checked = !box.checked; });
    }));
    const bfBtn = body.querySelector('[data-bf-preview]');
    if (bfBtn) bfBtn.addEventListener('click', () => {
      const out = body.querySelector('[data-bf-out]');
      const from = body.querySelector('[data-bf-from]').value;
      const label = { todo: 'To invoice', link: 'Link to', made: 'Made', linked: 'Linked', done: 'Already invoiced', skipped: 'Skipped', failed: 'Failed' };
      const show = (r, running) => {
        const counts = {};
        r.items.forEach((i) => { counts[i.state] = (counts[i.state] || 0) + 1; });
        const todoN = r.items.filter((i) => i.state === 'todo' || i.state === 'link').length;
        out.innerHTML = String(html`
          <p class="small" style="margin:0 0 8px">${r.items.length} orders from ${fmtDate(r.from)}: ${Object.entries(counts).map(([k, n]) => `${n} ${label[k].toLowerCase()}`).join(', ')}.</p>
          <div class="table-wrap" style="max-height:320px;overflow:auto"><table class="table"><thead><tr><th>Order</th><th>Date</th><th>Type</th><th class="num">Total</th><th>Paid by</th><th>Invoice</th></tr></thead>
          <tbody>${r.items.map((i) => html`<tr><td class="strong">${i.name}</td><td class="nowrap small">${fmtDate(i.date)}</td><td class="small">${i.channel === 'trade' ? 'Trade' : 'Shop'}</td><td class="num">${money(i.total)}</td><td class="small">${i.gateway.replace('Trade Account – Invoice / Net Terms', 'terms')}</td>
            <td class="small">${label[i.state]}${i.invoiceNumber ? ` ${i.invoiceNumber}` : ''}${i.error ? html` <span style="color:var(--state-danger)">${i.error}</span>` : ''}</td></tr>`)}</tbody></table></div>
          ${todoN ? html`<button class="btn btn--sm" style="margin-top:8px" data-bf-run ${running ? 'disabled' : ''}>${icon('receipt', 'i--sm')}${running ? `Invoicing… ${todoN} to go` : `Invoice ${todoN} order${todoN === 1 ? '' : 's'} in Xero`}</button>` : ''}`);
        const run = out.querySelector('[data-bf-run]');
        if (run && !running) run.addEventListener('click', async () => {
          let r2 = r;
          show(r2, true);
          try {
            for (let n = 0; n < 40; n++) {
              r2 = await serverApi('/api/xero/backfill', { method: 'POST', body: { from, to: r.to, run: true } });
              show(r2, r2.left > 0);
              if (!r2.left || r2.items.some((i) => i.state === 'todo' && i.error)) break;
              await new Promise((ok) => setTimeout(ok, 8000)); // Xero allows 60 calls a minute
            }
            toast(r2.left ? `${r2.left} still to do: run it again in a minute` : 'Past orders are invoiced in Xero');
          } catch (err) { show(r2, false); }
        });
      };
      busy(bfBtn, () => serverApi('/api/xero/backfill', { method: 'POST', body: { from } })).then((r) => show(r, false)).catch(() => {});
    });
  };
  draw();
}

const errBox = (err) => html`<div class="notice notice--err">${icon('circle-alert')}<div class="small">${err.message}</div></div>`;

// Shopify payouts: posted to Xero so the payout's bank line matches with one click.
async function mountPayouts(box) {
  if (!box) return;
  const intro = html`<p style="margin:0"><span class="strong">Shopify payouts</span><br>
    <span class="muted small">For each payout: the orders' invoices are paid into the Shopify clearing account, Shopify's fees go to 496, and the payout is transferred to the bank on its date. In Bank reconciliation the payout line then shows its match: click OK. The clearing account goes back to £0 each time.</span></p>`;
  box.innerHTML = String(html`${intro}<p class="muted small" style="margin:8px 0 0">Loading payouts…</p>`);
  let v; let cfg;
  try { [v, cfg] = await Promise.all([serverApi('/api/xero/payouts'), serverApi('/api/xero/sync')]); } catch (err) { box.innerHTML = String(html`${intro}${errBox(err)}`); return; }
  const label = { ready: 'Ready to post', posted: 'Posted', needs_you: 'Needs you', failed: 'Failed' };
  const opts = (sel) => v.banks.map((b) => html`<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${b.name}${b.code ? ` (${b.code})` : ''}</option>`);
  const draw = () => {
    const ready = v.payouts.filter((p) => p.state === 'ready' || p.state === 'failed').length;
    box.innerHTML = String(html`${intro}
      <div class="row row--wrap" style="gap:10px;align-items:center;margin-top:8px">
        <label class="small muted">Clearing account <select class="input input--sm" data-pa="clearingAccountId" style="width:auto">${opts(v.clearing)}</select></label>
        <label class="small muted">Payouts land in <select class="input input--sm" data-pa="bankAccountId" style="width:auto">${opts(v.bank)}</select></label>
        <label class="small muted">Payouts from <input class="input input--sm" type="date" data-pa="payoutsSince" value="${v.since}" style="width:auto"></label>
      </div>
      <label class="check" style="margin-top:10px"><input type="checkbox" data-pa-auto ${cfg.payouts ? 'checked' : ''}>
        <span><span class="strong">Post new payouts automatically</span> <span class="muted small">checked every hour</span></span></label>
      ${v.payouts.length ? html`<div class="table-wrap" style="margin-top:10px;max-height:320px;overflow:auto"><table class="table"><thead><tr><th>Payout</th><th class="num">Net</th><th>Invoices</th><th class="num">Fees</th><th>State</th><th></th></tr></thead>
        <tbody>${v.payouts.map((p) => html`<tr><td class="nowrap">${fmtDate(p.date)}</td><td class="num">${money(p.net)}</td>
          <td class="small">${p.state === 'posted' ? (p.summary?.invoices || []).join(', ') : (p.charges || []).map((c) => c.invoiceNumber).join(', ')}${(p.unmatched || []).length ? html` <span class="muted">+ ${p.unmatched.map((u) => u.order).join(', ')} (no invoice: Sales - Retail)</span>` : ''}</td>
          <td class="num">${p.fees != null ? money(p.fees) : p.summary ? money(p.summary.fees) : ''}</td>
          <td class="small">${label[p.state]}${(p.problems || []).length ? html` <span style="color:var(--state-danger)">${p.problems.join('; ')}</span>` : ''}${p.error && p.state === 'failed' ? html` <span style="color:var(--state-danger)">${p.error}</span>` : ''}</td>
          <td>${p.state === 'ready' || p.state === 'failed' ? html`<button class="btn btn--sm btn--outline" data-pa-post="${p.payoutId}">Post</button>` : ''}</td></tr>`)}</tbody></table></div>`
        : html`<p class="muted small" style="margin:10px 0 0">No Shopify payouts since ${fmtDate(v.since)}.</p>`}
      ${ready > 1 ? html`<button class="btn btn--sm" style="margin-top:8px" data-pa-all>${icon('landmark', 'i--sm')}Post ${ready} payouts to Xero</button>` : ''}`);
    const reload = () => Promise.all([serverApi('/api/xero/payouts'), serverApi('/api/xero/sync')]).then(([a, b]) => { v = a; cfg = b; draw(); });
    box.querySelectorAll('[data-pa]').forEach((el) => el.addEventListener('change', () => {
      busy(el, () => serverApi('/api/xero/sync', { method: 'POST', body: { [el.dataset.pa]: el.value } }).then(reload)).catch(() => {});
    }));
    const auto = box.querySelector('[data-pa-auto]');
    auto.addEventListener('change', () => busy(auto, () => serverApi('/api/xero/sync', { method: 'POST', body: { payouts: auto.checked } }))
      .then((r) => { cfg = r; toast(`Automatic payout posting ${r.payouts ? 'on' : 'off'}`); }).catch(() => { auto.checked = !auto.checked; }));
    const post = (btn, payoutId) => busy(btn, () => serverApi('/api/xero/payouts/post', { method: 'POST', body: payoutId ? { payoutId } : {} }))
      .then((r) => { toast(r.posted ? `${r.posted} payout${r.posted === 1 ? '' : 's'} posted: match ${r.posted === 1 ? 'it' : 'them'} in Bank reconciliation` : 'Nothing posted: see the table'); return reload(); })
      .catch(() => reload().catch(() => {}));
    box.querySelectorAll('[data-pa-post]').forEach((b) => b.addEventListener('click', () => post(b, b.dataset.paPost)));
    const all = box.querySelector('[data-pa-all]');
    if (all) all.addEventListener('click', () => post(all, null));
  };
  draw();
}

// Stock: Xero's tracked items moved to Shopify's available counts.
async function mountStock(box) {
  if (!box) return;
  const intro = html`<p style="margin:0"><span class="strong">Stock: match Xero to Shopify</span><br>
    <span class="muted small">Shopify's counts are right. Each tracked Xero item (matched by SKU) is moved to Shopify's available quantity: one zero-total bill for increases and one credit note for decreases, from "Inventory Adjustments", at the item's average cost, the other side on 240-002 Stock Count Adjustment.</span></p>`;
  const show = async () => {
    box.innerHTML = String(html`${intro}<p class="muted small" style="margin:8px 0 0">Comparing…</p>`);
    let r; let cfg;
    try { [r, cfg] = await Promise.all([serverApi('/api/xero/stock'), serverApi('/api/xero/sync')]); } catch (err) { box.innerHTML = String(html`${intro}${errBox(err)}`); return; }
    const label = { change: 'Will change', same: 'Matches', no_cost: 'No cost in Xero: set a purchase price', not_in_shopify: 'Not in Shopify: left alone' };
    const diff = r.items.filter((i) => i.state !== 'same');
    box.innerHTML = String(html`${intro}
      <label class="check" style="margin-top:10px"><input type="checkbox" data-st-auto ${cfg.stock ? 'checked' : ''}>
        <span><span class="strong">Sync every night</span> <span class="muted small">after 2am${cfg.stockLastRun ? ` · last run ${fmtDate(cfg.stockLastRun)}` : ''}</span></span></label>
      <p class="small" style="margin:10px 0 6px">${r.items.length} tracked items: ${r.changes} to change, ${r.items.filter((i) => i.state === 'same').length} already match.${r.untracked.length ? ` ${r.untracked.length} Shopify SKUs aren't tracked items in Xero.` : ''}</p>
      ${diff.length ? html`<div class="table-wrap" style="max-height:320px;overflow:auto"><table class="table"><thead><tr><th>SKU</th><th class="num">Xero</th><th class="num">Shopify</th><th class="num">Change</th><th class="num">Value</th><th>State</th></tr></thead>
        <tbody>${diff.map((i) => html`<tr><td class="small"><span class="strong">${i.code}</span><br><span class="muted">${i.name}</span></td><td class="num">${i.xero}</td><td class="num">${i.shopify ?? '–'}</td>
          <td class="num">${i.change > 0 ? `+${i.change}` : i.change || ''}</td><td class="num">${i.value ? money(i.value) : ''}</td><td class="small">${label[i.state]}</td></tr>`)}</tbody></table></div>` : ''}
      ${r.untracked.length ? html`<details style="margin-top:8px"><summary class="small muted">Shopify SKUs not tracked in Xero (${r.untracked.length})</summary><p class="small muted" style="margin:6px 0 0">${r.untracked.map((u) => `${u.code} (${u.shopify})`).join(', ')}</p></details>` : ''}
      ${r.changes ? html`<button class="btn btn--sm" style="margin-top:8px" data-st-run>${icon('package-check', 'i--sm')}Update ${r.changes} item${r.changes === 1 ? '' : 's'} in Xero</button>` : ''}`);
    const auto = box.querySelector('[data-st-auto]');
    auto.addEventListener('change', () => busy(auto, () => serverApi('/api/xero/sync', { method: 'POST', body: { stock: auto.checked } }))
      .then((c) => toast(`Nightly stock sync ${c.stock ? 'on' : 'off'}`)).catch(() => { auto.checked = !auto.checked; }));
    const run = box.querySelector('[data-st-run]');
    if (run) armed(run, () => busy(run, () => serverApi('/api/xero/stock/sync', { method: 'POST', body: {} }))
      .then((x) => { toast(`Xero stock updated: ${x.up} up, ${x.down} down`); show(); }).catch(() => {}), 'Click again to post the adjustments');
  };
  show();
}

// --- On orders ---------------------------------------------------------------
// Invoice records by numeric order id, loaded once per visit and updated as invoices are made.
let invoices = null;
let loadingInvoices = null;
const numeric = (id) => String(id).split('/').pop();

/** Loads the invoice records (latest 200); `onLoad` redraws when they arrive. */
export function loadInvoices(onLoad) {
  if (!SERVER_FEATURES || invoices || loadingInvoices) return;
  loadingInvoices = serverApi('/api/xero/invoices')
    .then((r) => { invoices = new Map(r.items.map((i) => [numeric(i.orderId), i])); onLoad(); })
    .catch(() => { invoices = new Map(); })
    .finally(() => { loadingInvoices = null; });
}

export const invoiceFor = (orderId) => (invoices ? invoices.get(numeric(orderId)) : null);

/** A short label for the orders table. */
export function invoiceBadge(orderId) {
  const i = invoiceFor(orderId);
  if (!i) return '';
  if (i.status === 'created') return html`<span class="badge ${i.paid ? 'badge--active' : 'badge--cyan'}" title="Xero invoice">${i.invoiceNumber}</span>`;
  if (i.status === 'failed') return html`<span class="badge badge--warn" title="${i.error || ''}">Invoice failed</span>`;
  return '';
}

/** The invoice block under an opened order. */
export function invoicePanel(o) {
  if (!SERVER_FEATURES) return html`<p class="muted small" style="margin:8px 0 0">Xero invoices are made at <a href="${TRADE_SERVER}/#/orders" target="_blank" rel="noopener">trade.tapedup.co.uk</a> or from the order in Shopify (More actions → Xero invoice).</p>`;
  const i = invoiceFor(o.id);
  if (i && i.status === 'created') {
    return html`<div class="row row--wrap" style="margin-top:8px;gap:6px;align-items:center">
      <span class="small"><span class="strong">Xero ${i.invoiceNumber}</span> · ${money(i.total)} · ${i.paid ? 'paid' : 'unpaid'}</span>
      <a class="btn btn--sm btn--outline" href="${i.xeroUrl}" target="_blank" rel="noopener">${icon('external-link', 'i--sm')}Open in Xero</a>
      ${i.outboxId ? html`<a class="btn btn--ghost btn--sm" href="#/outbox">${icon('mail', 'i--sm')}Email in the Outbox</a>`
        : html`<button class="btn btn--ghost btn--sm" data-invoice-email="${o.id}">${icon('mail', 'i--sm')}Draft the invoice email</button>`}
    </div>`;
  }
  return html`<div class="row row--wrap" style="margin-top:8px;gap:6px;align-items:center">
    <button class="btn btn--sm" data-invoice="${o.id}">${icon('receipt', 'i--sm')}${i && i.status === 'failed' ? 'Try the Xero invoice again' : 'Create Xero invoice'}</button>
    ${i && i.status === 'failed' ? html`<span class="small" style="color:var(--state-danger)">${i.error}</span>`
      : html`<span class="muted small">Makes the invoice in Xero and drafts an email with it attached for you to approve.</span>`}
  </div>`;
}

/** Wires the buttons from invoicePanel inside `box`; `redraw` re-renders after a change. */
export function wireInvoiceButtons(box, redraw) {
  box.querySelectorAll('[data-invoice]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    busy(b, () => serverApi('/api/xero/invoice', { method: 'POST', body: { orderId: `gid://shopify/Order/${numeric(b.dataset.invoice)}` } }))
      .then((r) => {
        if (r.skipped) { toast(`Not invoiced: ${r.skipped}`, 'err'); return; }
        (invoices ||= new Map()).set(numeric(b.dataset.invoice), r.invoice);
        toast(r.already ? `Already invoiced: ${r.invoice.invoiceNumber}`
          : r.adopted ? `${r.invoice.invoiceNumber} was already in Xero for this order, so it's linked`
          : r.emailError ? `${r.invoice.invoiceNumber} made in Xero. Couldn't draft the email: ${r.emailError}`
          : `${r.invoice.invoiceNumber} made in Xero. The email is in the Outbox.`, r.emailError ? 'err' : '');
        window.dispatchEvent(new Event('outbox-changed'));
        redraw();
      })
      .catch(() => { invoices = null; loadInvoices(redraw); });
  }));
  box.querySelectorAll('[data-invoice-email]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    busy(b, () => serverApi('/api/xero/invoice/email', { method: 'POST', body: { orderId: b.dataset.invoiceEmail } }))
      .then((r) => {
        const i = invoiceFor(b.dataset.invoiceEmail); if (i) i.outboxId = r.outboxId;
        toast('Invoice email drafted. It\'s in the Outbox.');
        window.dispatchEvent(new Event('outbox-changed'));
        redraw();
      }).catch(() => {});
  }));
}
