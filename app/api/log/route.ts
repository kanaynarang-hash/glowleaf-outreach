import { engine } from "@/lib/instance";

export const dynamic = "force-dynamic";

// What the app decided and why (newest last).
export async function GET() {
  return Response.json(await engine.log());
}
