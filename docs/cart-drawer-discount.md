# Cart drawer: discount codes, applied coupons, stay-open updates

## Setting
Theme settings → Cart → **Show discount code field in cart drawer** (`cart_drawer_discount`, default on).
Applied codes and automatic discounts always show in the drawer and on the cart page, even with the field off.

## How codes are applied
`<cart-items>` in `assets/theme.js` uses the Ajax Cart API:
`POST /{locale}/cart/update.js` with `{ discount: 'CODE1,CODE2', sections: [...] }` (`''` removes all codes).
Docs: https://shopify.dev/docs/api/ajax/reference/cart#update-discounts-in-the-cart

- Apply: current applicable codes from `/cart.js` `discount_codes` + the new code.
- Not applicable (`discount_codes[].applicable === false`) or unknown: inline error, and the code is taken off again so the cart keeps only codes that work.
- Remove (× on a coupon): the remaining codes are sent back.
- Without JavaScript the field posts to `/cart/update` (`discount` param).

## Display
`snippets/cart-discount.liquid` lists `cart.discount_applications`: codes (removable) and automatic discounts, each with the
`total_allocated_amount` saved, followed by the required disclaimer (`sections.cart.discount.disclaimer`):
EN "Products only; excludes shipping & taxes." / ES "Solo productos; no incluye envío ni impuestos."
`snippets/cart-summary.liquid` adds Products (before discounts) and Discount rows above the Subtotal.

## Drawer stays open
`renderCartSections` swaps only the contents of `<drawer-panel> > .drawer__panel`, so the drawer element keeps its `open` state,
the scroll position (`[data-keep-scroll]`) and focus (`[data-focus-id]`, falling back to the drawer title). Line keys change
when quantities change under a discount, so focus ids use the line position.
Other scripts can refresh the cart UI in place after their own `/cart/*.js` calls:
`document.dispatchEvent(new CustomEvent('cart:refresh', { detail: { open: true } }))`.

## Accessibility
Labelled input, `aria-describedby` to the error and disclaimer, `aria-invalid` on error, Enter submits, busy state on the
Apply button, a polite live region in the drawer announces applied / removed / error messages, 32px remove targets.
