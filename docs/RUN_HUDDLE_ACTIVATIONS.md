# Run Huddle activations (Prod canon)

## Source of truth

**Prod `activation_opportunities`** is the brand/participant catalog and runtime row (one slug, one shared story).

**GSM `sponsorm_activations`** is **yearly planning**: month/region slots with logistics + activation brief (tagline, positioning, participant experience, brand pitch, `posterUrl` banner). Brands do not see planning rows until staff **seeds an opportunity**.

Bridge: `gsmActivationId` on Prod points at the GSM plan row. Re-seed upserts by `gsmActivationId`.

## Planning vs opportunity

| Layer | Where | Ingest |
|-------|--------|--------|
| Planning | GSM | Load desk: manual (one form), CSV, paste → import GSM only |
| Opportunity | Prod | **Seed opportunity** from plan editor or bulk on yearly board |

Planning `proposedDate` is an **estimated date**. Prod `proposedDay` is set/refined at seed ([`SCHEDULING_TIME_CANON.md`](SCHEDULING_TIME_CANON.md) when LIVE).

Brief fields (nullable on both DBs after migrate): `tagline`, `positioning`, `participantExperience`, `targetAudience`, `estimatedParticipants`, `brandOpportunity`, `participationAsk`, `posterUrl`.

Legacy: `concept` (staff) and `publicDescription` (public cards). Seed maps `positioning` → `concept` and composes `publicDescription` when empty.

## Workflow

- `phase`: `OPPORTUNITY` | `LIVE` | `CANCELLED` | `COMPLETED`.
- Participation: brands/clubs **claim on the parent row** (`participatingBrands`, `participatingClubs`, lead/coordinator scalars). Do not fork rows for new claims.

## Retired paths

| Path | Status |
|------|--------|
| GSM `POST .../activations/[id]/imprint` | **410** |
| Prod `POST .../staff/activation-opportunities/imprint` | **410** |
| GSM staff 5-step Live create wizard | **Retired** → `/dashboard/activations/load?tab=manual` |
| Brand Engage local imprint | **410** |
| `POST .../join` (fork copy) | **410** — use `POST .../claim` |

## Write lanes

| Actor | API |
|-------|-----|
| Staff seed from GSM | Sponsor Manage `POST .../activations/[id]/publish-to-catalog` → Prod `POST /api/staff/activation-opportunities` |
| Staff | `POST/PATCH /api/staff/activation-opportunities` |
| Brand | `POST /api/brand/activations/opportunities/[slug]/claim` |
| Public read | `GET /api/public/activations/[slug]`, `GET /api/public/activation-opportunities` |

Auth: Firebase Bearer; staff adds `x-gofast-staff-id`; brand adds brand headers.

## Backlog

- **Race Manage picker** on GSM plan editor: hydrate major metro races (e.g. DC Cherry Blossom) → `raceRegistryId` on seed. Until then use CSV `raceName` → `snapRaceName`.