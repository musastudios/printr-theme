// Harness tests for the product-page tabs (Specs, Templates, Great-for grid). Not part of the theme.
// Run: (cd tools/turnaround && npm i) && cd tools/pdp-info && npm test     (reuses the turnaround liquid harness)
import assert from 'assert/strict';
import fs from 'fs';
import { makeEngine } from '../turnaround/render.mjs';
const REPO = process.env.REPO || new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('PASS', name); };

const FEE = { id: 900, handle: 'rush-production', variants: [{ id: 903, sku: 'RUSH-NBD-FLAT', price: 500, available: true }] };
const L = (en, es) => ({ en, es: es || en });
const CFG = { version: 1, groups: [
  { key: 'size', label: L('Size', 'Tamaño'), values: [
    { v: '2x2', label: L('2" × 2"'), trim: [2, 2] }, { v: '2x3.5', label: L('2" × 3.5" (US Standard)', '2" × 3.5" (estándar EE. UU.)'), trim: [2, 3.5] }] },
  { key: 'stock', label: L('Paper', 'Papel'), values: [{ v: 'A', label: L('32pt Uncoated', '32pt sin estucar') }] },
  { key: 'finish', label: L('Finish', 'Acabado'), values: Array.from({ length: 11 }, (_, i) => ({ v: `f${i}`, label: L(`Finish ${i}`, `Acabado ${i}`) })) }],
  qty: [500, 1000] };
const SPEC = (handle, label, w, h, mf = {}) => ({ system: { handle }, label: { value: label }, trim_w_in: { value: w }, trim_h_in: { value: h }, bleed_in: { value: 0.0625 }, safe_in: { value: 0.125 }, warn_dpi: { value: 300 }, template_file: { value: mf.tpl ? { url: mf.tpl } : null } });
const S22 = SPEC('bc-2x2', '2" x 2"', 2, 2, { tpl: '/files/t-2x2.zip' });
const S235 = SPEC('bc-2x3-5', '2" x 3.5"', 2, 3.5, { tpl: '/files/t-2x3-5.zip' });
const S3 = SPEC('bc-3x3', '3" x 3"', 3, 3);
const PROFILE = { mode: { value: 'flat' }, color_mode: { value: 'CMYK' }, formats: { value: ['PDF', 'JPG', 'EPS', 'TIFF'] }, template_url: { value: null }, template_file: { value: { url: '/files/family.zip' } }, sizes: { value: [S22, S235, S3] }, default_size: { value: S235 } };
const product = (over = {}, cf = CFG, mf = {}) => ({ id: 5, handle: 'black-edge-business-card', title: 'Black Edge', description: '<p>Desc</p>',
  options_with_values: [{ name: 'Size', values: ['2x2', '2x3.5', '3x3'] }, { name: 'Qty', values: ['500', '1000'] }, { name: 'Config', values: ['x'] }],
  metafields: { custom: { configurator: cf ? { value: cf } : null, print_profile: { value: PROFILE }, ...mf }, printr: {} }, ...over });
const variant = (size = '2x3.5', qty = '500') => ({ id: 77, options: [size, qty, 'x'], metafields: { custom: {} } });
async function render(snippet, p, v, { fee = FEE, lang = 'en', profiles = {} } = {}) {
  const engine = makeEngine(lang);
  const globals = { settings: { rush_product: fee }, all_products: {}, shop: { metaobjects: { print_profile: profiles } }, request: { locale: { iso_code: lang } } };
  return engine.parseAndRender(`{% render '${snippet}', product: product, variant: variant %}`, { product: p, variant: v }, { globals });
}
const text = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&(quot|#34);/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// ---------- Specs ----------
await t('specs: configurator groups, chips, quantity, derived shape', async () => {
  const h = await render('pdp-specs', product(), variant());
  assert.match(h, /<dt><span>Size<\/span><\/dt>/); assert.match(text(h), /2" × 3\.5" \(US Standard\)/); assert.match(h, /32pt Uncoated/);
  assert.match(h, /<dt><span>Quantity<\/span><\/dt>/); assert.match(h, /<li>500<\/li>/);
  assert.match(h, /<li>Rectangle, square<\/li>/);
});
await t('specs: long lists collapse behind "Show N more" and keep every value', async () => {
  const h = await render('pdp-specs', product(), variant());
  assert.match(h, /Show 3 more/); for (let i = 0; i < 11; i++) assert.match(h, new RegExp(`<li>Finish ${i}</li>`));
});
await t('specs: Spanish labels', async () => {
  const h = await render('pdp-specs', product(), variant(), { lang: 'es' });
  assert.match(h, /<span>Tamaño<\/span>/); assert.match(h, /sin estucar/); assert.match(h, /Cantidad/); assert.match(h, /Rectángulo, cuadrado/);
});
await t('specs: non-configurator product lists its own options, no shape guess', async () => {
  const h = await render('pdp-specs', product({ metafields: { custom: { print_profile: { value: PROFILE } }, printr: {} } }, null), variant());
  assert.match(h, /<span>Size<\/span>/); assert.match(h, /<span>Qty<\/span>/); assert.doesNotMatch(h, /<span>Shape<\/span>/);
});
await t('specs: die-cut or typed products get no derived shape; fallback shape wins (flags)', async () => {
  const dc = product({ metafields: { custom: { configurator: { value: CFG }, print_profile: { value: { ...PROFILE, mode: { value: 'die_cut' } } } }, printr: {} } });
  assert.doesNotMatch(await render('pdp-specs', dc, variant()), /<span>Shape<\/span>/);
  const flag = product({ handle: 'teardrop-flag' }); assert.match(await render('pdp-specs', flag, variant()), /<li>Teardrop<\/li>/);
});
await t('turnaround row: 2nd Day included + Next Day +$5 flat (theme fallback for business-card)', async () => {
  const h = await render('pdp-specs', product({ handle: 'business-card' }), variant('2x3.5', '500'));
  const x = text(h); assert.match(x, /Turnaround/); assert.match(x, /2nd Day 2 business days Included/); assert.match(x, /Next Day Next business day \+\$5\.00 flat fee per order line/);
  assert.match(h, /pta__item--default/);
});
await t('turnaround row: metafield wins and respects per-variant conditions', async () => {
  const mf = { v: 1, tiers: [{ k: '2bd', days: 2, fee: 0, default: true }, { k: 'nbd', days: 1, fee: 5, only: [{ o: 'Qty', v: ['500'] }] }] };
  const p = (qty) => render('pdp-specs', product({ metafields: { custom: { configurator: { value: CFG }, print_profile: { value: PROFILE } }, printr: { turnaround: { value: mf } } } }), variant('2x3.5', qty));
  assert.match(text(await p('500')), /Next Day/); assert.doesNotMatch(text(await p('1000')), /Next Day/);
});
await t('turnaround row: Next Day hidden when no fee product can bill it', async () => {
  assert.doesNotMatch(text(await render('pdp-specs', product({ handle: 'business-card' }), variant(), { fee: null })), /Next Day/);
});
await t('turnaround row: 4-day and 7-day products, Spanish', async () => {
  assert.match(text(await render('pdp-specs', product({ handle: 'pole-flag' }), variant())), /Standard 4 business days Included/);
  assert.match(text(await render('pdp-specs', product({ handle: 'foil-business-card' }), variant())), /Standard 7 business days/);
  assert.match(text(await render('pdp-specs', product({ handle: 'business-card' }), variant(), { lang: 'es' })), /Segundo día 2 días laborables Incluido/);
});

// ---------- Great for ----------
await t('use cases: fallback by handle renders icon + label tiles', async () => {
  const h = await render('pdp-use-cases', product(), variant());
  assert.equal((h.match(/<li class="puse__item/g) || []).length, 6); assert.match(h, /Real estate/); assert.match(h, /<svg class="pdp-ic"/); assert.match(h, /Great for/);
});
await t('use cases: metafield wins, unknown keys skipped, Spanish labels', async () => {
  const p = product({ metafields: { custom: { use_cases: { value: ['legal', 'bogus', 'travel'] } }, printr: {} } });
  const h = await render('pdp-use-cases', p, variant(), { lang: 'es' });
  assert.equal((h.match(/<li class="puse__item/g) || []).length, 2); assert.match(h, /Abogados/); assert.match(h, /Viajes/); assert.match(h, /Ideal para/);
});
await t('use cases: nothing configured renders nothing', async () => {
  assert.equal(text(await render('pdp-use-cases', product({ handle: 'rush-production' }), variant())), '');
});
await t('every fallback key has a label and an icon in both languages', async () => {
  const keys = new Set(Object.values(JSON.parse(fs.readFileSync(`${REPO}/assets/pdp-info.json`, 'utf8')).use_cases).flat());
  const iconSrc = fs.readFileSync(`${REPO}/snippets/pdp-use-case-icon.liquid`, 'utf8');
  for (const lang of ['en', 'es']) for (const k of keys) {
    const h = await render('pdp-use-cases', product({ metafields: { custom: { use_cases: { value: [k] } }, printr: {} } }), variant(), { lang });
    assert.match(h, /puse__item/, `${lang}:${k} label`);
  }
  for (const k of keys) assert.match(iconSrc, new RegExp(`when '${k}'`), `${k} icon`);
});

// ---------- Templates ----------
await t('templates: facts come from the selected size spec', async () => {
  const x = text(await render('pdp-templates', product(), variant('2x3.5')));
  assert.match(x, /Resolution 300 dpi/); assert.match(x, /Color mode CMYK/); assert.match(x, /0\.125" total \(0\.0625" per side\)/);
  assert.match(x, /Safe zone 0\.125" inside the trim/); assert.match(x, /PDF \(recommended\), JPG, EPS, TIFF/);
});
await t('templates: selected size is open, flagged and has its own download; sizes without a file use the family template', async () => {
  const h = await render('pdp-templates', product(), variant('2x3.5'));
  assert.match(h, /ptpl__size ptpl__size--cur" open/); assert.match(h, /href="\/files\/t-2x3-5\.zip" target="_blank" rel="noopener" data-pdp-template-link/);
  assert.match(h, /href="\/files\/t-2x2\.zip"/); assert.match(h, /href="\/files\/family\.zip"/);
  assert.match(text(h), /Your size/); assert.match(text(h), /Download template for 2" x 3\.5"/);
});
await t('templates: size math (trim, with bleed, safe area) and orientation-insensitive match', async () => {
  const x = text(await render('pdp-templates', product(), variant('3.5x2')));
  assert.match(x, /Trim size 2" × 3\.5" With bleed 2\.125" × 3\.625" Safe area 1\.75" × 3\.25"/); assert.match(x, /Your size/);
});

await t('templates: sizes we do not sell are hidden; flags match their label (print area is smaller than the size)', async () => {
  const two = product({ options_with_values: [{ name: 'Size', values: ['2x2', '2x3.5'] }] });
  const x = text(await render('pdp-templates', two, variant('2x3.5')));
  assert.doesNotMatch(x, /3" x 3"/); assert.match(x, /2" x 2"/);
  const FS = { ...SPEC('fg-32x70', '32" x 70"', 31, 69, { tpl: '/files/flag.zip' }) };
  const flagProfile = { ...PROFILE, name: { value: 'Teardrop Flags' }, sizes: { value: [FS] }, default_size: { value: FS } };
  const fl = product({ handle: 'teardrop-flag', options_with_values: [{ name: 'Size', values: ['32x70'] }], metafields: { custom: { print_profile: { value: flagProfile } }, printr: {} } });
  const h = await render('pdp-templates', fl, { id: 1, options: ['32x70'], metafields: { custom: {} } });
  assert.match(h, /class="ptpl__size ptpl__size--cur"/); assert.match(h, /href="\/files\/flag\.zip" target="_blank" rel="noopener" data-pdp-template-link/);
});
await t('templates: several families (fold types) - active one is picked from the variant, others listed', async () => {
  const mk = (handle, name, ...sizes) => ({ ...PROFILE, name: { value: name }, sizes: { value: sizes }, default_size: { value: sizes[0] } });
  const flat = mk('flat', 'Flat', SPEC('fl-8', '8.5" x 11"', 8.5, 11, { tpl: '/files/flat-8.zip' }));
  const tri = mk('tri', 'Tri Fold', SPEC('tri-8', '8.5" x 11"', 8.5, 11, { tpl: '/files/tri-8.zip' }), SPEC('tri-14', '8.5" x 14"', 8.5, 14, { tpl: '/files/tri-14.zip' }));
  const half = mk('half', 'Half Fold', SPEC('half-8', '8.5" x 11"', 8.5, 11, { tpl: '/files/half-8.zip' }));
  const profiles = { 'flat-flyers-brochures': flat, 'tri-fold-brochures': tri, 'half-fold-brochures': half };
  const br = product({ handle: 'brochures', options_with_values: [{ name: 'Size', values: ['8.5x11', '8.5x14'] }, { name: 'Qty', values: ['100'] }, { name: 'Config', values: ['GB100-44-AQ-TRI', 'GB100-44-AQ-HALF'] }], metafields: { custom: { print_profile: { value: flat } }, printr: {} } });
  const v = (cfg, size = '8.5x11') => ({ id: 3, options: [size, '100', cfg], metafields: { custom: {} } });
  const h = await render('pdp-templates', br, v('GB100-44-AQ-HALF'), { profiles });
  assert.match(text(h), /Flat .* Tri Fold .* Half Fold/); assert.match(h, /href="\/files\/half-8\.zip" target="_blank" rel="noopener" data-pdp-template-link/);
  assert.equal((h.match(/class="ptpl__size ptpl__size--cur"/g) || []).length, 1);
  const t2 = await render('pdp-templates', br, v('GB100-44-AQ-TRI', '8.5x14'), { profiles });
  assert.match(t2, /href="\/files\/tri-14\.zip" target="_blank" rel="noopener" data-pdp-template-link/);
});
await t('templates: product with one fallback family (bumper stickers) uses that family, not its own profile', async () => {
  const bump = { ...PROFILE, name: { value: 'Bumper' }, sizes: { value: [SPEC('b-4x8', '4" x 8"', 4, 8)] }, template_file: { value: { url: '/files/bumper-family.zip' } } };
  const p = product({ handle: 'bumper-stickers', options_with_values: [{ name: 'Size', values: ['4x8'] }] });
  const h = await render('pdp-templates', p, { id: 1, options: ['4x8'], metafields: { custom: {} } }, { profiles: { 'adhesive-vinyl-bumper-sticker': bump } });
  assert.match(h, /href="\/files\/bumper-family\.zip"/); assert.doesNotMatch(h, /family\.zip"[^>]*>[\s\S]*t-2x2/);
});
await t('templates: no per-size file and no family file shows the hint instead of a button', async () => {
  const bare = { ...PROFILE, template_file: { value: null }, sizes: { value: [S3] } };
  const h = await render('pdp-templates', product({ metafields: { custom: { print_profile: { value: bare } }, printr: {} } }), variant('3x3'));
  assert.doesNotMatch(h, /data-pdp-template-link/); assert.match(text(h), /Select a size to see its template/);
});
await t('templates: apparel (no bleed, no safe zone)', async () => {
  const ap = SPEC('ap', 'Print area 8.5" x 11"', 8.5, 11); ap.bleed_in.value = 0; ap.safe_in.value = 0;
  const prof = { ...PROFILE, mode: { value: 'apparel_area' }, sizes: { value: [ap] }, default_size: { value: ap } };
  const x = text(await render('pdp-templates', product({ metafields: { custom: { print_profile: { value: prof } }, printr: {} } }), variant('S-XL')));
  assert.match(x, /No bleed needed/); assert.doesNotMatch(x, /Safe zone/);
});
await t('templates: Spanish', async () => {
  const x = text(await render('pdp-templates', product(), variant('2x3.5'), { lang: 'es' }));
  assert.match(x, /Resolución 300 dpi/); assert.match(x, /Sangrado 0\.125" en total/); assert.match(x, /Tu tamaño/); assert.match(x, /Descargar plantilla de 2" x 3\.5"/);
});

// ---------- Tabs shell ----------
await t('tabs: Description is first and the only one selected; details tab only when it has content', async () => {
  const engine = makeEngine('en');
  const section = { id: 'main', blocks: [{ type: 'description', shopify_attributes: '' }, { type: 'tabs', shopify_attributes: '', settings: { tab_1: 'Details', tab_1_use_description: true, tab_2: 'Artwork setup', tab_2_content: '<p>generic</p>', tab_3: 'Shipping', tab_3_content: '<p>Ships soon</p>' } }] };
  const go = (p) => engine.parseAndRender(`{% render 'product-info-tabs', product: product, variant: variant, section: section %}`, { product: p, variant: variant(), section }, { globals: { settings: { rush_product: FEE }, all_products: {}, shop: { metaobjects: { print_profile: {} } }, request: { locale: { iso_code: 'en' } } } });
  const h = await go(product());
  const tabs = [...h.matchAll(/role="tab" id="[^"]*-t-(\w+)" [^>]*aria-selected="(\w+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(tabs, [['description', 'true'], ['specs', 'false'], ['templates', 'false'], ['details', 'false']]);
  assert.doesNotMatch(h, /generic/); assert.match(h, /Ships soon/);
  const open = (id) => h.match(new RegExp(`<div[^>]*id="PInfo-main-p-${id}"[^>]*>`))[0];
  assert.doesNotMatch(open('description'), /hidden/); for (const id of ['specs', 'templates', 'details']) assert.match(open(id), /hidden/);
  const noTabs = await engine.parseAndRender(`{% render 'product-info-tabs', product: product, variant: variant, section: section %}`, { product: product(), variant: variant(), section: { id: 'main', blocks: [{ type: 'description', shopify_attributes: '' }] } }, { globals: { settings: {}, all_products: {}, shop: {}, request: { locale: { iso_code: 'en' } } } });
  assert.doesNotMatch(noTabs, /-t-details/);
});

// ---------- Hard rules ----------
await t('no supplier wording or printing location in any new or changed file', () => {
  const files = ['assets/pdp-info.json', 'snippets/pdp-info-data.liquid', 'snippets/pdp-specs.liquid', 'snippets/pdp-templates.liquid', 'snippets/pdp-use-cases.liquid', 'snippets/pdp-use-case-icon.liquid', 'snippets/pdp-turnaround-summary.liquid', 'snippets/pdp-icon.liquid', 'snippets/pdp-num.liquid', 'snippets/product-info-tabs.liquid', 'docs/product-info-tabs.md', 'tools/pdp-info/generate.mjs', 'tools/pdp-info/metafields/values.json', 'tools/pdp-info/metafields/definitions.json', 'tools/pdp-info/metafields/apply.mjs'];
  const bad = /4\s*over|caguas|puerto rico/i;
  for (const f of files) { const p = `${REPO}/${f}`; if (!fs.existsSync(p)) continue; const s = fs.readFileSync(p, 'utf8').replace('Caguas Copy', ''); assert.doesNotMatch(s, bad, f); }
  for (const lang of ['locales/en.default.json', 'locales/es.json']) {
    const j = JSON.parse(fs.readFileSync(`${REPO}/${lang}`, 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
    assert.doesNotMatch(JSON.stringify(j.products.info), /4\s*over|caguas|puerto rico/i, lang);
  }
});
console.log(`${n} passed`);
