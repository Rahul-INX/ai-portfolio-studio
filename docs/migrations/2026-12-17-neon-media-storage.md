# Neon media storage migration

## Plan

1. Add nullable Neon byte columns while retaining the current Drive IDs and originals.
2. Copy each original and optimized derivative from the connected Drive library to the production Neon `MediaAsset` row. Verify file sizes and SHA-256 readback before continuing.
3. Make the legacy external ID nullable so new database-backed rows can be written without a Drive ID.
4. Deploy the Neon-only media routes and verify all existing `/api/media/:id` references still resolve.
5. Remove the temporary migration endpoint and old Drive code after production verification.

The app keeps the existing media URLs and does not rewrite published content. The Google Drive originals are left intact during the cutover for rollback. The migration fails closed if any original or derivative cannot be copied or verified.

## Data migration

The migration runs in the production app because the Vercel production database and Drive token are not available in local development. A temporary, random `NEON_MEDIA_MIGRATION_SECRET` protects the migration endpoint. The endpoint adds nullable `data` and `optimizedImageData` columns, downloads each represented Drive file, writes it to Neon, reads it back, and compares its SHA-256 hash. It returns a non-success response if any item is missing or mismatched.

Do not run the final schema cleanup until the copy response reports `remaining: 0`, `missingOptimized: 0`, and `verified` equal to `total`. Existing Drive originals are not deleted as part of this migration.

## Rollback

Before the final cleanup release, the old external IDs and Drive connection remain in Neon, and the original files remain in Drive. Restore the previous deployment if a media route fails. After the final cleanup drops those metadata columns and the encrypted connection, restore them from a database backup before deploying the old code.
