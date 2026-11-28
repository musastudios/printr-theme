/**
 * PRINTR language preference (EN | ES).
 * - Remembers the shopper's choice from the header/footer/drawer switcher and the suggestion banner
 *   in localStorage ("printr-lang-pref") and a 1-year cookie ("printr_lang").
 * - Shows the suggestion banner when the browser language (navigator.languages) differs from the
 *   storefront language and the shopper has not said no. Never redirects on its own.
 */
(() => {
  const KEY = 'printr-lang-pref';
  const COOKIE = 'printr_lang';
  const YEAR = 60 * 60 * 24 * 365;

  const readPref = () => {
    let v = null;
    try { v = window.localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
    if (!v) {
      const m = document.cookie.match(/(?:^|;\s*)printr_lang=([a-z]{2})/);
      v = m ? m[1] : null;
    }
    return v === 'en' || v === 'es' ? v : null;
  };
  const savePref = (lang) => {
    if (lang !== 'en' && lang !== 'es') return;
    try { window.localStorage.setItem(KEY, lang); } catch (e) { /* storage blocked */ }
    document.cookie = `${COOKIE}=${lang}; path=/; max-age=${YEAR}; SameSite=Lax`;
  };
  const browserLang = () => {
    const list = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map((l) => String(l).toLowerCase());
    return list.find((l) => l) || '';
  };

  // Remember explicit choices anywhere on the page (switcher buttons and the banner's accept button).
  document.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-lang-choice]');
    if (choice) savePref(choice.getAttribute('data-lang-choice'));
  });

  const banner = document.querySelector('[data-lang-suggest]');
  if (!banner) return;
  const current = banner.dataset.current;
  const target = banner.dataset.target;
  const pref = readPref();
  const wantsTarget = browserLang().startsWith(target);

  let show = false;
  if (pref === target) show = true; // chose this language before but landed on the other one (e.g. a shared English link)
  else if (!pref && wantsTarget) show = true;
  if (!show || current === target) return;

  const hide = () => {
    banner.classList.remove('is-visible');
    banner.hidden = true;
  };
  banner.hidden = false;
  requestAnimationFrame(() => banner.classList.add('is-visible'));

  banner.querySelector('[data-lang-dismiss]')?.addEventListener('click', () => {
    savePref(current);
    hide();
    document.querySelector('[data-lang-switch] .lang-switch__opt.is-current, .header__icons a, #MainContent')?.focus?.();
  });
  banner.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { savePref(current); hide(); }
  });
})();
