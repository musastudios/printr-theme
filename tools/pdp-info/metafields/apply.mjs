// Applies the product-page metafield definitions and values to the store. DRY RUN by default (offline, prints the plan).
//   node tools/pdp-info/metafields/apply.mjs                      -> plan only
//   node tools/pdp-info/metafields/apply.mjs --apply --store <shop>.myshopify.com --owner-approved [--profile-fixes]
// Writing needs SHOPIFY_ADMIN_TOKEN (Admin API access token with write_products, write_metaobjects not required) in the environment.
// Do not run --apply without the store owner's explicit OK. It never touches themes, prices, variants or discounts.
import fs from 'fs';
const dir = new URL('.', import.meta.url).pathname;
const defs = JSON.parse(fs.readFileSync(`${dir}definitions.json`, 'utf8')).definitions;
const values = JSON.parse(fs.readFileSync(`${dir}values.json`, 'utf8'));
const fixes = JSON.parse(fs.readFileSync(`${dir}profile-fixes.json`, 'utf8'))['custom.print_profile'];
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const arg = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const withFixes = flag('--profile-fixes');

const plan = { definitions: defs.map((d) => `${d.namespace}.${d.key} (${d.type})`), products: {} };
for (const [handle, v] of Object.entries(values)) {
  const mf = [];
  if (v.use_cases) mf.push(`custom.use_cases = ${JSON.stringify(v.use_cases)}`);
  if (v.shape) mf.push(`custom.shape = ${v.shape}`);
  if (v.template_profiles) mf.push(`custom.template_profiles = ${JSON.stringify(v.template_profiles)}`);
  if (withFixes && fixes[handle]) mf.push(`custom.print_profile = ${fixes[handle]}`);
  if (mf.length) plan.products[handle] = mf;
}
for (const handle of Object.keys(fixes)) if (withFixes && !plan.products[handle]) plan.products[handle] = [`custom.print_profile = ${fixes[handle]}`];

if (!flag('--apply')) {
  console.log(JSON.stringify(plan, null, 2));
  console.log(`\nDRY RUN: ${plan.definitions.length} definitions, ${Object.keys(plan.products).length} products. Nothing was written.`);
  process.exit(0);
}
if (!flag('--owner-approved')) { console.error('Refusing to write: pass --owner-approved only after the store owner said yes.'); process.exit(1); }
const store = arg('--store'); const token = process.env.SHOPIFY_ADMIN_TOKEN;
if (!store || !token) { console.error('Need --store <shop>.myshopify.com and SHOPIFY_ADMIN_TOKEN.'); process.exit(1); }

const gql = async (query, variables) => {
  const r = await fetch(`https://${store}/admin/api/2025-10/graphql.json`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token }, body: JSON.stringify({ query, variables }) });
  const j = await r.json(); if (j.errors) throw new Error(JSON.stringify(j.errors)); return j.data;
};
const profileDef = (await gql(`{ metaobjectDefinitionByType(type: "print_profile") { id } }`)).metaobjectDefinitionByType?.id;
for (const d of defs) {
  const definition = JSON.parse(JSON.stringify(d).replace('{{print_profile_definition_id}}', profileDef));
  const res = await gql(`mutation($definition: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $definition) { createdDefinition { id } userErrors { code message } } }`, { definition });
  const errs = res.metafieldDefinitionCreate.userErrors.filter((e) => e.code !== 'TAKEN');
  if (errs.length) throw new Error(JSON.stringify(errs));
  console.log('definition', d.key, res.metafieldDefinitionCreate.createdDefinition ? 'created' : 'already exists');
}
const idOf = async (handle) => (await gql(`query($h: String!) { productByHandle(handle: $h) { id } }`, { h: handle })).productByHandle?.id;
const profileGid = async (handle) => (await gql(`query($h: MetaobjectHandleInput!) { metaobjectByHandle(handle: $h) { id } }`, { h: { type: 'print_profile', handle } })).metaobjectByHandle?.id;
const batch = [];
for (const [handle, v] of Object.entries(values)) {
  const id = await idOf(handle); if (!id) { console.warn('missing product', handle); continue; }
  if (v.use_cases) batch.push({ ownerId: id, namespace: 'custom', key: 'use_cases', type: 'list.single_line_text_field', value: JSON.stringify(v.use_cases) });
  if (v.shape) batch.push({ ownerId: id, namespace: 'custom', key: 'shape', type: 'single_line_text_field', value: v.shape });
  if (v.template_profiles) batch.push({ ownerId: id, namespace: 'custom', key: 'template_profiles', type: 'list.metaobject_reference', value: JSON.stringify(await Promise.all(v.template_profiles.map(profileGid))) });
}
if (withFixes) for (const [handle, prof] of Object.entries(fixes)) { const id = await idOf(handle); const g = await profileGid(prof); if (id && g) batch.push({ ownerId: id, namespace: 'custom', key: 'print_profile', type: 'metaobject_reference', value: g }); }
for (let i = 0; i < batch.length; i += 25) {
  const res = await gql(`mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { field message } } }`, { m: batch.slice(i, i + 25) });
  if (res.metafieldsSet.userErrors.length) throw new Error(JSON.stringify(res.metafieldsSet.userErrors));
}
console.log(`wrote ${batch.length} metafield values`);
