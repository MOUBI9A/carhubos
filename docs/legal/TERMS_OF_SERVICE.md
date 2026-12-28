# Terms of Service — Fider / CarHubOS

> ## ⚠️ DRAFT v1 — NOT FOR PUBLICATION
>
> **Version 1 · 2026-12-08 · Founder draft pending counsel review.**
> This document is a working draft for the founder and legal counsel to
> revise. It is **not legal advice**, has **not** been reviewed by counsel,
> and must not be published in production or presented to customers until
> counsel has approved a final version. Bracketed text such as
> `[FOUNDER: …]` marks facts the founder/counsel must supply or choose —
> nothing in brackets may be filled in by guessing.

---

## 1. Service description

Fider / CarHubOS (the "Platform") is a SaaS application for Moroccan
car-rental agencies providing, as enabled for an agency's plan:

- fleet and vehicle management;
- customer (CRM) records for renters;
- bookings, rental contracts and invoicing records;
- check-in/check-out inspections, including Guardian photo/video
  damage-evidence media;
- a renter document vault governed by renter consent grants;
- a cross-agency trust network (reviews and blacklist flags);
- vehicle diagnostics;
- in-app notifications.

The Platform is a management tool. It is **not** a party to any rental
contract between an agency and a renter, and does not itself rent vehicles,
set rental prices, or decide whether a rental is granted or refused.

Operator: `[FOUNDER: insert legal business name, legal form and registered
office]`. Companion document: [Privacy Policy](./PRIVACY_POLICY.md).

## 2. Accounts and roles

- Accounts are issued per identified person with a role:
  `OWNER` (agency owner), `MANAGER`, `AGENT` (agency staff), `RENTER`
  (renter portal account), and `ROOT_ADMIN` (Platform operator).
- Each user is responsible for their credentials, for keeping them
  confidential, and for all activity under their account. Multi-factor
  authentication must be enabled where the Platform requires it.
- Agencies manage their own authorised users and promptly disable accounts
  for people who leave or change role.
- `[FOUNDER: confirm account-approval/onboarding process and any eligibility
  conditions for agencies, e.g. lawful registration.]`

## 3. Agency obligations

Each agency using the Platform undertakes to:

- hold all approvals/registrations Moroccan law requires for its rental
  activity, and to rent only lawfully;
- enter **accurate** customer identity data (name, phone, email, CIN/passport
  numbers, nationality, licence details) and correct errors promptly via the
  rectification route in the Privacy Policy;
- collect renter documents only within the renter's consent (§5) or another
  lawful basis it can demonstrate as controller;
- keep inspection, contract and Guardian media accurate and complete, and
  follow the contestation steps in its own rental conditions before claiming
  damage amounts;
- use trust-network information only as a risk signal (§7) and remain liable
  for its own rental decisions;
- comply with Law 09-08/CNDP obligations in its controller capacity, and with
  the Privacy Policy.

## 4. Bookings, contracts and inspections

- Booking/contract records in the Platform document the agency–renter
  relationship; they do not replace the signed rental contract, whose terms
  are set by the agency.
- Inspection photos/video are documentary evidence aids. Their presence does
  not automatically establish a renter's liability or the validity of any
  amount claimed; disputes follow the agency's contract and applicable law.

## 5. Pricing, VAT and payments

- **Online payments are currently disabled in production.** Subscription
  billing is handled manually by the founder/operator
  (`[FOUNDER: insert manual billing process, invoice terms and payment
  methods accepted]`). Card-payment features, if enabled later, will be
  covered by an updated version of these Terms before activation.
- Amounts shown in the Platform are in **MAD, inclusive of 20% VAT where
  shown as VAT-inclusive**. `[FOUNDER/COUNSEL: confirm VAT presentation for
  every price shown, deposit handling, and refund/cancellation terms; if a
  separate refunds policy is published, link it here.]`
- Plan pricing and entitlements: `[FOUNDER: insert plan prices/limits or
  refer to the published pricing page, and the process/notice for changes
  (including any beta/free period end).]`
- Rental prices, deposits, insurance and fees charged to renters are set by
  each agency under its own conditions, not by the operator.

## 6. Renter document vault and consent

- A renter's vault documents (CIN front/back, driving licence, passport) may
  be viewed by an agency only under an active, in-scope, unexpired
  ConsentGrant approved by the renter; the renter may revoke at any time.
- Agencies must not request vault access for purposes unrelated to the
  rental, must not retain downloaded copies beyond their controller
  obligations, and must direct renters to the consent flow rather than
  collecting documents through side channels where the vault is available.
  `[COUNSEL: align with Privacy Policy §5.]`

## 7. Trust network — disclaimer

- Cross-agency signals (hashed-identity matching, masked identity, reviews,
  blacklist flags) are **informational risk signals, not credit scores and
  not rental decisions**.
- The agency remains solely liable for deciding to rent, refuse, price or
  require a deposit, and for the accuracy of flags it adds.
- `[COUNSEL: confirm flag categories, retention/expiry, and the
  notice/contestation process for a flagged renter; align with Privacy
  Policy §6.]`
- The operator may remove flags that are manifestly inaccurate or abusive:
  `[FOUNDER: insert moderation process.]`

## 8. Prohibited uses

Users must not:

- access another agency's data, or data beyond their role/capability;
- enter fabricated, stolen or third-party identity data, or use the trust
  network to harm a person's reputation unlawfully;
- circumvent consent grants, signed-URL expiry, tenant isolation, rate
  limits or other security controls;
- upload unlawful content, or personal data beyond §3 of the Privacy Policy;
- resell or share account access;
- use the Platform in breach of Moroccan law or these Terms.
  `[COUNSEL: complete/validate this list.]`

## 9. Intellectual property

- The Platform software, interface and reporting built by the operator remain
  the operator's property. `[FOUNDER/COUNSEL: insert IP ownership, licence
  scope to agencies, and any open-source notices.]`
- Agencies/renters retain rights in data and media they submit; the agency
  grants the operator the limited right to host/process that content solely
  to provide the service. `[COUNSEL: confirm reserve/return of data on exit.]`

## 10. Availability and warranty

- The Platform is provided `[FOUNDER/COUNSEL: choose — "as is" / with
  committed service levels]`. No availability percentage, support response
  time, or uptime credit is promised by this draft:
  `[FOUNDER: insert support hours/channels and any SLA, or state none.]`
- AI vision features are disabled in hosted production; no AI-generated
  output warranty applies. Guardian/diagnostic outputs are aids to staff
  judgement, not guarantees.
- `[COUNSEL: insert warranty/exclusion wording permitted under applicable
  Moroccan law.]`

## 11. Liability

`[FOUNDER/COUNSEL: insert liability cap and exclusions — e.g. cap at amounts
paid in the preceding X months, exclusion of indirect/consequential loss,
carve-outs that cannot be limited by law. Nothing is agreed until counsel
inserts this section.]`

## 12. Suspension and termination

- An agency may close its account via the in-app deletion flow (see Privacy
  Policy §11); the operator may suspend an agency/user that breaches these
  Terms or the law, with `[FOUNDER: notice/cure period, or immediate-effect
  grounds]`.
- On termination: `[FOUNDER/COUNSEL: insert data-export window, retention/
  deletion of agency and renter data, and survival clauses.]`

## 13. Governing law and disputes

**TBD — pending counsel review.** `[COUNSEL: insert governing law (expected
Moroccan law), competent courts/forum, and any mediation/arbitration route.
Do not publish with this placeholder unresolved.]`

## 14. Changes to these Terms

This is **v1 (2026-12-08)**, a pre-review draft. The published version will
carry a version number and effective date here:
`[FOUNDER: insert publication version/date.]` Material changes will be
notified `[FOUNDER/COUNSEL: choose mechanism and notice period]`.

## 15. Contact

`[FOUNDER: insert legal operator name/address and contact email.]`
Privacy matters: see [Privacy Policy](./PRIVACY_POLICY.md).

---

*Draft v1, 2026-12-08. Prepared from the production codebase on `origin/main`
and internal operations documentation for founder/counsel revision. Diverges
deliberately from the existing public web pages and from the unmerged
compliance branch (PR #22): those texts are not adopted here. See the pull
request that introduces this file for the divergence note.*
