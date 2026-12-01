import { engine } from "@/lib/instance";

export const dynamic = "force-dynamic";

// Is it healthy? Failed sends, emails waiting for a retry, and today's AI use against its daily cap.
export async function GET() {
  return Response.json(await engine.health());
}
