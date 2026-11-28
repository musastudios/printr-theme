/* Prefills the artwork mailto link from ?order=#1234 or the order field. */
class ArtworkDropoff extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('[data-ad-order]'); this.link = this.querySelector('[data-ad-mailto]');
    const params = new URLSearchParams(window.location.search); const q = params.get('order');
    if (q) this.input.value = q.replace(/[^\w#-]/g, '').slice(0, 20);
    this.input.addEventListener('input', () => this.render()); this.render();
  }
  render() {
    let o = this.input.value.trim(); if (o && !o.startsWith('#')) o = `#${o}`;
    const subject = `${this.dataset.subject} ${o}`.trim();
    const body = this.dataset.body.replace('{order}', o || '#');
    this.link.href = `mailto:${this.dataset.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
}
if (!customElements.get('artwork-dropoff')) customElements.define('artwork-dropoff', ArtworkDropoff);

/* Post-checkout upload: same <artwork-uploader> (preflight + terms gate runs first in capture phase),
 * then multipart POST to the configured endpoint; no endpoint or a failure falls back to mailto. */
document.querySelectorAll('[data-ad-upload]').forEach((form) => {
  const t = JSON.parse(form.querySelector('[data-ad-strings]').innerHTML);
  const msg = form.querySelector('[data-ad-msg]'); const order = form.querySelector('[data-ad-up-order]'); const email = form.querySelector('[data-ad-up-email]');
  const params = new URLSearchParams(window.location.search);
  if (params.get('order')) order.value = params.get('order').replace(/[^\w#-]/g, '').slice(0, 20);
  if (params.get('email') && !email.value) email.value = params.get('email').slice(0, 120);
  const say = (s) => { msg.textContent = s; msg.hidden = false; };
  const mailto = (o) => { window.location.href = `mailto:${form.dataset.email}?subject=${encodeURIComponent(`${t.subject} ${o}`.trim())}`; };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let o = order.value.trim(); if (o && !o.startsWith('#')) o = `#${o}`;
    if (!o || !email.checkValidity() || !email.value) { say(t.need_order); (o ? email : order).focus(); return; }
    const endpoint = form.dataset.endpoint;
    if (!endpoint) { say(t.fallback); mailto(o); return; }
    const btn = form.querySelector('[type="submit"]'); btn.setAttribute('aria-busy', 'true'); btn.disabled = true; say(t.sending);
    try {
      const fd = new FormData(form); fd.set('order', o); fd.set('shop', window.Shopify?.shop || '');
      const res = await fetch(endpoint, { method: 'POST', body: fd });
      if (!res.ok) throw new Error(String(res.status));
      say(t.sent.replace('{order}', o)); form.querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
    } catch (err) { console.warn('[artwork-dropoff]', err); say(t.failed); mailto(o); btn.disabled = false; }
    finally { btn.removeAttribute('aria-busy'); }
  });
});

/* Post-order upload to Cloudflare R2 (Theme settings → Artwork intake URL).
 * 1) Find the order: the signed link from the order confirmation (?order=1001&token=…) needs nothing typed;
 *    otherwise order number + order email. Turnstile on every lookup. 2) Add files, pick front/back, send.
 * Files land untouched under orders/<order #>/ and the team gets one email per submission. */
document.querySelectorAll('[data-ad-intake]').forEach(async (form) => {
  const { Intake } = await import(form.dataset.module);
  const dec = (s) => { const x = document.createElement('textarea'); x.innerHTML = s; return x.value; };
  const t = Object.fromEntries(Object.entries(JSON.parse(form.querySelector('[data-ad-t]').innerHTML)).map(([k, v]) => [k, dec(v)]));
  const $ = (s) => form.querySelector(s);
  const msg = $('[data-ad-msg]'); const params = new URLSearchParams(window.location.search);
  let token = params.get('token'); let key = params.get('key'); const qOrder = (params.get('order') || '').replace(/[^0-9]/g, '').slice(0, 10);
  const intake = new Intake(form.dataset.url, form.dataset.key, $('[data-ad-ts]'));
  const fmt = (s, v = {}) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (k in v ? v[k] : `{${k}}`));
  const say = (s, tone = '') => { msg.textContent = s; msg.dataset.tone = tone; msg.hidden = !s; };
  const mb = (n) => `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)} MB`;
  let order = null; const files = []; let busy = false;
  if ((token || key) && qOrder) { $('[data-ad-manual]').hidden = true; $('[data-ad-linked]').hidden = false; $('[data-ad-linked-order]').textContent = `#${qOrder}`; }
  else if (qOrder) $('[data-ad-in-order]').value = `#${qOrder}`;
  if (params.get('email') && !$('[data-ad-in-email]').value) $('[data-ad-in-email]').value = params.get('email').slice(0, 120);

  async function find() {
    const o = $('[data-ad-in-order]').value.replace(/[^0-9]/g, ''); const email = $('[data-ad-in-email]').value.trim();
    if (!((token || key) && qOrder) && (!o || !$('[data-ad-in-email]').checkValidity() || !email)) { say(t.need_order, 'error'); (o ? $('[data-ad-in-email]') : $('[data-ad-in-order]')).focus(); return; }
    const btn = $('[data-ad-find]'); btn.disabled = true; btn.setAttribute('aria-busy', 'true'); say(t.turnstile);
    try {
      await intake.ensureSession(token && qOrder ? { mode: 'order', token } : key && qOrder ? { mode: 'order', order: qOrder, key } : { mode: 'order', order: o, email });
      order = intake.last.order; showFiles();
    } catch (e) {
      intake.session = null;
      const linked = !!((token || key) && qOrder);
      say(linked ? t.bad_link : t.find_failed, 'error');
      if (linked) { token = null; key = null; $('[data-ad-manual]').hidden = false; $('[data-ad-linked]').hidden = true; $('[data-ad-in-order]').value = `#${qOrder}`; $('[data-ad-in-email]').focus(); }
    }
    finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  }
  function showFiles() {
    $('[data-ad-step="find"]').hidden = true; const step = $('[data-ad-step="files"]'); step.hidden = false;
    $('[data-ad-order-label]').textContent = `#${order.number}`; say('');
    const sel = $('[data-ad-item]'); sel.innerHTML = '';
    order.items.forEach((it, i) => { const op = document.createElement('option'); op.value = String(i); op.textContent = [it.title, it.variant].filter(Boolean).join(' · '); sel.append(op); });
    $('[data-ad-item-row]').hidden = order.items.length < 2;
    $('[data-ad-drop]').focus?.(); $('[data-ad-files]').focus();
  }
  const sideFor = () => (files.filter((f) => f.side === 'front').length ? (files.some((f) => f.side === 'back') ? 'file' : 'back') : 'front');
  function add(list) {
    [...list].forEach((file) => {
      const f = { file, side: sideFor(), state: 'waiting', p: 0, ctl: {} };
      if (file.size > 25 * 1048576) { f.state = 'error'; f.note = fmt(t.too_large, { max: 25 }); }
      files.push(f);
    });
    render();
  }
  function render() {
    const ul = $('[data-ad-list]'); ul.innerHTML = '';
    files.forEach((f, i) => {
      const li = document.createElement('li'); li.className = 'ad__file'; li.dataset.state = f.state;
      const id = `adside-${i}-${form.closest('[id]')?.id || ''}`;
      li.innerHTML = `<span class="ad__file-name"></span>
        <label class="visually-hidden" for="${id}">${t.side}</label>
        <select id="${id}" ${f.state !== 'waiting' ? 'disabled' : ''}><option value="front">${t.front}</option><option value="back">${t.back}</option><option value="file">${t.other}</option></select>
        <button type="button" class="link" ${busy ? 'disabled' : ''}>${t.remove}<span class="visually-hidden"> ${f.file.name.replace(/[<>&"]/g, '')}</span></button>
        <span class="ad__file-meta"></span><span class="ad__file-bar" aria-hidden="true"><i style="--p:${f.p}%"></i></span>`;
      li.querySelector('.ad__file-name').textContent = f.file.name;
      li.querySelector('.ad__file-meta').textContent = `${mb(f.file.size)} · ${f.note || (f.state === 'done' ? fmt(t.done, { ref: f.ref }) : f.state === 'sending' ? `${f.p}%` : t.waiting)}`;
      const s = li.querySelector('select'); s.value = f.side; s.addEventListener('change', () => { f.side = s.value; });
      li.querySelector('button').addEventListener('click', () => { if (f.state === 'sending') intake.abort(f.ctl); files.splice(i, 1); render(); });
      ul.append(li);
    });
  }
  async function send() {
    if (busy) return;
    const todo = files.filter((f) => f.state === 'waiting' || f.state === 'error' && !f.note);
    if (!files.some((f) => f.state !== 'error')) { say(t.need_files, 'error'); $('[data-ad-files]').focus(); return; }
    if (!$('[data-ad-terms]').checked) { say(t.need_terms, 'error'); $('[data-ad-terms]').focus(); return; }
    busy = true; render(); const btn = $('[data-ad-send]'); btn.disabled = true; btn.setAttribute('aria-busy', 'true'); say(t.sending);
    const it = order.items[parseInt($('[data-ad-item]').value, 10) || 0] || {};
    for (const f of todo) {
      f.state = 'sending'; f.ctl = { ready: Promise.resolve() }; render();
      try {
        const r = await intake.upload(f.file, { side: f.side, product: it.title || '', variant: it.variant || '' }, (p) => { f.p = p; const bar = $('[data-ad-list]').children[files.indexOf(f)]; if (bar) { bar.querySelector('i').style.setProperty('--p', `${p}%`); bar.querySelector('.ad__file-meta').textContent = `${mb(f.file.size)} · ${p}%`; } }, f.ctl);
        Object.assign(f, { state: 'done', id: r.id, ref: r.ref, p: 100 });
      } catch (e) { f.state = 'error'; f.note = e.fatal ? t.rejected : t.failed; }
      render();
    }
    const ids = files.filter((f) => f.state === 'done').map((f) => f.id);
    busy = false; btn.disabled = false; btn.removeAttribute('aria-busy'); render();
    if (!ids.length) { say(t.failed, 'error'); return; }
    try { await intake.post('/v1/order/submit', { session: intake.session, ids }); } catch (e) { say(t.failed, 'error'); return; }
    const failed = files.some((f) => f.state === 'error');
    say(fmt(t.sent, { order: `#${order.number}` }) + (failed ? ` ${t.some_failed}` : ''), 'ok');
    files.filter((f) => f.state === 'done').forEach((f) => { f.state = 'sent'; });
    for (let i = files.length - 1; i >= 0; i--) if (files[i].state === 'sent') files.splice(i, 1);
    render(); msg.focus?.();
  }
  const drop = $('[data-ad-drop]'); const input = $('[data-ad-files]');
  input.addEventListener('change', () => { add(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((e) => drop.addEventListener(e, () => drop.classList.remove('is-over')));
  drop.addEventListener('drop', (ev) => { ev.preventDefault(); add(ev.dataTransfer.files); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (order) send(); else find(); });
  if ((token || key) && qOrder) find(); // pre-linked: no typing, Turnstile runs and the order opens by itself
});
