import { engine } from "@/lib/instance";

export async function POST(req: Request) {
  let buf: Buffer | null = null;
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const f = (await req.formData()).get("file");
    if (f instanceof File) buf = Buffer.from(await f.arrayBuffer());
  } else buf = Buffer.from(await req.arrayBuffer());
  if (!buf || buf.length === 0) return Response.json({ ok: false, errors: ["No file uploaded. Send the Excel file as the form field \"file\"."] }, { status: 400 });
  const r = await engine.processUpload(buf);
  return Response.json(r, { status: r.ok ? 200 : 400 });
}
