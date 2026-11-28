import { engine } from "@/lib/instance";

// Call on a timer: sends due reminders, marks silent creators, and sends the summary when everything is settled.
async function run() {
  await engine.tick();
  return Response.json({ ok: true });
}
export { run as GET, run as POST };
