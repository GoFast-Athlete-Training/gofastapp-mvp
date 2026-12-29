# Run Huddle activations (Prod canon)

## Source of truth

**Prod `runhuddle_activations`** (table renamed from `activation_opportunities`) is the single activation row. Every hub and public surface hydrates or proxy-writes Prod.

**GSM `activation_planning`** (renamed from `sponsorm_activations`) is staff yearly planning only. Brands and clubs do not FK or join planning.

Staff writes land on Prod directly. GSM Activations desk is a Prod GET-pull and proxy PATCH, not a second catalog.

## Brand Engage surfaces

- **Activations** hub: Opportunities (choose), Create, My Activations.
- **Opportunities** (`/dashboard/activations/opportunities`) is the brand choose-options list. Rows are activations on Prod.
- **My Activations** lists joined and brand-created activations on Prod.
- Clubs do **not** get an Opportunities browse path.

## One row, three axes

Do not conflate these on the Prod row:

| Axis | Values |
|------|--------|
| **Visibility** | `draft` \| `published` |
| **Lifecycle** | `draft` \| `stakeholdershare` \| `committed` \| `completed` \| `cancelled` |
| **Authorship** | `authorType` (`staff` \| `brand` \| `club`), `authorId`, boundary `staffgenerated` \| `usergenerated` |

Legacy `status`, `phase`, and **Live** are retired. Prod `status` dies.

Participation: brands/clubs **claim on the parent row** (`participatingBrands`, `participatingClubs`, lead/coordinator scalars). Junction FK tables `brand_activations` / `club_activations` are retired.

## CityRun

Activations do **not** auto-seed `city_runs`. After miles, start time, and store are confirmed, staff intentionally create a **SPECIAL** `city_runs` row from Sponsor Manage or Run Manage (race hub shakeout pattern). Prod owns the run.

## Retired copy paths

| Path | Status |
|------|--------|
| GSM imprint / seed catalog copy | **410** |
| CityRun auto-seed on activation save | **Removed** |
| GSM `/dashboard/activations/live` | **Retired** → Activations Prod pull |
| Brand Engage local activation catalog imprint | **410** |

## Write lanes

| Actor | API |
|-------|-----|
| Staff | `POST/PATCH /api/staff/activation-opportunities` (rename to runhuddle activations route aliases as wired) |
| Brand choose | `GET /api/public/activation-opportunities` (staff-pushed, lifecycle gate) |
| Brand claim | `POST /api/brand/activations/opportunities/[slug]/claim` |
| Brand create | `POST /api/brand/activations` → Prod row, `usergenerated` |
| Public read | `GET /api/public/activations/[slug]` when visibility `published` |

Public URL canon: `activations.gofastcrushgoals.com/{slug}`.

Auth: Firebase Bearer; staff adds `x-gofast-staff-id`; brand adds brand headers.

## MVP1

Staff push global activations. Brands are not self-serve-only; partner managers drive lifecycle and visibility.