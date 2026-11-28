import { engine } from "@/lib/instance";

export const dynamic = "force-dynamic";

// Every email the app has sent (or would send in dry-run). Any look at it also runs the timers, so due reminders go out even with no cron.
export async function GET() {
  await engine.tick();
  return Response.json(await engine.outbox());
}
