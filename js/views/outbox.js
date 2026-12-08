// Outbox: every email waiting for you, plus what's been sent or failed.
// Nothing leaves trade@ until it's approved here (or, from phase 4, sent by
// the agent on a step you've switched to automatic). Approving sends it
// straight away, within the server's daily limits.
import { state, label } from '../store.js';
import { prospectState, loadProspects } from '../prospects.js';
import { html, raw, icon, ago, fmtDate, toast, openDrawer, busy, loadingBlock, showEmail, emailExcerpt } from '../ui.js';
import { serverApi, SERVER_FEATURES } from '../server.js';
import { richTextShell, mountRichText } from '../rich-text.js';
import { TRADE_SERVER } from '../env.js';

/** The email a draft answers: theirs open above the reply; our own earlier email (a follow-up) folded away. */
function replyingTo(item) {
  const m = item.replying_to;
  if (!m) return '';
  const theirs = m.direction === 'in';
  const text = emailExcerpt(m.text, 4000) || '(no text)';
  return html`<details class="reply-to ${theirs ? 'reply-to--in' : ''}" ${theirs ? html`open` : ''}>
    <summary class="small"><span class="strong">${theirs ? `Their email${m.from ? ` from ${m.from}` : ''}` : 'Following up our earlier email'}</span>
      <span class="muted"> · ${m.subject || '(no subject)'} · ${m.sentAt ? html`<span title="${fmtDate(m.sentAt)}">${ago(m.sentAt)}</span>` : ''}</span></summary>
    <div class="reply-to__body small">${text}</div>
  </details>
  ${theirs ? html`<p class="eyebrow" style="margin:12px 0 6px">Our reply</p>` : ''}`;
}

const ui = { tab: 'pending_approval', items: null, status: null, loading: false, error: '', unmatched: [] };
const TABS = [
  ['pending_approval', 'Waiting for you'],
  ['approved,scheduled', 'Queued'],
  ['sent', 'Sent'],
  ['failed', 'Failed'],
  ['rejected', 'Rejected'],
];

export const outboxCount = () => (ui.status ? ui.status.pending : 0);

// Always show a fresh list: when you open the Outbox, and when drafts are
// made anywhere else (a customer page, the pipeline, the agent).
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/outbox')) ui.items = null; });
window.addEventListener('outbox-changed', () => { ui.items = null; });

/** Called from the menu so the Outbox count stays current. */
export async function refreshOutboxStatus() {
  if (!SERVER_FEATURES) return null;
  try { ui.status = await serverApi('/api/mail/status'); } catch (err) { /* menu badge is best-effort */ }
  return ui.status;
}

async function load(el) {
  ui.loading = true; ui.error = '';
  try {
    const [list, status, un] = await Promise.all([serverApi(`/api/outbox?status=${encodeURIComponent(ui.tab)}`), serverApi('/api/mail/status'), serverApi('/api/mail/unmatched').catch(() => ({ items: [] }))]);
    ui.items = list.items; ui.status = status; ui.unmatched = un.items || [];
  } catch (err) { ui.error = err.message; }
  ui.loading = false;
  if (location.hash.startsWith('#/outbox')) render(el);
}

const customerLink = (item) => {
  const n = String(item.customer_id || '').split('/').pop();
  return n && state.byNumericId.get(n) ? html`<a href="#/customers/${n}">${item.customer_name}</a>` : html`${item.customer_name || item.to_address}`;
};

export function render(el) {
  if (!SERVER_FEATURES) {
    el.innerHTML = String(html`<div class="page"><div class="page-head"><div><p class="eyebrow">Email</p><h1 class="h1">Outbox</h1></div></div>
      <section class="card empty">${icon('inbox')}<strong class="strong">The outbox lives at trade.tapedup.co.uk</strong><span>Sending email needs the trade server, so approvals happen there.</span>
      <a class="btn btn--sm" href="${TRADE_SERVER}/#/outbox" target="_blank" rel="noopener">${icon('external-link', 'i--sm')}Open the outbox</a></section></div>`);
    return;
  }
  if (!ui.items && !ui.loading && !ui.error) { load(el); }
  const s = ui.status;
  el.innerHTML = String(html`
    <div class="page">
      <div class="page-head">
        <div><p class="eyebrow">Email</p><h1 class="h1">Outbox</h1>
          ${s ? html`<p class="muted" style="margin:4px 0 0">${s.enabled ? html`Sending from <strong>${s.mailbox}</strong> · today ${s.sentToday.total}/${s.caps.totalPerDay} emails, ${s.sentToday.new}/${s.caps.newPerDay} new conversations` : 'Email is switched off on the server'}</p>` : ''}</div>
        <div class="page-head__actions">${s && s.enabled ? html`<button class="btn btn--outline" data-recheck title="Read the last 30 days of the inbox again and pick up any email that was missed">${icon('inbox')}Recheck inbox</button>` : ''}<button class="btn btn--outline" data-refresh>${icon('refresh-cw')}Refresh</button></div>
      </div>
      ${s && !s.enabled ? html`<div class="notice notice--warn">${icon('circle-alert')}<div><strong>Email is off.</strong> Drafts can be made and approved, but nothing sends until the trade@ mailbox is set up on the server (MS_MAILBOX and GRAPH_CLIENT_STATE in Coolify).</div></div>` : ''}
      ${s && s.enabled && !s.listening ? html`<div class="notice notice--warn">${icon('circle-alert')}<div>Not listening for replies yet. The server sets this up within a few minutes of starting; if it stays, check the Entra app has Mail.ReadWrite.</div></div>` : ''}
      ${ui.unmatched.length ? html`<section class="card">
        <div class="card__head"><div><h2 class="h2">Emails we couldn't match (${ui.unmatched.length})</h2>
          <p class="muted small" style="margin:4px 0 0">From an address we don't know, in a new conversation. Say who they're from and they're handled like any reply: the agent reads them, and that address is remembered for next time.</p></div>
          <button class="btn btn--outline btn--sm" data-rematch>${icon('refresh-cw', 'i--sm')}Check again</button></div>
        <div class="list">${ui.unmatched.map((u) => html`<div class="list__item" style="align-items:flex-start">
          <span class="list__main"><span class="strong">${u.subject || '(no subject)'}</span>
            <span class="small muted">${u.from} · ${ago(u.at)}</span>
            <span class="small">${u.preview}</span></span>
          <span class="row" style="gap:6px;flex:none"><button class="btn btn--sm" data-assign="${u.threadId}">Assign to…</button>
            <button class="btn btn--ghost btn--sm" data-dismiss="${u.threadId}" title="Not from a dealer: hide it">Not a dealer</button></span>
        </div>`)}</div>
      </section>` : ''}
      <div class="seg" role="group" aria-label="Show">${TABS.map(([key, name]) => html`<button type="button" data-tab="${key}" aria-pressed="${ui.tab === key ? 'true' : 'false'}">${name}${key === 'pending_approval' && s && s.pending ? ` (${s.pending})` : key === 'failed' && s && s.failed ? ` (${s.failed})` : ''}</button>`)}</div>
      ${ui.error ? html`<div class="notice notice--err">${icon('circle-alert')}<div>${ui.error}</div></div>`
        : !ui.items ? loadingBlock('Loading the outbox…')
        : !ui.items.length ? html`<section class="card empty">${icon('inbox')}<strong class="strong">${ui.tab === 'pending_approval' ? 'Nothing waiting for you' : 'Nothing here'}</strong><span>${ui.tab === 'pending_approval' ? 'Draft an email from a customer\'s page and it lands here for approval.' : ''}</span></section>`
        : html`<div class="stack">${ui.items.map((item) => html`
          <section class="card">
            <div class="card__head" style="align-items:flex-start">
              <div style="min-width:0">
                <div class="strong">${item.subject}</div>
                <div class="small muted">To ${customerLink(item)} &lt;${item.to_address}&gt; · ${item.is_reply ? 'reply in thread' : 'new email'}${item.first_touch ? ' · new conversation' : ''} · ${item.template_key === 'agent-reply' ? 'written by the agent' : item.template_key || 'custom'}</div>
                <div class="small muted">${item.status === 'sent' ? `Sent ${ago(item.sent_at)}` : `Drafted ${ago(item.created_at)} by ${item.created_by === 'agent' ? 'the agent' : item.created_by}`}${item.approved_by ? ` · approved by ${item.approved_by}` : ''}</div>
              </div>
              ${['pending_approval', 'approved', 'scheduled', 'failed'].includes(item.status) ? html`<div class="row row--wrap" style="gap:6px;justify-content:flex-end">
                ${item.status === 'pending_approval' ? html`<button class="btn btn--sm" data-approve="${item.id}">${icon('send', 'i--sm')}Approve and send</button>` : ''}
                ${item.template_key === 'agent-reply' ? html`<button class="btn btn--outline btn--sm" data-retry="${item.id}" title="The agent writes this reply again, using the knowledge base as it is now">${icon('rotate-ccw', 'i--sm')}Try again</button>` : ''}
                ${item.status !== 'failed' ? html`<button class="btn btn--outline btn--sm" data-editd="${item.id}">${icon('pencil', 'i--sm')}Edit</button>` : ''}
                <button class="btn btn--ghost btn--sm" data-reject="${item.id}">Reject</button></div>`
                : item.status === 'rejected' && item.template_key === 'agent-reply' ? html`<button class="btn btn--outline btn--sm" data-retry="${item.id}">${icon('rotate-ccw', 'i--sm')}Try again</button>` : ''}
            </div>
            ${item.agent_note ? html`<div class="notice notice--info" style="margin-bottom:12px">${icon('sparkles')}<div>${item.agent_note}</div></div>` : ''}
            ${item.error ? html`<div class="notice ${item.status === 'failed' ? 'notice--err' : 'notice--info'}" style="margin-bottom:12px">${icon('circle-alert')}<div>${item.error}</div></div>` : ''}
            ${replyingTo(item)}
            ${Array.isArray(item.attachments) && item.attachments.length ? html`<div class="row row--wrap" style="gap:6px;align-items:center;margin-bottom:10px">
              <span class="small muted">${icon('paperclip', 'i--sm')}Attached:</span>
              ${item.attachments.map((a, n) => html`<a class="btn btn--outline btn--sm" href="/api/outbox/${item.id}/attachments/${n}" target="_blank" rel="noopener" title="Opens the file exactly as it will be attached">${icon('file-text', 'i--sm')}${a.name || 'attachment'}</a>`)}
            </div>` : ''}
            <iframe class="email-frame" sandbox="" title="Email to ${item.customer_name || item.to_address}" data-frame="${item.id}"></iframe>
          </section>`)}</div>`}
    </div>`);

  // srcdoc set after render so the email HTML is never parsed as part of this page.
  (ui.items || []).forEach((item) => showEmail(el.querySelector(`[data-frame="${item.id}"]`), item.body_html));

  el.querySelector('[data-refresh]').addEventListener('click', () => { ui.items = null; render(el); });
  const rc = el.querySelector('[data-recheck]');
  if (rc) rc.addEventListener('click', () => busy(rc, () => serverApi('/api/mail/recheck-inbox', { method: 'POST', body: { days: 30 } }))
    .then((r) => {
      const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
      const undone = (r.optOutsUndone || []).length;
      const drafting = (r.unanswered || []).length;
      const parts = [
        r.missing ? `${n(r.missing, 'missed email', 'missed emails')} picked up` : '',
        undone ? `${n(undone, 'wrong opt-out', 'wrong opt-outs')} undone (${r.optOutsUndone.map((x) => x.from).join(', ')})` : '',
        drafting ? `the agent is drafting ${n(drafting, 'reply', 'replies')} to unread emails` : '',
      ].filter(Boolean);
      toast(parts.length ? `${parts.join('; ')}. Drafts land here within a couple of minutes.`
        : `All ${r.checked} emails from the last ${r.days} days are picked up, and every unread one has a reply or a draft`);
      // The server handles them in the background; look again once it's had time.
      if (parts.length) setTimeout(() => { ui.items = null; if (location.hash.startsWith('#/outbox')) render(el); window.dispatchEvent(new Event('outbox-changed')); }, 90_000);
    }).catch(() => {}));
  const rm = el.querySelector('[data-rematch]');
  if (rm) rm.addEventListener('click', () => busy(rm, () => serverApi('/api/mail/rematch', { method: 'POST', body: {} }))
    .then((r) => { const n = r.items.filter((x) => x.matched).length; toast(n ? `Matched ${n} email${n === 1 ? '' : 's'}` : 'Still no match: assign them by hand'); ui.items = null; render(el); window.dispatchEvent(new Event('outbox-changed')); }).catch(() => {}));
  el.querySelectorAll('[data-dismiss]').forEach((b) => b.addEventListener('click', () => busy(b, () => serverApi(`/api/mail/unmatched/${b.dataset.dismiss}/dismiss`, { method: 'POST', body: {} }))
    .then(() => { ui.unmatched = ui.unmatched.filter((u) => String(u.threadId) !== b.dataset.dismiss); render(el); }).catch(() => {})));
  el.querySelectorAll('[data-assign]').forEach((b) => b.addEventListener('click', () => openAssign(el, ui.unmatched.find((u) => String(u.threadId) === b.dataset.assign))));
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { ui.tab = b.dataset.tab; ui.items = null; render(el); }));
  el.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => busy(b, () => serverApi(`/api/outbox/${b.dataset.approve}/approve`, { method: 'POST', body: {} }))
    .then((r) => {
      const res = r.result || {};
      toast(res.sent ? 'Sent' : res.waiting ? `Approved: ${res.waiting}` : res.failed ? `Couldn't send: ${res.failed}` : 'Approved', res.failed ? 'err' : '');
      ui.items = null; render(el);
      window.dispatchEvent(new Event('outbox-changed'));
    }).catch(() => {})));
  el.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', () => busy(b, () => serverApi(`/api/outbox/${b.dataset.reject}/reject`, { method: 'POST', body: {} }))
    .then(() => { toast('Rejected'); ui.items = null; render(el); window.dispatchEvent(new Event('outbox-changed')); }).catch(() => {})));
  el.querySelectorAll('[data-retry]').forEach((b) => b.addEventListener('click', () => openRetry(el, ui.items.find((i) => String(i.id) === b.dataset.retry))));
  el.querySelectorAll('[data-editd]').forEach((b) => b.addEventListener('click', () => openEdit(el, ui.items.find((i) => String(i.id) === b.dataset.editd))));
}

/** The agent writes the reply again from the same email: after a knowledge base fix, or with a note on what to change. */
function openRetry(el, item) {
  openDrawer({
    title: 'Try again', eyebrow: `Reply to ${item.customer_name || item.to_address}`,
    body: html`<div class="form">
      <p class="muted small" style="margin:0">The agent reads their email again and rewrites the reply, using the knowledge base as it is now. It picks up anything it missed (like an address), but never does anything twice: no second sample order or starter offer. The new draft replaces this one and waits here for approval.</p>
      <label class="field"><span>Anything it should do differently? (optional)</span><textarea class="textarea" data-note rows="4" placeholder="e.g. Shorter, and mention the free display stand"></textarea>
        <span class="muted small">Leave it blank if you've just fixed the knowledge base.</span></label>
      ${/Sample NOT sent/.test(item.agent_note || '') ? html`<div class="notice notice--warn">${icon('package')}<div>
        <strong>The sample wasn't sent:</strong> ${(String(item.agent_note).match(/Sample NOT sent: ([^·]+)/) || [])[1] || ''}
        <label class="check" style="margin-top:8px"><input type="checkbox" data-approve ${/over the £/.test(item.agent_note) ? raw('checked') : ''}><span>Send the sample anyway (I'm approving it${/over the £/.test(item.agent_note) ? ' over the monthly cap' : ''})</span></label>
        <span class="small muted">Without this, the new reply can't say a sample is on its way.</span></div></div>` : ''}
    </div>`,
    foot: html`<button class="btn btn--ghost" data-close>Cancel</button><button class="btn" data-go>${icon('sparkles', 'i--sm')}Write it again</button>`,
    onMount: (d) => {
      d.$('[data-note]').focus();
      d.$('[data-go]').addEventListener('click', (e) => {
        e.currentTarget.textContent = 'Writing…';
        busy(e.currentTarget, () => serverApi('/api/agent/redraft', { method: 'POST', body: { outboxId: item.id, note: d.$('[data-note]').value.trim(), approveSample: !!(d.$('[data-approve]') && d.$('[data-approve]').checked) } }))
          .then(() => { toast('New draft ready'); d.close(); ui.tab = 'pending_approval'; ui.items = null; render(el); window.dispatchEvent(new Event('outbox-changed')); })
          .catch(() => { const b = d.$('[data-go]'); if (b) b.innerHTML = String(html`${icon('sparkles', 'i--sm')}Write it again`); });
      });
    },
  });
}

/** Pick the customer or prospect an unmatched email is from. */
async function openAssign(el, u) {
  if (!prospectState.loaded) await loadProspects().catch(() => {});
  const domain = (u.from.split('@')[1] || '').split('.')[0];
  const pool = [
    ...[...state.customers.values()].map((c) => ({ ref: { customerId: c.id }, name: label(c), sub: [c.email, c.city].filter(Boolean).join(' · '), kind: 'Customer' })),
    ...prospectState.items.filter((p) => !p.customer_id).map((p) => ({ ref: { prospectId: p.id }, name: p.company, sub: [p.email, p.city].filter(Boolean).join(' · '), kind: 'Prospect' })),
  ];
  openDrawer({
    eyebrow: u.from, title: 'Who is this from?', wide: true,
    body: html`<div class="form">
      <div class="notice notice--info">${icon('mail')}<div><strong>${u.subject || '(no subject)'}</strong><br><span class="small">${u.preview}</span></div></div>
      <input class="input" type="search" data-q placeholder="Search customers and prospects" value="${/^(gmail|hotmail|outlook|yahoo|icloud|live|btinternet)$/.test(domain) ? '' : domain}">
      <div class="list" data-results></div>
    </div>`,
    foot: html`<button class="btn btn--ghost" data-close>Cancel</button>`,
    onMount(d) {
      const q = d.$('[data-q]');
      const draw = () => {
        const term = q.value.trim().toLowerCase();
        const hits = pool.filter((x) => !term || [x.name, x.sub].some((v) => String(v).toLowerCase().includes(term))).slice(0, 30);
        d.$('[data-results]').innerHTML = String(hits.length ? html`${hits.map((x, i) => html`<div class="list__item">
          <span class="list__main"><span class="strong">${x.name}</span><span class="small muted">${x.kind}${x.sub ? ` · ${x.sub}` : ''}</span></span>
          <button class="btn btn--sm" data-pick="${i}">This one</button></div>`)}` : html`<p class="muted small" style="margin:8px 0">No customers or prospects match.</p>`);
        d.$$('[data-pick]').forEach((b) => b.addEventListener('click', () => busy(b, () => serverApi(`/api/mail/unmatched/${u.threadId}/assign`, { method: 'POST', body: hits[Number(b.dataset.pick)].ref }))
          .then(() => { toast(`Matched to ${hits[Number(b.dataset.pick)].name}. The agent will read it now.`); d.close(); ui.items = null; render(el); window.dispatchEvent(new Event('outbox-changed')); }).catch(() => {})));
      };
      q.addEventListener('input', draw);
      draw();
      q.focus();
    },
  });
}

function openEdit(el, item) {
  openDrawer({
    title: 'Edit email', eyebrow: `To ${item.customer_name || item.to_address}`, wide: true,
    body: html`<div class="form">
      <label class="field"><span>Subject</span><input class="input" data-subject value="${item.subject}"></label>
      <div class="field"><span>Email</span>${richTextShell({ label: 'Email', rows: 14 })}<textarea data-body hidden>${item.body_text}</textarea></div>
      <p class="muted small" style="margin:0">Fields in {curly brackets} are filled in again when you save. The signature and "reply STOP" line are added for you. Saving puts it back in the queue for approval.</p></div>`,
    foot: html`<button class="btn" data-save>${icon('check', 'i--sm')}Save changes</button>`,
    onMount: (d) => {
      mountRichText(d.$('.rte-wrap'), d.$('[data-body]').value, { onChange: (text) => { d.$('[data-body]').value = text; } });
      d.$('[data-save]').addEventListener('click', (e) => busy(e.currentTarget, () => serverApi(`/api/outbox/${item.id}`, { method: 'PATCH', body: { subject: d.$('[data-subject]').value, bodyText: d.$('[data-body]').value } }))
      .then(() => { toast('Saved'); d.close(); ui.tab = 'pending_approval'; ui.items = null; render(el); }).catch(() => {}));
    },
  });
}

