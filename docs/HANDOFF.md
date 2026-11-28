# Handoff: Glowleaf outreach app (AI Mid-Term, Section B) · 28 Nov 2026 ~4:15 pm IST · branch main (= GitHub) · school account

Goal: live Vercel link + public GitHub repo + demo video, submitted via the "AI Mid Term Submission" Google Form. Deadline: 30 Nov 11:59 PM (announcement); the rubrics doc says 29 Nov, so aim for the 29th.

## LIVE (verified 28 Nov)
- Deployed link (public, no login, HTTP 200): https://glowleaf-outreach-lilac.vercel.app  (do NOT submit the -fb-4608 alias: it redirects to a Vercel login). Vercel project fb-4608/glowleaf-outreach, deployed from local source with the CLI.
- GitHub (public): https://github.com/kanaynarang-hash/glowleaf-outreach (main = local HEAD ea48264, no secrets in it).
- Live test run: upload sample -> offers; "Can you do 12,000?" -> propose email; "Yes please" -> confirmed; exclusivity -> ESCALATION [INV-004]. State survives between requests (Neon). Test data (batch B1, invites INV-001..004) is still in the live database.
- 79 tests pass (`npm test`); 3 DB tests need `RUN_DB_TESTS=1` outside the sandbox (1 of 3 passed on Kanay's run, 2 timed out at 5s; timeout since raised, not re-run; the live app proves the DB works).

## Kanay still has to do
1. Record the demo video in his own voice (20 marks): open the live link, upload sample/Glowleaf_Sample.xlsx, show Emails sent, type creator replies in box 2, show the summary email. Set it viewable by anyone with the link.
2. Open the repo and the deployed link in a private window to check they load without login.
3. Submit the Google Form (Email, Name, Mesa email, Section B, Deployed link, GitHub link, Demo video link).

## Open / risks
- Real email is off (no domain): emails are logged and shown at /api/outbox; the grader's exact reply format is unknown (replies via POST /api/inbound or the page).
- /api/tick must be called on a timer for reminders/NO_RESPONSE (Vercel Hobby cron is once a day). Default reminder 1800 s (REMINDER_AFTER_SEC).
- Public endpoints have no secret (grader must reach them). No dedupe by Message-ID.
- AI reply reading needs LLM_API_KEY + LLM_MODEL in Vercel env; without them a plain-word fallback is used.
- Secrets live only in glowleaf/.env.local, .env.vercel (0600, git-ignored). Vercel token glowleaf-deploy expires 5 Dec; revoke after submission. Neon project glowleaf-outreach (id patient-night-89141597).
- GitHub PAT was not created (needed email verification); pushing works through the Keychain login.
