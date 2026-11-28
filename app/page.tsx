"use client";
import { useState } from "react";

export default function Home() {
  const [result, setResult] = useState<{ ok: boolean; errors?: string[]; invites?: number } | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/upload", { method: "POST", body: new FormData(e.currentTarget) });
    setResult(await res.json());
    setBusy(false);
  }

  return (
    <main>
      <h1>Glowleaf creator outreach</h1>
      <p>Upload the campaign Excel (sheets: Creators and Invitations). Each creator is emailed an offer, replies are handled automatically, and the manager gets one summary when every creator is settled.</p>
      <form onSubmit={upload}>
        <input type="file" name="file" accept=".xlsx" required />{" "}
        <button disabled={busy}>{busy ? "Sending..." : "Start outreach"}</button>
      </form>
      {result?.ok && <p>Started. {result.invites} invitations sent. You will get one summary email when all are settled.</p>}
      {result && !result.ok && (
        <div>
          <p><b>Nothing was sent.</b> Please fix these problems and upload again:</p>
          <ul>{result.errors?.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
    </main>
  );
}
