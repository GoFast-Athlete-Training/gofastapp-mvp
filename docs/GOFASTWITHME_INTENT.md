# GoFast With Me — product intent

**GoFast With Me** names the opt-in public athlete experience: see my races, see my runs, join the conversation.

- **Slim public profile:** handle + basics at `runner…/{slug}` when `isGoFastWithMe` is false.
- **Full GWM:** same slug when `isGoFastWithMe` is true — hydrate training, races, runs, follow → `/u/{handle}/community`.
- **In-app door:** intentional profile (`/api/me/profile`) + GoFast With Me (web) host tools — not Studio.
- **Creator Landing:** separate path (`creator_landing`, `/api/me/creator-landing`, contentbuilder).

Owner writes spine on **Athlete** via `GET/PATCH /api/me/profile`. Public reads `GET /api/athlete/public/[slug]`.