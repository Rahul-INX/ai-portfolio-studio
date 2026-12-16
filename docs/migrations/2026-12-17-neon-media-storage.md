# Neon media storage migration

## Plan

1. Add nullable Neon byte columns while retaining the existing Drive metadata and originals.
2. Copy every original and optimized derivative to the production Neon `MediaAsset` row, checking sizes and SHA-256 readback.
3. Confirm all assets and derivatives are present before deploying Neon-only routes.
4. Remove the temporary migration endpoint and Drive code, then drop Drive metadata after the Neon routes are live.

The app keeps existing media URLs and does not rewrite published content. The Google Drive originals are left intact for rollback. The migration fails closed if any original or derivative cannot be copied or verified.

## Data migration

The migration ran in the production app because the Vercel production database and Drive token are not available in local development. It copied 10 media assets and verified each original and all available optimized derivatives using SHA-256 readback; the migration returned `remaining: 0`, `missingOptimized: 0`, and no failures.

The schema cleanup completed after the copy response reported `remaining: 0`, `missingOptimized: 0`, and `verified` equal to `total`. Production reported 10 assets and zero missing bytes during finalization. Existing Drive originals are not deleted as part of this migration. Existing media URLs were retained, and Journey now displays newest events first.

## Rollback

Before the final cleanup release, the old external IDs and Drive connection remain in Neon, and the original files remain in Drive. Restore the previous deployment if a media route fails. After the final cleanup drops those metadata columns and the encrypted connection, restore them from a database backup before deploying the old code.
