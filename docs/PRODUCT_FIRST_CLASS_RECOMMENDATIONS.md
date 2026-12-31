# GoFast Product Architecture — Canon

31 December 2026. Supersedes the generic parent-`Product` / shared-`productId` recommendation.

**Canon:** six independent product domains. Product is an umbrella concept. A unified catalogue is a roll-up, not a parent entity.

## Decision

Do not create a parent `products` table, a shared `productId`, a `ProductCategory` enum used as identity, or parent-child inheritance.

Prod owns six first-class tables, each with its own `id` and `brandId` (existing Prod `brands` snap):

- `product_shoes`
- `product_apparel`
- `product_nutrition`
- `product_electronics`
- `product_accessories`
- `product_recovery`

## Staff UX (SponsorManage)

Umbrella door: **Product** → **which category** → that domain’s desk, CSV, and ingest mapper.

Not one generic product form. Category is a router, not a column on a parent row.

```
Product
  → Shoes        → shoe CSV / paste / mapper → product_shoes
  → Apparel      → apparel CSV / mapper      → product_apparel
  → Nutrition    → nutrition CSV / mapper    → product_nutrition
  → Electronics  → electronics CSV / mapper  → product_electronics
  → Accessories  → accessories CSV / mapper  → product_accessories
  → Recovery     → recovery CSV / mapper     → product_recovery
```

Shared field conventions on every domain (copied, not inherited): `id`, `brandId`, `name`, `productType` (free-form string), `description`, `features[]`, `imageUrl` (image library URL), `officialUrl`.

Domain extras only on that table (shoes: plate/stack/MSRP/intended use; apparel: `material`; nutrition: per-serving macros + manufacturer use/prep). Electronics / accessories / recovery: common fields only for now.

Hydration **consumables** → nutrition. Hydration **equipment** → accessories.

## Live graph (today)

- **GSM** `sponsor_shoes` is the live shoe desk. `sponsorm_products` is leftover nutrition (generic products API 410).
- **Content** `products` is a legacy generic catalog. Do not dual-write.
- **Prod** has brand snaps only. No gear product tables. Athlete kit strings exist and stay untouched.

After cutover, GSM desks proxy Prod. No competing GSM catalogues.

## Build order

- **This pass:** Prod six tables + staff write/CSV APIs.
- **Later:** athlete **find** (category + search) then **attach** `domain + id` to the athlete record. Not a parent `productId`. Not this pass.
- **Later:** GSM Product hub and GSM → Prod backfill.

## Out of scope until named

Commerce, SKU, size, color, inventory, Content Pulse, Admin `gofast_products`, a parent Product table, **My Kit / athlete association**.
