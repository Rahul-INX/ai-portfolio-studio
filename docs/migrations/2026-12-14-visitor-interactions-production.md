# Production visitor-interaction migration

**Date:** 2026-12-14
**Migration:** `20261211000000_add_visitor_interactions`

## Scope

Create the two portfolio-assistant transcript tables and their indexes, add the Job Fit expiry index and `fileSizeBand` column, and set existing Job Fit inquiry expiry to `createdAt + 18 months`. Existing inquiry contents and encrypted fields are not rewritten.

## Preflight evidence

- TLS-verified Production query: 3 Job Fit inquiries; 0 become expired, 3 receive a later expiry, 0 receive a shorter expiry.
- Migration history: not applied; both transcript tables and `fileSizeBand` are absent.
- Safety snapshot: Neon branch `safety/visitor-interactions-20261214` (`br-dry-star-aou2hz8q`), copied from `production`, expires 2026-12-16 23:59 UTC.

## Apply and verify

Run `prisma migrate deploy` against the Production Neon branch using a direct TLS-verified connection string supplied only to the subprocess environment. Recheck migration history, table/column/index presence, and the three resulting expiry dates/counts. Do not print the connection string or inquiry data.

## Current Production state

Read-only verification on 2026-12-15 found this migration already marked as applied, both transcript tables and `JobFitInquiry.fileSizeBand` present, and six Job Fit records. Do not apply it again. The earlier preflight above records the state before it was applied.

## Rollback

If application code fails after migration, roll back the Vercel deployment while leaving the additive schema in place. Do not roll back by deleting records or restoring expired content. If the migration itself is malformed, pause release and use the expiring Neon snapshot as recovery guidance; do not reset Production or drop user data. Remove the temporary snapshot after release verification (or allow its configured expiry).
