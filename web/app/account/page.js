import { requirePageUser } from "@/lib/page-auth";
import TokenForm from "./token";
export const dynamic = "force-dynamic";

export default async function Account() {
  const user = await requirePageUser();
  return (
    <main>
      <p className="eyebrow">{user.email}</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>ACCOUNT</h1>
      <section className="card" style={{ marginTop: 24 }}>
        <h2>Recorder token</h2>
        <p className="help">Paste this into the Vermilion recorder extension. It is shown once. Revoke it here if a device is lost.</p>
        <TokenForm />
      </section>
    </main>
  );
}
