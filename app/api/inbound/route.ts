import { engine } from "@/lib/instance";

// Body: { "from": "creator@email", "subject": "Re: [INV-001] ...", "text": "their reply", "message_id": optional }
// The same message_id twice is handled once.
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b.from !== "string" || typeof b.subject !== "string" || typeof b.text !== "string")
    return Response.json({ ok: false, error: "Send JSON with from, subject and text." }, { status: 400 });
  await engine.tick(); // run any overdue timers first
  return Response.json({ ok: true, ...(await engine.handleReply({ from: b.from, subject: b.subject, text: b.text, messageId: typeof b.message_id === "string" ? b.message_id : undefined })) });
}
