# Operating notes (from the AI course: outcome, kill criteria, owner, drift)

**Outcome:** every creator invitation ends in a clear result (CONFIRMED, DECLINED, NO_RESPONSE or ESCALATED) with the fee never above that creator's approved maximum, and the manager gets one summary. Time saved is not the outcome.
**Baseline:** not measured. The brief gives no numbers for the manual process (hours per campaign, share of deals closed within the maximum). Glowleaf must record these before judging the app against them.
**What to watch (all visible on the page under "Status" and at `GET /api/health`, `GET /api/log`):**
- invitations still waiting, emails waiting to retry, emails that failed after 3 tries
- AI replies read today against the daily cap, and how often the AI failed and the plain rules took over
- `npm run eval` report card: any critical case failing means stop and fix before the next release.

## Kill switches (what the app does by itself)
- AI daily cap (`LLM_DAILY_CALLS`, default 300): beyond it replies are read by the plain-word rules. Nothing stops; the AI is simply not called. The AI only labels a reply; the rules in `lib/negotiate.ts` decide, so the fee can never go above the maximum.
- A failed email is retried after 30 s, then 60 s; after 3 tries in all it is listed as failed (not retried forever).
- Opt-outs and exclusivity/reuse asks are decided by plain rules before the AI sees the reply.
- Manual stop: remove `LLM_API_KEY` from the Vercel env (plain rules only) or `RESEND_API_KEY` (emails only logged).

## Owner and when to act
The owner is whoever runs the Vercel project. Act when: failed emails > 0, the AI cap is reached, or `npm run eval` shows a critical failure. Check the Resend dashboard for failed sends and the decision log for the reason a reply was handled as it was.

## Data kept
Creator names, emails, invitations and logged emails are deleted 30 days after upload (the course's DPDP rule). The opt-out list is kept so nobody who opted out is emailed again. The decision log holds invite IDs only.

## Known limits (on purpose)
- No login or roles: the marker must open the app without one. Anyone with the link can upload, reply or read the outbox. Add a login and roles before real use.
- Local database tests use the same Neon project as the live app (own temporary table; see HANDOFF). Use a separate Neon branch for development before real use.
- One reminder, then no response (as the brief says). Unclear twice counts as a no.
- The AI model and the email service are bought (OpenRouter, Resend), not built: only the rules and the reply handling are ours.
