# Interface inventory

Recorded before the visual reconstruction. This is the surface that the redesign must keep working.

## Routes

Public, inside `SiteLayout`:

- `/` homepage
- `/animals` and `/animals/:id`
- `/adoption` (same animal list, adoption purpose)
- `/shop` and `/shop/:slug`
- `/species` and `/species/:slug` (category or species)
- `/services` and `/services/:capability`
- `/sellers`
- `/guides` and `/guides/:slug`
- `/search`
- `/about`, `/help`, `/contact`, `/trust`, `/welfare`, `/terms`, `/privacy`, `/payments`, `/refunds`, `/regions`
- `/sell` and `/professionals` (same registration flow)
- `/login`, `/register`, `/verify`, `/forgot`, `/reset-password`

Authenticated:

- `/account`
- `/account/animals/new`
- `/account/cart`
- `/account/messages` and `/account/messages/:id`
- `/account/support`
- `/payments/:id`
- `/admin` (permission `admin.access` or `*`)

## Shared pieces

- `frontend/src/layouts/SiteLayout.tsx` — header, banner, footer
- `frontend/src/components/Brand.tsx` — arc mark and word
- `frontend/src/components/Button.tsx` — pending state uses a circular spinner
- `frontend/src/styles/global.css` — the only stylesheet
- `frontend/src/providers/AppProviders.tsx` — session via `POST /auth/refresh`
- `frontend/src/api/client.ts` — bearer token in memory, refresh cookie, `x-petlov-client: web`
- `frontend/public/icon.svg` — the only brand file

There is no photography library, mega menu, dialog system, toast, upload progress, or dashboard shell.

## Loading

- A one-line skeleton bar
- A button spinner
- Full-page blank while some queries have no data yet

## API the interface already calls

Taxonomy, listings, products, services, sellers, search, guides, content pages, countries, auth, dashboard, organizations, verification, care preview and packages, reserve, checkout, payments, cart, adoption applications, conversations, support tickets, admin overview, verification queue, infrastructure.

## Known interface limits

- Listing photographs are stored but not given a public address, so cards cannot show a specific animal’s picture.
- Saved items have database tables and no API.
- Wishlists, reviews, coupons, and returns are not customer flows.
- Administration is one page: counts, verification queue, infrastructure.
- There is no seller listing studio in the interface. Creation exists on the API.
- Live animal sales and live payments stay closed. Sandbox quotes do not move money.

## What must survive

Authentication, authorization, care validation, reservation, checkout, payment state, handover rules, and every current route. MySQL is not reset.
