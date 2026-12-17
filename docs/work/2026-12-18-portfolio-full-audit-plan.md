# Portfolio Studio Full Audit and Release Plan

Status: Local implementation, evidence review, responsive/accessibility review, and local content updates are complete. Production migration/content update, merge, deployment, live verification, and old deployment cleanup remain. This plan supersedes the September 2026 product-audit release exclusion because the owner has since explicitly requested merge and Vercel deployment.

## Scope and safety

- Work on `audit/portfolio-full-audit`, based on current `main`; preserve all pre-existing work.
- Use the `.env.local` Neon branch for local verification and local content updates. Confirm its host differs from the release database before any database action; never point UI tests at production.
- Review exact before/after content and keep a rollback snapshot before updating the production rows. Do not invent or transfer claims between projects.
- Keep the existing latest-first Journey behavior; verify it on the public Timeline and admin Journey screens.
- Deploy only after local verification and merge to the configured production branch. Remove superseded deployments only after health and deployed SHA are confirmed.

## Evidence-backed work

| Priority | Finding | Evidence | Minimal complete action | Status |
| --- | --- | --- | --- | --- |
| P0 | Refinement accepts any nonempty text; source numbers and URLs are only prompt instructions. | `lib/portfolio-safety.ts` and adversarial unit tests. | Compare source numeric tokens and Markdown/raw link targets; retry once with a focused correction and fail safely so the editor retains its original. | Implemented; 16 focused tests pass |
| P0 | Several public project metrics are unsupported or inconsistent with the available resume/CV. | Local Neon rows vs current resume: Freshdesk has unsupported 200K+/228K+, and `$37K` was misattributed; Resume Matcher has unsupported 61+ endpoints; AskMax has 5/23/167+; Wind Speed says exactly 30% and team size 6. Resume confirms Freshdesk 90K+, 30% lower resolution, 20% faster turnaround, and Resume Matcher +50% parsing accuracy, +25% match quality across 6,200+ resumes, under 10 seconds. | Remove/replace unsupported metrics; change Wind Speed to “nearly 30%” and remove team-size claim. Apply locally with private before/after snapshots; production remains gated on exact row recheck. | Local Neon updated and read back; production pending |
| P0 | Journey copy contains spelling errors, protected preview links, and unsupported completion/recommendation claims. | Local DB, current resume/CV, and production Neon media inventory. A Protowiz invitation letter is stored in Neon; it proves an invitation, not internship completion. Cognitut evidence describes tutoring Q&A, not book recommendations. | Fix grammar, use canonical relative project routes, describe the Protowiz letter accurately as an invitation, and describe Cognitut as a Q&A study chatbot. Keep the verified Neon media asset. | Local Neon text/media updated and read back; production pending |
| P1 | Content Health flags disclosed lack of a repo/demo as an actionable warning. | `scanContentHealth()` and Explorer disclose this limitation already. | Removed the false-urgency warning and added a regression test. | Implemented; unit test passes |
| P1 | The collapsed Content Health summary hides its native marker and has no visible expand cue. | `components/content-health-panel.tsx`. | Add visible “Review details” text and chevron; retain native `<details>` keyboard behavior. | Implemented |
| P1 | A dashboard detail page presents an empty area as “Interactive embed ready.” | `/dashboard/retrieval-drift-monitor` has no image or embed. | Use a compact “No dashboard preview is published yet” state and no empty 420px box. | Implemented; browser check added |
| P1 | A route test uses the obsolete project slug. | Git history confirms `dynamic-resume-matcher` shipped before current `ai-resume-matcher-platform`. | Update test/fallback to canonical slug and permanently redirect the old path. | Implemented; browser check added |
| P1 | Resume-backed AI skills are absent and new proficiency/priority values had no calibration evidence. | Current resume explicitly lists Llama-Index/Hugging Face and a chatbot with observability, traceability, and logging. The current admin UI uses these numeric values as AI context, so guessing them could skew recommendations. | Add LlamaIndex, Hugging Face, and AI Observability with `level` and `weight` unset; make both optional in the editor and omit uncalibrated numbers from AI context. | Local Neon schema/data updated; production pending |
| P1 | Provider priority reorder can partially fail and still announce success. | `components/ai-provider-settings.tsx` previously ignored failed updates. | Stop at first failed request, reload persisted state, retain a clear failure message, and add a mocked-failure browser check. | Implemented; browser check added |
| P1 | Cognitut media and internship evidence should use durable portfolio storage and be described accurately. | Existing Neon media rows were read and SHA-256 checked; the Protowiz letter shows an invitation, not completed work. | Copy the two existing media assets into local Neon, reference the Cognitut architecture image and invitation from stable `/api/media` routes, and describe the evidence narrowly. | Local rows and content verified; production rows already contain the same media IDs |
| P2 | Content Health also identifies missing certification proof. | Local scanner output; no additional owner-provided certificate file was found. | Keep the existing evidence limitation visible; do not create or infer certificates. | Reviewed; no content change |

## Implementation and release gates

1. Complete route, editing, AI/content and code-debt reviews; preserve screenshot and route evidence in `/tmp` only. UI/UX, editing-flow, AI-safety, and code-debt reviewers completed their reviews; headed desktop/mobile captures were inspected after fixes.
2. Add the focused unit/browser assertions before changing behavior, following A Team TDD guidance.
3. Apply minimal code fixes and local content patch with before/after/rollback artifacts; local Neon was updated and verified. Inspect the rendered output in a headed browser at desktop and mobile widths.
4. Run typecheck, lint, unit tests, Prisma validation, production build, authenticated admin/API Playwright suite, and responsive/accessibility route suite. Results: build/typecheck/lint/Prisma validation and 114 unit tests pass; the 201-case UI matrix passed 194 cases and two were intentionally skipped. The three legacy-route failures came from the build started before the routing-layer fix; the isolated refinement timeout was stabilized with an explicit controlled-value wait. All six affected mobile/desktop/ultrawide cases pass against the rebuilt app.
5. Specialist UI/UX, editing, AI-safety, and code-debt reviews found no remaining material issue after fixes.
6. Re-read production branch/row identities and exact content diff, apply the reviewed content patch, and read rows back for equality. Never reuse the stale 2026-12-17 content patch, which removed supported skill rows and omitted metric corrections.
7. Push the branch, merge to `main`, verify the Vercel production branch and deployed SHA/routes, then remove superseded deployments only after the new production deployment is healthy.

## Deferred unless evidence changes

- Replacing calibrated `level`/`weight` values with guessed scores or changing public skill proficiency claims.
- Adding AI Agents, MCP, LangGraph, LLMOps, cloud, Docker or CI/CD skills from market demand alone; current resume/project evidence does not establish those claims.
- Adding a numeric proficiency or AI weight for new skills until the owner calibrates those signals.
- Rewriting content that is already concise and supported.
- Removing unrelated code; the fresh debt review found no safe additional deletion after the existing `MotionPanel` cleanup.

## Database history note

The local Neon database has existing Prisma migration-history drift: an older migration is recorded in the database but absent from this checkout, and several schema-synced migrations are not marked applied. Check production migration history separately before release. For the nullable-skill-field change, use the already authorized Prisma schema sync only after reviewing its exact no-drop diff; do not run `migrate deploy` until the target branch's migration history is reconciled.
