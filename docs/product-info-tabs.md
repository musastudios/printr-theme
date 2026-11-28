# Product page info tabs

Tabs on every product page, in this order: **Description** (open by default), **Specs**, **Templates**, then **Details** (only when the product has extra content blocks). Implemented in `snippets/product-info-tabs.liquid`.

| Tab | Snippet | Data |
| --- | --- | --- |
| Description | `pdp-use-cases` | Product description + a "Great for" icon grid. Keys from `custom.use_cases` (list of text), else `assets/pdp-info.json` → `use_cases`. Labels `products.info.use.<key>` (EN/ES); icons in `pdp-use-case-icon`. |
| Specs | `pdp-specs` | Rows are built from `custom.configurator` (our own option groups, so it can only list what we sell), falling back to the product options. Shape: `custom.shape`, else `pdp-info.json` → `shapes`, else derived from the sizes. Turnaround rows: `pdp-turnaround-summary`. |
| Templates | `pdp-templates` | Fact tiles + per-size download from the product's print profile / print spec (metaobjects). `custom.template_profiles` (list of print profiles) or `pdp-info.json` → `template_profiles` lets a product show several families (fold types, card shapes). Only sizes we sell are listed. |

## Turnaround

`pdp-turnaround-summary` reads `printr.turnaround` (else the theme config, else the legacy `custom.turnaround` text) and reuses `turnaround-tier-ok`, the same rules the selector uses. A paid tier (Next Day) is only shown when the hidden rush-production fee variant can bill it, and the fee is the same flat amount per order line. See `docs/rush-turnaround.md`.

## Files and safe zone

Bleed comes from the print profile (`bleed_in` per side, shown as total and per side). Safe zone is 0.125" from the trim edge. Templates come from the existing per-size `template_file` (zip), else the family zip.

## Fallback JSON → snippet

`assets/pdp-info.json` is the editable source; `snippets/pdp-info-data.liquid` is generated:

```
node tools/pdp-info/generate.mjs     # regenerates the snippet and metafields/values.json
cd tools/turnaround && npm i && cd ../pdp-info && node test.mjs
```

A metafield value always wins over the fallback.

## Optional store data (not applied by this theme change)

`tools/pdp-info/metafields/` has `definitions.json`, `values.json`, `profile-fixes.json` and `apply.mjs` (dry run by default; writing needs `--apply --owner-approved`, a store and `SHOPIFY_ADMIN_TOKEN`). Applying them is a store write and needs the store owner's OK.

## Changes to existing behaviour

- The Description tab is first and selected on load (it used to be second).
- The generic "File setup guide" collapsible was removed from `product.json`, `product.brochures.json` and `product.flat-flyers.json`; its job moved to Templates.
- The old production-time paragraph moved into Specs.
- `snippets/product-templates.liquid` and its custom element are no longer used by the tabs.
