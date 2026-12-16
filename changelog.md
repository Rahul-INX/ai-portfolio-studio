# Changelog

## Unreleased

- Store portfolio media and Job Fit attachments in Neon PostgreSQL, with app-served media URLs. All 10 existing assets passed SHA-256 readback verification before cutover.
- Send CMS image uploads directly to Neon instead of choosing between Drive and database storage.
- Show the newest Journey event first.
- Remove Google Drive media setup and OAuth requirements; Google OAuth remains for CMS sign-in.
