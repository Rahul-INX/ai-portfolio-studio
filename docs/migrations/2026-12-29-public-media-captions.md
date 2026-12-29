# Public media captions

Add nullable caption columns to stored image and document rows. Nullable storage keeps internal Job Fit attachments compatible; public upload APIs require non-empty captions before writing a public asset.

## Rollback

Deploy the previous application build. Leave the additive columns in place; dropping them would discard captions. Restore data from the database backup before any future column removal.

## Verification

- Confirm both columns exist in the target Neon database.
- Confirm all referenced public portfolio assets have non-empty captions.
- Confirm captions appear in both llms routes and chatbot evidence.
- Confirm internal Job Fit assets are excluded from public media lookup.
