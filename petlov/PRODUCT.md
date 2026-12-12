# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People preparing to live with an animal, people who already keep one, and the businesses that breed, rehome, supply, treat, groom, train, board, or transport them. Staff operate verification, care rules, payments, and support. The situation is an international purchase or adoption that has to stay welfare-safe, not a casual browse that ends in a cart.

## Product Purpose

Petlov carries an animal from discovery through a checked purchase or adoption, the supplies that animal needs, a care record, and ongoing professional services. Success is a real workflow against MySQL: one animal is never sold twice, essential care cannot be waived, and payment confirmation never transfers ownership by itself.

## Positioning

The care-requirement engine is authoritative. A customer can buy a recommended product or confirm equipment they already have. They cannot drop a welfare essential and continue. Adoption is an application. Cryptocurrency checkout is the active payment path in sandbox; other methods stay visibly unavailable until a region and a provider are approved.

## Operating Context

Local development uses the Vite site on port 5177, the API on 8077, MySQL, Redis on 6380, and Mailpit. Production launch waits on an operating company, approved regions, a payment processor, and the gates recorded in `docs/IMPLEMENTATION_REGISTRY.md`.

## Capabilities and Constraints

Confirmed: species taxonomy beyond dogs and cats, listing states, seller verification, care packages, cart and checkout, sandbox crypto quotes and webhooks, ledger, handover, bookings, adoption applications, messaging, notifications, and an administration overview fed by real counts.

Preserved: CommonJS API, existing response contracts, accounts, and database records. The interface must not invent animals, prices, reviews, or payment success.

Open: passkeys, object storage, malware scanning, a live assistant, web push, and most administration screens beyond overview and verification.

## Brand Commitments

The name is Petlov. The user pinned this reconstruction: juniper, oat, porcelain, apricot, and sage; Manrope or Plus Jakarta Sans with Fraunces for editorial headlines; the line “Life is better together.”; an original mark that is not a paw icon; no fake statistics, reviews, or urgency. The earlier line “A better life for every companion.” remains acceptable supporting language. Petlov records are not a government animal passport. Operating company details stay unpublished.

## Evidence on Hand

Working API and the acceptance test in `backend/tests/acceptance.test.js`. The local database can be empty of listings, products, and sellers. Empty states must say so. No licensed photography library is in the repository.

## Product Principles

- Welfare rules outrank a smoother checkout.
- Show the database’s answer, including an empty one.
- Payment and ownership are different events.
- Speak as the business the customer is using, not as the system that stores it.
- One identity across the public site and the operational desks, with quieter surfaces where people are doing the work.

## Accessibility & Inclusion

Public pages, forms, dialogs, and navigation are expected to be usable with a keyboard, with visible focus, named controls, and text contrast meeting WCAG AA. Motion must honor `prefers-reduced-motion`.
