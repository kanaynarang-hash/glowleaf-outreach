# Glowleaf creator outreach

Upload an Excel of creators and invitations; the app emails each creator an offer, negotiates the fee by email within each creator's approved maximum, escalates exclusivity/reuse requests to the manager, and sends the manager one summary when every invitation is settled.

## How it decides
- The AI only **labels** a creator's reply (yes / asks a fee / no / unclear / opt-out / exclusivity-or-reuse). Plain code in `lib/negotiate.ts` makes every decision, so the max fee can never be exceeded, whatever a creator writes.
- Rules: standard fee offered first; any ask up to the max can be agreed; above the max, one counter at the max, then a polite no; a deal needs a clear yes to a specific fee; unclear reply gets one clarification then counts as no; no reply gets one reminder then `NO_RESPONSE`; opt-outs are never emailed again; exclusivity/reuse asks go to the manager as `ESCALATION [INV-004]`.

## Use it
- Page: upload the Excel (sample: `sample/Glowleaf_Sample.xlsx`), try creator replies, see every email sent.
- `POST /api/upload` - Excel as form field `file` (or raw body). Bad file: HTTP 400 with the problems, manager emailed, nothing sent to creators.
- `POST /api/inbound` - `{ "from", "subject": "Re: [INV-001] ...", "text" }` (a creator reply).
- `POST /api/tick` - sends due reminders / marks no response / sends the summary. Call it on a timer.
- `GET /api/outbox` - every email sent (or logged in dry-run).
- `GET /api/health` - failed sends, emails waiting to retry, AI calls today against the daily cap. `GET /api/log` - what the app decided and why.
- `POST /api/inbound` also takes an optional `message_id`; the same id twice is handled once.

## Run
```
npm install
npm test        # unit tests
npm run eval    # eval table with a pass/fail report card (add EVAL_LIVE=1 and the AI settings to test the AI model)
npm run dev
```
Settings are in `.env.example`.

Operating notes, kill switches and known limits: `docs/OPERATIONS.md`.
