# Implementation registry

Status words used here: implemented and verified, implemented but not live-verified, blocked by external dependency, incomplete, failed acceptance.

Petlov is not production-ready. Live animal sales and live payments are closed.

## Phase 1 — Platform foundation

**Implemented and verified.**

- Separate React/Vite frontend and CommonJS Express API.
- MySQL 8.4, Redis on host port 6380, Mailpit, connection pooling, parameterized SQL, six versioned migrations.
- Registration, email confirmation codes, login, refresh-cookie rotation, password reset, TOTP storage, permission checks, rate limits, audit and security events.
- Design system: Fraunces and Figtree, forest and clay, original mark, public pages, account and administration shells.

Acceptance test covers registration, verification, and a customer being refused administration access. Browser sign-in reached the account page and a reload still loaded administration figures.

Passkeys have a table and a dependency. The ceremony is not implemented. Turnstile is skipped unless `TURNSTILE_REQUIRED=true` and a secret is set.

## Phase 2 — Marketplace foundation

**Implemented and verified** for taxonomy, public browse, and server-side listing rules. **Incomplete** as a seller listing studio.

- Eighteen animal groups, permitted species, and prohibited species that cannot be listed or shown.
- Listing states and transitions are enforced on the server. A prohibited species is rejected before other checks.
- Public pages: home, animals, species, supplies, services, adoption, sellers, guides, search, and policy pages. Empty sections say so. They do not invent listings.
- Seller and professional registration submits identity, business, and address checks. Publication stays blocked until those checks are approved.

There is no full in-browser form for creating a listing, uploading several photographs, or managing breeds. Those operations exist on the API.

## Phase 3 — Commerce and care

**Implemented and verified** in the acceptance test. The care checkout screen is implemented and has not been exercised in the browser because the local database has no published listing.

- Species care requirements, including a default set and explicit rules for dogs, cats, budgerigars, community freshwater fish, and horses.
- Essential items must be purchased or confirmed as already owned. Evidence can be required. An incompatible product is rejected.
- Cart, stock reservation inside the order transaction, and shipping that fails closed when no rate exists.
- Veterinary medicines cannot be published.

Wishlists, comparisons, coupons, reviews, and returns have tables. They do not have complete customer flows.

## Phase 4 — Payments

**Implemented and verified** for the sandbox provider. **Blocked by external dependency** for a live processor.

- Provider interface: create, status, webhook verification, assets, quote, reconcile, refund, refund status.
- Sandbox quotes for BTC, ETH, USDT, USDC, SOL, and BNB against USD. The quote expires. The address and QR are sandbox values.
- Exact amount and confirmations confirm the payment. Underpayment stays pending. Overpayment holds the order for review and does not complete it. Late payment after expiry is not applied. A duplicate webhook is ignored. A bad signature is rejected.
- Card, bank transfer, PayPal, Apple Pay, and Google Pay stay inactive. A country without a regional row is “Not available in your region.” An inactive method is “Currently unavailable in your region.”
- Double-entry ledger. Refunds post a reversing allocation. Internal balances are accounting records.

No customer wallet keys are stored. No live processor has accepted Petlov. Sandbox success is not evidence of live financial readiness.

## Phase 5 — Ownership and services

**Implemented and verified** in the acceptance test for handover, adoption, and overlapping bookings. Transportation across borders stays disabled.

- Payment does not transfer an animal. Buyer and seller both confirm handover, then the digital record is attached to the buyer. Another account cannot read the order.
- Registering an animal already kept creates a Petlov record. The interface says it is not a government passport.
- Service offerings, availability overlap prevention, and adoption applications. Adoption checkout is rejected.
- Transport bookings have tables. International animal movement is not enabled.

## Phase 6 — Intelligence and communication

**Implemented but not live-verified** for messaging and notifications. The assistant is **blocked by external dependency**.

- Conversations are limited to participants. The account page lists them and can send a reply.
- Notifications use an outbox. The worker delivered the payment-confirmed mail in the acceptance test and is writing heartbeats locally.
- Supply replenishment and care calendars have tables and reminder records. They are not a complete customer calendar.
- Without `AI_API_KEY` and `AI_BASE_URL`, the assistant says it is not connected and does not invent a diagnosis. Urgent wording points to a veterinarian.

Web push needs VAPID keys. They are not configured.

## Phase 7 — Administration

**Incomplete.**

The administration page shows real account, listing, and order counts, the verification queue, and infrastructure status. Approval of a pending check is available there. Suspension and refunds require a recent password on the API.

These sections do not yet have their own screens: species and breed editing, the visual care-rule builder, inventory, settlements, reconciliation, commission editing, subscriptions, regional matrices, disputes, email templates, content editing, and audit browsing. The data model and several API actions exist. Empty counts are empty. Nothing on that page is fabricated.

## Phase 8 — Acceptance

**Implemented and verified** for the automated workflow suite and the browser pass below. **Failed acceptance** is not the result of that suite. Production release gates are not met.

Automated, against MySQL `petlov_test`, 4 December 2026:

- `node --test --test-concurrency=1 --test-force-exit tests/acceptance.test.js`
- 1 test, passed, 0 failed
- Covered registration, seller verification, prohibited and underage listings, care enforcement, concurrent reservation (201 and 409), sandbox Bitcoin checkout, regional card copy, webhook accept/duplicate/reject, underpay, overpay, expiry, handover, ledger balance, refund, adoption, booking overlap, message isolation, notification mail, suspension, and search

Browser, desktop and a 390×844 viewport:

- Home, species (Dogs and Dog), services, about, sign-in, account empty states, and administration counts rendered from the API.
- Sign-in shows a busy button until the API responds, then opens the account.
- Phone layout stacks the hero, hides the primary links behind Menu, and the menu opens.
- No published animals, supplies, or sellers exist locally, so those sections show the empty explanation. The care-package checkout was not clicked because there is no listing to buy.

Not covered in the browser: a full sandbox payment, handover, or a second concurrent reservation. Those are covered by the API test.

## Security notes

- Prices, permissions, listing status, and payment confirmation are decided on the server.
- Refresh cookies are httpOnly. Access tokens stay in memory.
- Logs redact password, secret, token, and webhook fields.
- Uploads accept jpeg, png, webp, and pdf by signature. ClamAV is not connected.
- Object storage falls back to local disk until R2 credentials exist.
- Conventional payment methods cannot be completed.
- Cross-account order and message reads return not found in the acceptance test.

Remaining: passkeys, malware scanning, a live payment processor, production TLS, and a full administration surface.

## External dependencies

| Dependency | State |
| --- | --- |
| Operating company, domain, and legal texts | Unpublished. Policy pages say so. |
| Crypto payment processor | Sandbox only. |
| Cloudflare R2 | Not configured. Local files are used. |
| Cloudflare Turnstile | Not required in local development. |
| SMTP for a real domain | Mailpit on port 1025. |
| AI provider | Not configured. |
| ClamAV | Not configured. |
| Web push | Not configured. |

## Database migrations applied

`001_foundation.sql`, `002_animals_care.sql`, `003_listings_care_runtime.sql`, `004_commerce.sql`, `005_payments.sql`, `006_services_operations.sql` on the local `petlov` database and, during tests, on `petlov_test`.
