// PRINTR theme — vanilla web components (original code)
const fetchSections = async (url, opts = {}) => {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(res.statusText);
  return res;
};
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');

/* Reveal on scroll */
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); } });
}, { rootMargin: '0px 0px -10% 0px' }) : null;
const observeReveal = (root = document) => root.querySelectorAll('[data-reveal]:not(.is-visible)').forEach((el) => io ? io.observe(el) : el.classList.add('is-visible'));
observeReveal();
document.addEventListener('shopify:section:load', (e) => observeReveal(e.target));
document.addEventListener('reveal:scan', () => observeReveal());

/* Drawer: <drawer-panel id> + [aria-controls] toggles */
class DrawerPanel extends HTMLElement {
  connectedCallback() {
    this.addEventListener('click', (e) => { if (e.target.closest('[data-drawer-close]')) this.close(); });
    this.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
  }
  open(trigger) {
    this.trigger = trigger || document.activeElement;
    this.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
    this.trigger?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => this.querySelector('[data-autofocus], button, a, input')?.focus());
  }
  close() {
    this.removeAttribute('open');
    document.body.style.overflow = '';
    this.trigger?.setAttribute('aria-expanded', 'false');
    this.trigger?.focus();
  }
}
customElements.define('drawer-panel', DrawerPanel);
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-drawer-open]');
  if (!t) return;
  const d = document.getElementById(t.dataset.drawerOpen);
  if (d) { e.preventDefault(); d.open(t); }
});

/* Quantity input */
class QuantityInput extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input');
    this.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const step = Number(this.input.step) || 1;
      const min = Number(this.input.min) || 0;
      const v = Number(this.input.value) + (b.name === 'plus' ? step : -step);
      this.input.value = Math.max(min, v);
      this.input.dispatchEvent(new Event('change', { bubbles: true }));
    }));
  }
}
customElements.define('quantity-input', QuantityInput);

/* Cart: drawer + page share <cart-items> */
const CART_SECTIONS = ['cart-drawer'];
/** Where focus was, as a selector that still matches after a re-render (line keys and data-focus-id are stable). */
const focusKeyOf = (el) => {
  if (!el || el === document.body) return null;
  if (el.dataset && el.dataset.focusId) return { attr: 'focusId', value: el.dataset.focusId };
  if (el.id) return { attr: 'id', value: el.id };
  return null;
};
const findFocusTarget = (scope, key) => {
  if (!key) return null;
  if (key.attr === 'id') return scope.querySelector(`#${CSS.escape(key.value)}`);
  return [...scope.querySelectorAll('[data-focus-id]')].find((el) => el.dataset.focusId === key.value) || null;
};
/* Re-render cart sections in place. An open drawer keeps its <drawer-panel> element (open state, trigger, live region):
   only the panel contents are swapped, then scroll and focus are put back, so the drawer never closes on a cart update. */
const renderCartSections = (sections) => {
  if (!sections) return;
  const active = document.activeElement;
  const focusKey = focusKeyOf(active);
  const scope = active && active.closest ? active.closest('[id^="shopify-section-"]') : null;
  Object.entries(sections).forEach(([id, html]) => {
    if (!html) return;
    const doc = parse(html);
    const fresh = doc.querySelector(`#shopify-section-${id}`) || doc.body.firstElementChild;
    const current = document.getElementById(`shopify-section-${id}`);
    if (!fresh || !current) return;
    const curPanel = current.querySelector('drawer-panel > .drawer__panel');
    const newPanel = fresh.querySelector('drawer-panel > .drawer__panel');
    if (curPanel && newPanel) {
      const scrolls = [[curPanel, null, curPanel.scrollTop], ...[...curPanel.querySelectorAll('[data-keep-scroll]')].map((el) => [null, el.dataset.keepScroll, el.scrollTop])];
      curPanel.innerHTML = newPanel.innerHTML;
      scrolls.forEach(([el, key, top]) => { const t = el || curPanel.querySelector(`[data-keep-scroll="${key}"]`); if (t) t.scrollTop = top; });
    } else {
      current.innerHTML = fresh.innerHTML;
    }
  });
  if (active && !document.contains(active) && scope && document.contains(scope)) {
    const next = findFocusTarget(scope, focusKey) || scope.querySelector('[data-focus-fallback]');
    next?.focus({ preventScroll: true });
  }
};
/** Announce a cart message to screen readers (drawer live region, else a shared page one). */
const announceCart = (msg) => {
  if (!msg) return;
  let live = document.querySelector('drawer-panel[open] [data-cart-live]') || document.getElementById('CartLive');
  if (!live) { live = document.createElement('div'); live.id = 'CartLive'; live.className = 'visually-hidden'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true'); document.body.append(live); }
  live.textContent = '';
  setTimeout(() => { live.textContent = msg; }, 60);
};
const refreshCount = async () => {
  try {
    const cart = await (await fetch(`${window.routes.cart_url}.js`)).json();
    const n = visibleItemCount(cart);
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
  } catch (e) { /* noop */ }
};
const sectionIdsOnPage = () => {
  const ids = [...CART_SECTIONS];
  document.querySelectorAll('cart-items[data-section]').forEach((c) => ids.push(c.dataset.section));
  return [...new Set(ids)].filter((id) => document.getElementById(`shopify-section-${id}`));
};
class CartItems extends HTMLElement {
  connectedCallback() {
    this.sectionId = this.closest('[id^="shopify-section-"]')?.id || '';
    this.addEventListener('change', (e) => {
      if (e.target.matches('[data-line-qty]')) this.update(e.target.dataset.line, e.target.value);
      if (e.target.matches('[name="note"]')) fetch(`${window.routes.cart_url}/update.js`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: e.target.value }) });
    });
    this.addEventListener('click', (e) => {
      const r = e.target.closest('[data-line-remove]');
      if (r) { e.preventDefault(); this.update(r.dataset.lineRemove, 0); }
      const d = e.target.closest('[data-discount-remove]');
      if (d) { e.preventDefault(); this.removeDiscount(d.dataset.discountRemove); }
    });
    this.addEventListener('submit', (e) => {
      if (!e.target.matches('[data-discount-form]')) return;
      e.preventDefault(); this.applyDiscount(e.target);
    });
    this.addEventListener('input', (e) => {
      if (e.target.matches('[data-discount-input]')) this.discountError(null);
    });
  }
  async update(line, quantity) {
    this.setAttribute('aria-busy', 'true');
    try {
      const res = await fetchSections(`${window.routes.cart_change_url}.js`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ line: Number(line), quantity: Number(quantity), sections: sectionIdsOnPage() })
      });
      const data = await res.json();
      renderCartSections(data.sections); refreshCount();
      await removeOrphanFees(data);
    } catch (err) { console.error(err); } finally { this.removeAttribute('aria-busy'); }
  }
  /* Discount codes: Ajax Cart API, POST /cart/update.js { discount: 'CODE1,CODE2' } ('' removes all).
     https://shopify.dev/docs/api/ajax/reference/cart#update-discounts-in-the-cart */
  msg(name, code) {
    const box = this.live().querySelector('[data-cart-discount]') || document.querySelector('[data-cart-discount]');
    return ((box && box.dataset[name]) || '').replace('__CODE__', code || '');
  }
  async appliedCodes() {
    const cart = await (await fetchSections(`${window.routes.cart_url}.js`, { headers: { Accept: 'application/json' } })).json();
    return (cart.discount_codes || []).filter((d) => d.applicable).map((d) => d.code);
  }
  async setCodes(codes) {
    const res = await fetchSections(`${window.routes.cart_url}/update.js`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ discount: codes.join(','), sections: sectionIdsOnPage() })
    });
    return res.json();
  }
  discountError(text) {
    this.querySelectorAll('[data-discount-error]').forEach((el) => { el.textContent = text || ''; el.hidden = !text; });
    this.querySelectorAll('[data-discount-input]').forEach((el) => { if (text) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); });
  }
  /** After a re-render this element is replaced: run follow-ups on the live one. */
  live() { return (this.isConnected ? this : this.sectionId && document.querySelector(`#${CSS.escape(this.sectionId)} cart-items`)) || this; }
  async applyDiscount(form) {
    const input = form.querySelector('[data-discount-input]');
    const btn = form.querySelector('[data-discount-apply]');
    const code = (input.value || '').trim();
    if (!code) { this.discountError(this.msg('msgEmpty')); input.focus(); announceCart(this.msg('msgEmpty')); return; }
    if (btn.getAttribute('aria-busy') === 'true') return;
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true; input.setAttribute('aria-busy', 'true');
    let error = null; let ok = false;
    try {
      const current = await this.appliedCodes();
      if (current.some((c) => c.toLowerCase() === code.toLowerCase())) {
        error = this.msg('msgDuplicate', code.toUpperCase());
      } else {
        let data = await this.setCodes([...current, code]);
        const hit = (data.discount_codes || []).find((d) => d.code.toLowerCase() === code.toLowerCase());
        if (!hit || !hit.applicable) {
          error = this.msg('msgInvalid', code.toUpperCase());
          data = await this.setCodes(current); // drop the code that did not apply, keep the others
        } else ok = true;
        renderCartSections(data.sections); refreshCount();
      }
    } catch (err) { console.error(err); error = this.msg('msgError'); }
    const el = this.live();
    const liveInput = el.querySelector('[data-discount-input]');
    const liveBtn = el.querySelector('[data-discount-apply]');
    if (liveBtn) { liveBtn.removeAttribute('aria-busy'); liveBtn.disabled = false; }
    liveInput?.removeAttribute('aria-busy');
    if (error) {
      el.discountError?.(error);
      if (liveInput) { liveInput.value = code; liveInput.focus(); liveInput.select(); }
      announceCart(error);
    } else if (ok) {
      el.discountError?.(null);
      if (liveInput) { liveInput.value = ''; liveInput.focus({ preventScroll: true }); }
      announceCart(this.msg('msgApplied', code.toUpperCase()));
    }
  }
  async removeDiscount(code) {
    this.setAttribute('aria-busy', 'true');
    try {
      const current = await this.appliedCodes();
      const data = await this.setCodes(current.filter((c) => c.toLowerCase() !== String(code).toLowerCase()));
      renderCartSections(data.sections); refreshCount();
      const el = this.live();
      (el.querySelector('[data-discount-input]') || el.closest('drawer-panel')?.querySelector('[data-focus-fallback]'))?.focus({ preventScroll: true });
      announceCart(this.msg('msgRemoved', code));
    } catch (err) { console.error(err); announceCart(this.msg('msgError')); } finally { this.removeAttribute('aria-busy'); }
  }
}
customElements.define('cart-items', CartItems);

/* Linked add-on lines follow their parent; orphans are removed.
 * - Artwork QA fee: child has _artwork_fee, linked by _artwork_link.
 * - Design Service: child has "Design tier", linked by _parent_key.
 * - Rush production fee: child has _rush_fee, linked by _rush_link (also a Shopify nested line under the print item).
 *   Its quantity must equal the print line's _rush_cents x the print line's quantity ($0.01 per unit),
 *   or, for a flat fee (_rush_flat), the fixed _rush_units (cart line fee, independent of the print quantity). */
const isDesignChild = (i) => i.properties && i.properties._parent_key && i.properties['Design tier'];
const isFeeChild = (i) => i.properties && i.properties._artwork_fee;
// RUSH-PLAN-START (pure; mirrored in tests)
const isRushChild = (i) => !!(i && i.properties && i.properties._rush_fee);
const isRushParent = (i) => !!(i && i.properties && i.properties._rush_link && !isRushChild(i));
/** Per-unit surcharges (variant mode) scale with the print quantity; flat fees (product turnaround, e.g. Next Day +$5) are fixed units per line. */
const rushWant = (p) => (p.properties._rush_flat ? Math.max(0, parseInt(p.properties._rush_units, 10) || 0) : Math.max(0, parseInt(p.properties._rush_cents, 10) || 0) * p.quantity);
/** Fee lines are money, not units: leave them out of the cart count. */
const visibleItemCount = (cart) => (cart && cart.items ? cart.items.reduce((n, i) => n + (isRushChild(i) ? 0 : i.quantity), 0) : 0);
/** What to change so every rush parent has exactly one fee line of the right quantity. Returns { updates, adds }. */
function rushPlan(cart) {
  const updates = {}; const adds = [];
  const parents = new Map(); cart.items.filter(isRushParent).forEach((p) => { if (!parents.has(p.properties._rush_link)) parents.set(p.properties._rush_link, p); });
  const seen = new Set();
  cart.items.forEach((i) => {
    if (!isRushChild(i)) return;
    const link = i.properties._rush_link; const p = parents.get(link);
    if (!p || seen.has(link)) { updates[i.key] = 0; return; } // orphan or duplicate fee line
    seen.add(link);
    const want = rushWant(p);
    if (i.quantity !== want) updates[i.key] = want;
  });
  parents.forEach((p, link) => {
    const want = rushWant(p); const fee = parseInt(p.properties._rush_fee_variant, 10);
    if (!seen.has(link) && want > 0 && fee) adds.push({ id: fee, quantity: want, parent_line_key: p.key, properties: { _rush_link: link, _rush_fee: p.properties._rush_tier || 'rush', _for: p.product_title + (p.variant_title ? ` – ${p.variant_title}` : '') } });
  });
  return { updates, adds };
}
// RUSH-PLAN-END
const rushReadded = new Set();
let feeCheck = null;
async function removeOrphanFees(cart) {
  if (feeCheck) return feeCheck;
  feeCheck = (async () => {
    try {
      const c = cart && cart.items ? cart : await (await fetch(`${window.routes.cart_url}.js`)).json();
      const parents = new Set(c.items.filter((i) => i.properties && i.properties._artwork_link && !isFeeChild(i)).map((i) => i.properties._artwork_link));
      const dsParents = new Set(c.items.filter((i) => i.properties && i.properties._parent_key && !isDesignChild(i)).map((i) => i.properties._parent_key));
      const rush = rushPlan(c);
      const updates = { ...rush.updates };
      c.items.forEach((i) => {
        if (isFeeChild(i) && !parents.has(i.properties._artwork_link)) updates[i.key] = 0;
        else if (isDesignChild(i) && !dsParents.has(i.properties._parent_key)) updates[i.key] = 0;
        else if (isDesignChild(i) && i.quantity !== 1) updates[i.key] = 1; // design line is always qty 1
      });
      let sections = null;
      if (Object.keys(updates).length) {
        const res = await fetch(`${window.routes.cart_url}/update.js`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ updates, sections: sectionIdsOnPage() }) });
        sections = (await res.json()).sections;
      }
      // A rush print line lost its fee line (e.g. removed by hand): put it back once per page view, nested under the print line.
      const adds = rush.adds.filter((a) => !rushReadded.has(a.properties._rush_link));
      if (adds.length) {
        adds.forEach((a) => rushReadded.add(a.properties._rush_link));
        const res = await fetch(`${window.routes.cart_add_url}.js`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ items: adds, sections: sectionIdsOnPage() }) });
        const data = await res.json();
        if (!data.status) sections = data.sections || sections;
      }
      if (sections) { renderCartSections(sections); refreshCount(); }
    } catch (err) { console.error(err); } finally { feeCheck = null; }
  })();
  return feeCheck;
}
if (document.querySelector('cart-items') || document.getElementById('CartDrawer')) removeOrphanFees();
/* Other scripts can refresh the cart UI in place after their own /cart/*.js calls:
   document.dispatchEvent(new CustomEvent('cart:refresh', { detail: { open: true } })) */
document.addEventListener('cart:refresh', async (e) => {
  try {
    const ids = sectionIdsOnPage();
    const res = await fetchSections(`${window.routes.root.replace(/\/$/, '')}/?sections=${ids.join(',')}`, { headers: { Accept: 'application/json' } });
    renderCartSections(await res.json()); refreshCount();
    if (e.detail && e.detail.open) document.getElementById('CartDrawer')?.open?.();
  } catch (err) { console.error(err); }
});

/* Product form: AJAX add to cart, opens drawer */
class ProductForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.form?.addEventListener('submit', (e) => this.submit(e));
  }
  async submit(e) {
    if (document.body.dataset.cartType === 'page') return;
    e.preventDefault();
    const btn = this.form.querySelector('[type="submit"]');
    const err = this.querySelector('[data-form-error]');
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
    let fd = new FormData(this.form);
    fd.append('sections', sectionIdsOnPage().join(','));
    fd.append('sections_url', window.location.pathname);
    const post = (body) => fetch(`${window.routes.cart_add_url}.js`, { method: 'POST', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body });
    try {
      let res = await post(fd);
      let data = await res.json();
      // Nested-line parent link refused: add the same lines without parent_id (the rush fee stays linked by _rush_link).
      if (data.status && [...fd.keys()].some((k) => /\]\[parent_id\]$/.test(k))) {
        const flat = new FormData(); for (const [k, v] of fd.entries()) if (!/\]\[parent_id\]$/.test(k)) flat.append(k, v);
        fd = flat; res = await post(fd); data = await res.json();
      }
      // Design Service add failed: keep the print item, drop the design line + its markers, and flag the selector.
      if (data.status && [...fd.keys()].some((k) => k.endsWith('[properties][Design tier]'))) {
        const retry = withoutDesign(fd);
        res = await post(retry); data = await res.json();
        if (!data.status) document.dispatchEvent(new CustomEvent('design:add-failed', { detail: { formId: this.form.id } }));
      }
      if (data.status) { if (err) { err.textContent = data.description || data.message; err.hidden = false; } return; }
      if (err) err.hidden = true;
      renderCartSections(data.sections); refreshCount();
      document.querySelector('quick-view-modal[open]')?.close();
      document.getElementById('CartDrawer')?.open(btn);
    } catch (x) { if (err) { err.textContent = window.themeStrings.error; err.hidden = false; } }
    finally { btn.removeAttribute('aria-busy'); btn.disabled = false; }
  }
}
customElements.define('product-form', ProductForm);

/** Copy an items[] FormData without the Design Service line and its parent markers. */
function withoutDesign(fd) {
  const drop = new Set();
  for (const [k] of fd.entries()) { const m = k.match(/^items\[(\d+)\]\[properties\]\[Design tier\]$/); if (m) drop.add(m[1]); }
  const out = new FormData(); const map = {}; let next = 0;
  for (const [k, v] of fd.entries()) {
    const m = k.match(/^items\[(\d+)\](.*)$/);
    if (!m) { out.append(k, v); continue; }
    if (drop.has(m[1])) continue;
    if (m[1] === '0' && /\[properties\]\[(_parent_key|_design_tier|Design Service)\]$/.test(m[2])) continue;
    if (!(m[1] in map)) map[m[1]] = next++;
    out.append(`items[${map[m[1]]}]${m[2]}`, v);
  }
  return out;
}

/* Variant picker: re-renders the product section via Section Rendering API.
   After a choice it cascades through the LATER option groups: when only one value is still available it is picked,
   and when the current value is no longer available the first available one is picked (data-ok: 1 available, 2 sold out, 0 no such variant). */
class VariantPicker extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', (e) => this.onChange(e));
  }
  static ids(scope) {
    return [...scope.querySelectorAll('.variant-picker__option')].map((f) => {
      const el = f.querySelector('input:checked') || f.querySelector('select')?.selectedOptions?.[0];
      return el?.dataset.optionValueId;
    });
  }
  /** Returns the value id to switch to for this group, or null when the current choice can stay. */
  static fix(fieldset) {
    const vals = [...fieldset.querySelectorAll('[data-option-value-id]')];
    const cur = vals.find((el) => el.checked || el.selected);
    const ok = vals.filter((el) => el.dataset.ok === '1');
    const pool = ok.length ? ok : vals.filter((el) => el.dataset.ok === '2');
    if (!pool.length) return null;
    if (pool.length === 1 && pool[0] !== cur) return pool[0].dataset.optionValueId;
    if (!cur || !pool.includes(cur)) return pool[0].dataset.optionValueId;
    return null;
  }
  async onChange(e) {
    const sectionId = this.dataset.section;
    const focusedId = document.activeElement?.dataset?.optionValueId;
    const changed = Number(e?.target?.closest?.('.variant-picker__option')?.dataset.optionIndex ?? -1);
    const root = document.getElementById(`shopify-section-${sectionId}`) || this.closest('.qv');
    const load = async (ids) => parse(await (await fetchSections(`${this.dataset.url}?option_values=${ids.filter(Boolean).join(',')}&section_id=${sectionId}`)).text());
    root?.setAttribute('aria-busy', 'true');
    try {
      let ids = VariantPicker.ids(this);
      let doc = await load(ids);
      const total = ids.length;
      for (let pass = 0; pass < total; pass++) {
        const groups = [...doc.querySelectorAll('variant-picker .variant-picker__option')];
        const g = groups.find((f) => Number(f.dataset.optionIndex) > changed && VariantPicker.fix(f));
        if (!g) break;
        ids = VariantPicker.ids(doc.querySelector('variant-picker'));
        ids[Number(g.dataset.optionIndex)] = VariantPicker.fix(g);
        doc = await load(ids);
      }
      const variantId = doc.querySelector('[data-selected-variant]')?.dataset.selectedVariant;
      ['[data-swap="price"]', '[data-swap="tiers"]', '[data-swap="buy"]', '[data-swap="picker"]', '[data-swap="media"]', '[data-swap="sku"]', '[data-swap="turnaround"]', '[data-swap="pinfo-specs"]', '[data-swap="pinfo-templates"]'].forEach((sel) => {
        const a = root.querySelector(sel); const b = doc.querySelector(sel);
        if (a && b) a.replaceWith(b);
      });
      if (variantId && this.dataset.updateUrl !== 'false') {
        const u = new URL(window.location.href); u.searchParams.set('variant', variantId);
        window.history.replaceState({}, '', u);
      }
      if (focusedId) root.querySelector(`[data-option-value-id="${focusedId}"]`)?.focus();
      if (variantId) document.dispatchEvent(new CustomEvent('variant:change', { detail: { variantId, sectionId } }));
    } catch (err) { console.error(err); } finally { root?.removeAttribute('aria-busy'); }
  }
}
customElements.define('variant-picker', VariantPicker);

/* Configurator products have no variant-picker: refresh the Specs and Templates tabs for the variant it picked */
let pinfoSeq = 0;
document.addEventListener('variant:change', async (e) => {
  const { variantId, sectionId, source } = e.detail || {};
  if (source !== 'brochure-configurator' || !variantId || !sectionId) return;
  const root = document.getElementById(`shopify-section-${sectionId}`);
  if (!root) return;
  const seq = ++pinfoSeq;
  try {
    const res = await fetch(`${window.location.pathname}?variant=${encodeURIComponent(variantId)}&section_id=${encodeURIComponent(sectionId)}`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    if (seq !== pinfoSeq) return;
    ['[data-swap="pinfo-specs"]', '[data-swap="pinfo-templates"]'].forEach((sel) => {
      const a = root.querySelector(sel); const b = doc.querySelector(sel);
      if (a && b) a.replaceWith(b);
    });
  } catch (err) { console.error(err); }
});

/* Tier table: clicking a tier selects that quantity option */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tier-select]');
  if (!b) return;
  const input = document.querySelector(`[data-option-value-id="${b.dataset.tierSelect}"]`);
  if (input) {
    if (input.tagName === 'OPTION') { input.selected = true; input.closest('select').dispatchEvent(new Event('change', { bubbles: true })); }
    else { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
  }
});

/* Tier table (radio rows): choosing a row selects that quantity option, which swaps the variant used by Add to cart */
document.addEventListener('change', (e) => {
  const r = e.target.closest?.('[data-tier-radio]');
  if (!r || !r.checked) return;
  const valueId = r.dataset.tierRadio;
  const input = document.querySelector(`variant-picker [data-option-value-id="${valueId}"]`) || document.querySelector(`[data-option-value-id="${valueId}"]`);
  if (!input) return;
  if (input.tagName === 'OPTION') { input.selected = true; input.closest('select').dispatchEvent(new Event('change', { bubbles: true })); }
  else { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
  // The tier table is re-rendered after the variant swap; return focus to the chosen row.
  document.addEventListener('variant:change', () => document.querySelector(`[data-tier-radio="${valueId}"]`)?.focus({ preventScroll: true }), { once: true });
});

/* Predictive search */
class PredictiveSearch extends HTMLElement {
  connectedCallback() {
    this.input = this.querySelector('input[type="search"]');
    this.results = this.querySelector('[data-results]');
    let t;
    this.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.search(), 250); });
    this.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
  }
  async search() {
    const q = this.input.value.trim();
    if (q.length < 2) return this.close();
    const url = `${window.routes.predictive_search_url}?q=${encodeURIComponent(q)}&section_id=predictive-search&resources[limit]=6`;
    try {
      const html = await (await fetchSections(url)).text();
      const inner = parse(html).querySelector('#shopify-section-predictive-search');
      this.results.innerHTML = inner ? inner.innerHTML : '';
      this.results.hidden = false;
      this.input.setAttribute('aria-expanded', 'true');
    } catch (e) { this.close(); }
  }
  close() { this.results.hidden = true; this.input.setAttribute('aria-expanded', 'false'); }
}
customElements.define('predictive-search', PredictiveSearch);

/* Slideshow lives in assets/slideshow.js (Swiper) and loads only with the hero slider section. */

/* Countdown timer */
class CountdownTimer extends HTMLElement {
  connectedCallback() {
    this.end = new Date(this.dataset.end).getTime();
    if (Number.isNaN(this.end)) return;
    this.tick(); this.timer = setInterval(() => this.tick(), 1000);
  }
  disconnectedCallback() { clearInterval(this.timer); }
  tick() {
    let s = Math.max(0, Math.floor((this.end - Date.now()) / 1000));
    const parts = { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
    Object.entries(parts).forEach(([k, v]) => { const el = this.querySelector(`[data-${k}]`); if (el) el.textContent = String(v).padStart(2, '0'); });
    if (s === 0) clearInterval(this.timer);
  }
}
customElements.define('countdown-timer', CountdownTimer);

/* Tabs */
class TabsComponent extends HTMLElement {
  connectedCallback() {
    this.tabs = [...this.querySelectorAll('[role="tab"]')];
    this.tabs.forEach((t, i) => {
      t.addEventListener('click', () => this.select(i));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { this.select((i + 1) % this.tabs.length, true); }
        if (e.key === 'ArrowLeft') { this.select((i - 1 + this.tabs.length) % this.tabs.length, true); }
        if (e.key === 'Home') { e.preventDefault(); this.select(0, true); }
        if (e.key === 'End') { e.preventDefault(); this.select(this.tabs.length - 1, true); }
      });
    });
  }
  select(i, focus) {
    this.tabs.forEach((t, j) => {
      const on = i === j; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) this.tabs[i].focus();
  }
}
customElements.define('tabs-component', TabsComponent);

/* Facets: AJAX filtering for collection & search */
class FacetForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    let t;
    this.form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.render(), 400); });
    this.form.addEventListener('submit', (e) => { e.preventDefault(); this.render(); });
  }
  async render() {
    const params = new URLSearchParams(new FormData(this.form));
    for (const [k, v] of [...params.entries()]) if (v === '') params.delete(k);
    const sectionId = this.dataset.section;
    const root = document.getElementById(`shopify-section-${sectionId}`);
    root.setAttribute('aria-busy', 'true');
    try {
      const html = await (await fetchSections(`${window.location.pathname}?${params}&section_id=${sectionId}`)).text();
      const fresh = parse(html).querySelector('[data-results-grid]');
      root.querySelector('[data-results-grid]').replaceWith(fresh);
      observeReveal(root);
      document.dispatchEvent(new CustomEvent('facets:updated'));
      history.replaceState({}, '', `${window.location.pathname}?${params}`);
    } finally { root.removeAttribute('aria-busy'); }
  }
}
customElements.define('facet-form', FacetForm);

/* Quick view: loads product with the quick-view section */
class QuickViewModal extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('dialog');
    this.body = this.querySelector('[data-body]');
    this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog || e.target.closest('[data-close]')) this.close(); });
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-quick-view]');
      if (t) { e.preventDefault(); this.open(t.dataset.quickView); }
    });
  }
  async open(url) {
    this.body.innerHTML = `<p>${window.themeStrings.loading || '…'}</p>`;
    this.dialog.showModal(); this.setAttribute('open', '');
    const html = await (await fetchSections(`${url}${url.includes('?') ? '&' : '?'}section_id=quick-view-content`)).text();
    const inner = parse(html).querySelector('#shopify-section-quick-view-content');
    this.body.innerHTML = inner ? inner.innerHTML : '';
  }
  close() { this.dialog.close(); this.removeAttribute('open'); }
}
customElements.define('quick-view-modal', QuickViewModal);

/* Native scroll-snap carousel: prev/next buttons that scroll by one slide, state reflected via aria-disabled. */
class CarouselTrack extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('[data-track]');
    this.prev = this.querySelector('[data-prev]');
    this.next = this.querySelector('[data-next]');
    if (!this.track) return;
    const step = (dir) => {
      const slide = this.track.querySelector('.carousel__slide');
      const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
      const w = slide ? slide.getBoundingClientRect().width + gap : this.track.clientWidth;
      const rtl = getComputedStyle(this).direction === 'rtl' ? -1 : 1;
      this.track.scrollBy({ left: dir * w * rtl, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    this.prev?.addEventListener('click', () => step(-1));
    this.next?.addEventListener('click', () => step(1));
    this.update = () => {
      const max = this.track.scrollWidth - this.track.clientWidth - 2;
      const x = Math.abs(this.track.scrollLeft);
      this.prev?.setAttribute('aria-disabled', x <= 2);
      this.next?.setAttribute('aria-disabled', x >= max);
      this.toggleAttribute('static', max <= 0);
    };
    this.track.addEventListener('scroll', this.update, { passive: true });
    new ResizeObserver(this.update).observe(this.track);
    this.update();
  }
}
customElements.get('carousel-track') || customElements.define('carousel-track', CarouselTrack);


/* Product templates: download link follows the selected variant's print_spec template */
class ProductTemplates extends HTMLElement {
  connectedCallback() {
    try { this.map = JSON.parse(this.querySelector('[data-tpl-map]')?.textContent || '{}'); } catch (e) { this.map = {}; }
    this.onVariant = (e) => this.update(e.detail?.variantId);
    document.addEventListener('variant:change', this.onVariant);
  }
  disconnectedCallback() { document.removeEventListener('variant:change', this.onVariant); }
  update(id) {
    if (!id) return;
    const url = this.map[String(id)] || this.dataset.fallback || '';
    const a = this.querySelector('[data-tpl-link]'); const empty = this.querySelector('[data-tpl-empty]');
    if (a) { a.href = url || '#'; a.hidden = !url; }
    if (empty) empty.hidden = !!url;
  }
}
if (!customElements.get('product-templates')) customElements.define('product-templates', ProductTemplates);

/* Share: native share sheet on touch devices, else an accessible dialog (Esc closes, focus trapped and returned). */
class ProductShare extends HTMLElement {
  connectedCallback() {
    this.btn = this.querySelector('.pshare__open'); this.dlg = this.querySelector('[role="dialog"]');
    this.btn.addEventListener('click', () => this.open());
    this.querySelector('[data-share-close]').addEventListener('click', () => this.close());
    this.querySelector('[data-share-copy]').addEventListener('click', () => this.copy());
    this.dlg.addEventListener('keydown', (e) => this.keys(e));
    this.outside = (e) => { if (!this.contains(e.target)) this.close(false); };
  }
  async open() {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.share) {
      try { await navigator.share({ title: this.dataset.title, url: this.dataset.url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    this.dlg.hidden = false; this.btn.setAttribute('aria-expanded', 'true');
    this.dlg.querySelector('.pshare__opt')?.focus();
    document.addEventListener('click', this.outside, true);
  }
  close(refocus = true) {
    if (this.dlg.hidden) return;
    this.dlg.hidden = true; this.btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', this.outside, true);
    if (refocus) this.btn.focus();
  }
  keys(e) {
    if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...this.dlg.querySelectorAll('a[href], button:not([disabled])')];
    const first = f[0]; const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  async copy() {
    try { await navigator.clipboard.writeText(this.dataset.url); } catch (e) {
      const t = document.createElement('textarea'); t.value = this.dataset.url; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    const toast = this.querySelector('[data-share-toast]'); toast.hidden = false;
    clearTimeout(this.tt); this.tt = setTimeout(() => { toast.hidden = true; }, 2200);
  }
}
if (!customElements.get('product-share')) customElements.define('product-share', ProductShare);
