// Regenerates snippets/pdp-info-data.liquid and the metafield value file from assets/pdp-info.json.
// Run: node tools/pdp-info/generate.mjs   (no dependencies)
import fs from 'fs';
const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const src = JSON.parse(fs.readFileSync(`${ROOT}/assets/pdp-info.json`, 'utf8'));
const uses = src.use_cases || {};
const shapes = src.shapes || {};
const fams = src.template_profiles || {};

const handles = [...new Set([...Object.keys(uses), ...Object.keys(shapes), ...Object.keys(fams)])].sort();
const groups = new Map();
for (const h of handles) {
  const line = `${(uses[h] || []).join(',')}|${shapes[h] || ''}|${(fams[h] || []).join(',')}`;
  if (!groups.has(line)) groups.set(line, []);
  groups.get(line).push(h);
}
let liquid = `{% doc %}
  Theme-side fallback for the product-page tabs when the product metafields custom.use_cases / custom.shape are blank.
  Prints one compact line: use-case keys (comma list) | shape key | template profiles (comma list of handle[:text]).
  e.g.  real_estate,legal,retail|rectangle|tri-fold-brochures:tri,half-fold-brochures:half
  Empty output = nothing configured for this product.
  GENERATED from assets/pdp-info.json by tools/pdp-info/generate.mjs. Edit the JSON, then regenerate.
  @param {product} product
{% enddoc %}
{%- case product.handle -%}
`;
for (const [line, hs] of groups) {
  liquid += `  {%- when ${hs.map((h) => `'${h}'`).join(', ')} -%}${line}\n`;
}
liquid += `{%- endcase -%}\n`;
fs.writeFileSync(`${ROOT}/snippets/pdp-info-data.liquid`, liquid);

const values = {};
for (const h of handles) {
  values[h] = {};
  if (uses[h]) values[h].use_cases = uses[h];
  if (shapes[h]) values[h].shape = shapes[h];
  if (fams[h]) values[h].template_profiles = fams[h].map((x) => x.split(':')[0]);
}
fs.mkdirSync(`${ROOT}/tools/pdp-info/metafields`, { recursive: true });
fs.writeFileSync(`${ROOT}/tools/pdp-info/metafields/values.json`, JSON.stringify(values, null, 2) + '\n');
console.log(`pdp-info-data.liquid: ${handles.length} products in ${groups.size} groups; values.json written`);
