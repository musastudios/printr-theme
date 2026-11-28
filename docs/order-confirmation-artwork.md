# Order confirmation email: "send your artwork" line

Shopify notification templates can't be edited through the theme or the Admin API, so this has to be pasted by hand.

1. Shopify admin → **Settings → Notifications → Customer notifications → Order confirmation**.
2. Click **Edit code**.
3. Find the `{% for line in subtotal_line_items %}` loop's closing (or just above `<table class="row subtotal-lines">`), and paste the snippet below **outside** the loop, e.g. right after the opening paragraph that thanks the customer.
4. Click **Preview** (use an order that has the property), then **Save**.
5. Repeat in Spanish if you use a translated template (Settings → Languages → Notifications) with the `es` text.

```liquid
{%- assign artwork_later = false -%}
{%- for line in line_items -%}
  {%- for p in line.properties -%}
    {%- if p.first == 'Artwork' and p.last == 'Will send after checkout' -%}
      {%- assign artwork_later = true -%}
    {%- endif -%}
  {%- endfor -%}
{%- endfor -%}
{%- if artwork_later -%}
  <table class="row" style="margin-top:16px;"><tr><td style="padding:16px;border:2px solid #e0102b;border-radius:8px;">
    <p style="margin:0 0 8px;font-weight:bold;">Send your artwork to shopprintr@gmail.com with subject Order {{ order.name }}</p>
    <p style="margin:0;">Production starts once we receive your files. <a href="{{ shop.url }}/pages/upload-artwork?order={{ order.name | url_encode }}">How to send your artwork</a></p>
  </td></tr></table>
{%- endif -%}
```

Spanish text: “Envía tu arte a shopprintr@gmail.com con el asunto Order {{ order.name }}” / “Cómo enviar tu arte”.

Also create the page: **Online Store → Pages → Add page**, title "Upload artwork", handle `upload-artwork`, template `page.upload-artwork`.

## With the R2 artwork intake (Theme settings → Artwork intake URL set)

Use this block instead. The link opens the upload page already tied to the order (no typing): the Worker checks the `key` against the order's own status-page key.

```liquid
{%- assign artwork_later = false -%}
{%- for line in line_items -%}
  {%- for p in line.properties -%}
    {%- if p.first == 'Artwork' and p.last == 'Will send after checkout' -%}{%- assign artwork_later = true -%}{%- endif -%}
  {%- endfor -%}
{%- endfor -%}
{%- if artwork_later -%}
  {%- assign status_key = order_status_url | split: 'key=' | last | split: '&' | first -%}
  <table class="row" style="margin-top:16px;"><tr><td style="padding:16px;border:2px solid #e0102b;border-radius:8px;">
    <p style="margin:0 0 8px;font-weight:bold;">Upload your artwork for order {{ order.name }}</p>
    <p style="margin:0 0 12px;">Production starts once we receive your files (JPG, PNG, TIFF, PDF, AI, EPS or PSD, up to 25 MB each).</p>
    <a href="{{ shop.url }}/pages/upload-artwork?order={{ order.order_number }}&key={{ status_key }}" style="background:#000;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:bold;">Upload artwork</a>
  </td></tr></table>
{%- endif -%}
```

Spanish: “Sube tu arte para la orden {{ order.name }}” · “La producción empieza cuando recibimos tus archivos (JPG, PNG, TIFF, PDF, AI, EPS o PSD, hasta 25 MB cada uno).” · button “Subir arte”.

The customer account order page uses the signed link the Worker stores in the order metafield `printr.artwork_upload_url` (snippet `artwork-pending`).
