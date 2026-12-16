# Portfolio Platform

Reusable personal portfolio and evidence hub with JD-derived recruiter matching and an authenticated CMS.

## Stack

- Next.js App Router, React, TypeScript
- Tailwind CSS design tokens with light/dark mode
- Framer Motion for restrained entrance transitions
- Prisma + PostgreSQL for dynamic content models
- Google OAuth for admin CMS sign-in
- Vercel-ready deployment shape
- Neon PostgreSQL stores portfolio media and metadata together

## Local Setup

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run prisma:generate
npm.cmd run dev
```

For database-backed publishing, set `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `ADMIN_EMAIL`, and `GOOGLE_AUTH_CLIENT_ID` / `GOOGLE_AUTH_CLIENT_SECRET` for admin sign-in, then run:

```powershell
npm.cmd run prisma:push
npm.cmd run prisma:seed
```

For local schema testing, set `LOCAL_DATABASE_URL` to a loopback PostgreSQL URL and use `npm run prisma:push:local`. It refuses remote hosts; use the regular `prisma:push` command only when you deliberately intend to change the configured deployment database.

Images uploaded from the CMS are stored as binary data in Neon and served through
stable `/api/media/[id]` URLs. Documents and resumes use the same database through
`/api/files/[id]`. Database uploads are limited to 4 MB per file to stay within
the Vercel request limit; the browser optimizes supported images before upload.
Existing Drive media must be copied and byte-verified in the production Neon
database before the final storage cutover. Supported CMS images are optimized in
the browser before upload; files larger than 4 MB are rejected by the app.

## Content Safety

`Data/` is private source context only. Public examples are generic abstractions of AI engineering patterns and must not copy proprietary architecture, client names, sensitive metrics, private documents, or company IP.

## Validation

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

## CMS Coverage

The authenticated admin studio supports:

- Projects
- Case studies
- Experiments
- Blogs
- Dashboards and gallery entries
- Skills
- Certifications
- Timeline events
- Site owner identity, contact details, hero copy, page introductions, and SEO metadata
- Resume/CV documents and project repository/demo links

Public pages read from Prisma when `DATABASE_URL` is configured and fall back to portfolio-safe seed content for local preview.

## Rebrand A Fork

1. Configure a new PostgreSQL database and unique `NEXTAUTH_SECRET`.
2. Set `ADMIN_EMAIL` to the Google account allowed to manage the CMS and configure Google OAuth credentials.
3. Run `npm.cmd run prisma:push` and `npm.cmd run prisma:seed`.
4. Sign in from the header account icon or `/admin/login`.
5. Update **Site Profile** first. This drives the visible owner name, role, contact details, metadata, manifest, assistant identity, Job-Fit wording, CV heading, and AI-readable feeds.
6. Replace projects, timeline records, skills, certifications, documents, writing, case studies, experiments, and dashboards through the studio.
7. Upload the new portrait and resume/CV documents before publishing.
8. Upload portfolio images and documents through the CMS; they are stored in
   Neon and served from the app's media routes.

Authenticated users can enable edit mode from public pages. Hero fields edit in context; projects, skills, and timeline records expose contextual edit links that open the existing studio with the correct record selected.
