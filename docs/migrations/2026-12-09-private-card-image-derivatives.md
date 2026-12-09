# Migration: Private Drive image derivatives

## Summary

Add a nullable `MediaAsset.optimizedImageExternalId` pointer for a smaller WebP
stored beside its private Google Drive original. Keep every original unchanged.
New uploads generate a derivative when supported; a resumable script can add
derivatives to existing JPEG and PNG assets without moving or deleting source
files. The media endpoint checks current public visibility before reading either
file.

## Risk level

Low schema risk (one nullable column); medium operational risk
because each generated derivative consumes Google Drive storage and quota.

## Migration steps

### UP

```sql
ALTER TABLE "MediaAsset" ADD COLUMN "optimizedImageExternalId" TEXT;
```

The schema change does not rewrite existing rows. The backfill is a separate,
idempotent script (`scripts/backfill-optimized-images.ts`) that defaults to dry run and creates derivatives only when
explicitly invoked with `--apply`. It processes active JPEG/PNG image assets in
the portfolio image folders in small sequential batches. Unsupported animated
images and conversion failures remain on the original-file path.

### DOWN / rollback

First deploy the previous application version, which ignores the new field and
continues serving original Drive assets. If the column must also be removed:

```sql
ALTER TABLE "MediaAsset" DROP COLUMN IF EXISTS "optimizedImageExternalId";
```

Rollback leaves generated WebP files private in Drive; it never deletes or
changes original files. They can be reclaimed later with an explicitly reviewed
cleanup operation.

## Execution safeguards

- Apply and verify the additive schema change before deploying code that reads
  the new field.
- Verify a recent database backup and run the migration in preview/staging
  first.
- The backfill is idempotent: populated pointers are skipped; each successful
  Drive derivative is recorded before the next asset is processed.
- Do not run the backfill against production until preview behavior and storage
  impact are reviewed.
- A failed derivative upload leaves the original untouched and the pointer
  empty, so a later run can retry.

## Verification queries

```sql
SELECT COUNT(*) FROM "MediaAsset";
SELECT COUNT(*) FROM "MediaAsset" WHERE "optimizedImageExternalId" IS NOT NULL;
SELECT COUNT(*) FROM "MediaAsset"
 WHERE "optimizedImageExternalId" IS NOT NULL
   AND ("contentType" NOT IN ('image/jpeg', 'image/png') OR "trashedAt" IS NOT NULL);
```

The final query should return zero. Also spot-check that each populated Drive
ID downloads as `image/webp`, source rows retain their original type and size,
and public/private access still follows current content visibility.
