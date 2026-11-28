# Handoff: Glowleaf outreach app (AI Mid-Term, Section B) · 28 Nov 2026 ~3:35 pm IST · branch master (local git, no remote yet) · school account

Goal: web app on Vercel + public GitHub repo + demo video, submitted via the "AI Mid Term Submission" Google Form. Deadline: 30 Nov 11:59 PM (announcement); the rubrics doc says 29 Nov, so aim for the 29th. Brief: Drive folder "Section B" (Glowleaf PDF + Glowleaf_Input_Template.xlsx).

## Done and tested (79 tests pass, +3 DB tests skipped, `npm test`; `next build` passes; full flow checked locally with curl)
- lib/validate.ts: Excel checks (missing sheet/column, unknown creator, no creator email, no manager email, fee problems, duplicate IDs). A bad file emails the manager and sends nothing to creators.
- lib/negotiate.ts: pure rules (max fee never exceeded, one counter, one clarification, one reminder, opt-out, escalation).
- lib/engine.ts: upload, replies, timers (tick), exactly one summary per manager per batch.
- lib/emails.ts, classify.ts (AI via LLM_API_KEY + LLM_MODEL, else regex fallback), mailer.ts (Resend via RESEND_API_KEY + MAIL_FROM, else dry-run log).
- API: GET /api/outbox, POST /api/upload (form field "file"), POST /api/inbound {from,subject,text}, GET/POST /api/tick. Page: upload form.
- sample/Glowleaf_Sample.xlsx for demos.

## Not done (next, in order)
1. Reviewer FAIL on 28 Nov was fixed test-first (negation, quoted numbers, opt-out on settled/other invites, send retries). Left open on purpose: public endpoints have no secret (the grader script must reach them); duplicate-webhook dedupe by Message-ID; `findEntry` falls back to a non-matching sender.
2. Durable state: DONE in code (lib/pgstore.ts, used when DATABASE_URL is set). Neon project "glowleaf-outreach" (id patient-night-89141597, AWS US East 2, free plan) created in the personal Neon account; DATABASE_URL is only in glowleaf/.env.local (0600, git-ignored). NOT VERIFIED: the sandbox cannot reach Postgres, so tests/pgstore.test.ts has not run. Check outside the sandbox: `cd glowleaf && RUN_DB_TESTS=1 npx vitest run tests/pgstore.test.ts`. At deploy, add DATABASE_URL to the Vercel project env.
3. Real email: Kanay has NO domain (28 Nov), so Resend inbound/own-domain sending is out. Default is dry-run + GET /api/outbox (every email the app sends) for the demo and any checker. Optional later: Gmail App Password via SMTP/IMAP (nodemailer/imapflow, as in his earlier sprinto-outreach app); his choice of which Gmail.
4. Timers: Vercel Hobby cron is once a day, so call /api/tick from QStash or an external cron; REMINDER_AFTER_SEC (default 1800) is the knob.
5. DECIDED without asking Shyamal (Kanay cannot ask him, 28 Nov): upload = Excel file (form field "file" or raw body); creator replies = real email via Resend webhook (to build) plus POST /api/inbound JSON. A creator who STATES a fee up to the max ("I'll do it for 12000") is confirmed at once; one who ASKS ("can you do 12000?") gets "reply yes to confirm" and is confirmed on their yes. Risk to mention in the demo: the grader's exact reply format is unknown.
6. GitHub public repo, Vercel deploy (no login wall), demo video in own voice, then submit the form. Kanay signs in, records and submits.

## Notes
- Unchecked: Ultron's QStash/plus-address claims (QStash delays checked in docs; plus-address not).
- Weekly usage was 92% at 3:30 pm (resets 1:30 am IST on 29 Nov; re-check with `get_usage`). Handoff rule fires at 95%.
- Replies go to an AI provider if LLM keys are set (creator reply text only).
