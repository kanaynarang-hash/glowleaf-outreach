import { engine } from "@/lib/instance";

export const dynamic = "force-dynamic";

// Every email the app has sent (or would send in dry-run), so the demo and any checker can see them.
export async function GET() {
  return Response.json(await engine.outbox());
}
