# Handoff: Glowleaf outreach app (AI Mid-Term, Section B) · 1 Dec 2026 · branch main · school account

Goal: live Vercel link + public GitHub repo + demo video via the "AI Mid Term Submission" Google Form. The announced deadline (30 Nov 11:59 PM) has PASSED; whether Kanay submitted is NOT known.

## Links
- Live (public, no login): https://glowleaf-outreach-lilac.vercel.app (do NOT submit the -fb-4608 alias: Vercel login). Vercel project fb-4608/glowleaf-outreach, Neon Postgres project patient-night-89141597.
- GitHub (public): https://github.com/kanaynarang-hash/glowleaf-outreach

## State
- 159 tests pass (`npm test`; 3 DB tests need `RUN_DB_TESTS=1` outside the sandbox: NOT run, so the pgStore change below is only proven live). `npm run eval` = eval table (33 cases, severity) with report card: offline 33/33, live AI 33/33 on two runs (`EVAL_LIVE=1`, `LLM_API_KEY`, `LLM_MODEL=google/gemini-3.5-flash-lite`, `NODE_USE_ENV_PROXY=1`).
- 1 Dec: after reading BOTH Granola docs in full (notes 123,795 chars; 7 transcripts 438,264 chars; 23 Oct, 5, 12, 24 Nov have no transcript in the doc; slide PDFs and the original Glowleaf brief not read) these were added test-first: capped retries with 30 s/60 s waits then "failed" (was: retry forever every 3 s); decision log (`GET /api/log`, "Why the app did that" card); `GET /api/health` + Status card; AI calls/tokens counted per day with a daily cap (`LLM_DAILY_CALLS`, default 300; 0 = AI off; over it the plain rules read replies); 30-day deletion of creator data (opt-out list kept); sheets found by their columns when not named Creators/Invitations; optional `message_id` on `/api/inbound` (same id handled once); AI sees no quoted mail, emails or long phone numbers; rules veto the AI on several fees/range/tax; plain reader fixed for "2 reels at 8000 each" and fees in words; page busy states.
- Full gap list and what was NOT changed (login/roles, separate dev DB, Portkey/LangFuse, fine-tuning, feedback loop): `docs/OPERATIONS.md` and the session notes folder (gap-list.md).
- DEPLOYED 1 Dec (Vercel prod, from this commit) and checked live: home 200; upload of the sample -> 4 offers; "Can you do 12,000?" -> propose, "Yes please" -> CONFIRMED, "12000 or 13000" -> asks again; the AI read all replies (3 calls, 555 tokens in); /api/log and /api/health correct. Live data then CLEARED (outbox `[]`, health all zeros). Clearing is done without the Neon console: Neon HTTPS SQL endpoint with the DATABASE_URL from `.env.local` sent as a header file (never as an argument); the Neon console needs Kanay's sign-in.
- Not checked live: duplicate `message_id`, retry/failed path with a real Resend failure, 30-day purge (unit tests only).
- Old live state lacks the new fields; `withDefaults` (lib/store.ts) fills them in.

## Decisions to keep
- The AI only labels a reply; `lib/negotiate.ts` decides (max fee can never be exceeded). Opt-out and exclusivity are decided by plain rules before the AI.
- Real emails only to Kanay's own Gmail (MAIL_ALLOW); others are logged. Sender onboarding@resend.dev. No domain use.
- No login, on purpose (the marker must open the app without one). Public endpoints have no secret.
- Commits use the noreply author; push with GIT_ASKPASS from `.env.github` (never in a command argument). Secrets only in git-ignored files `.env.local`, `.env.vercel`, `.env.resend`, `.env.github`, `.env.llm`.

## Open
- Revoke Vercel token glowleaf-deploy (expires 5 Dec) and rotate the Resend key glowleaf-outreach after the redeploy (old deployments held them); decide on the OpenRouter key (owner not verified).
- The marker's test-case template format is unknown: the Excel upload (Creators + Invitations) is our guess from the 28 Nov class notes. Ask Mihirr's team / the class channel for the template if not yet seen.
- Stale local servers on ports 3112-3114, 3200, 3201 (sandbox cannot kill them): quit via Activity Monitor or reboot.

## Parked
- Demo video (Kanay, 28 Nov). Do not raise unless he does.
- Google Form: Kanay submits it himself (Email, Name, Mesa email, Section B, Deployed link, GitHub link, Demo video link).
