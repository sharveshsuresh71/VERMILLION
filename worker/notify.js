// Notification outbox. Messages never include the values being submitted: they point people to the inbox.
// Channels: Slack incoming webhook (SLACK_WEBHOOK_URL) and email through Resend (RESEND_API_KEY + NOTIFY_EMAIL_TO).
// Test-only: NOTIFY_ALLOW_LOCAL=1 lets a local webhook receive messages.
const APP_URL = () => process.env.APP_URL || "";
const MAX_ATTEMPTS = 5;

export function inboxLink() { return `${APP_URL()}/inbox`; }

async function sendSlack(text, fetchImpl) {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return;
  const res = await fetchImpl(url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }), redirect: "manual", signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`slack ${res.status}`);
}

async function sendEmail(subject, text, fetchImpl) {
  if (!process.env.RESEND_API_KEY || !process.env.NOTIFY_EMAIL_TO) return;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.NOTIFY_EMAIL_FROM || "Vermilion <onboarding@resend.dev>", to: [process.env.NOTIFY_EMAIL_TO], subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`email ${res.status}`);
}

// Delivers one outbox row across every configured channel. Throws if any channel fails (retried later).
export async function deliver(row, fetchImpl = fetch) {
  const text = `${row.message}\nReview: ${inboxLink()}`;
  await sendSlack(text, fetchImpl);
  await sendEmail(`Vermilion: ${row.kind.replace(/_/g, " ")}`, text, fetchImpl);
}

// Claims pending rows (locked, so two workers never send the same message) and delivers them.
export async function dispatchPending(pool, fetchImpl = fetch, limit = 20) {
  const client = await pool.connect();
  let sent = 0;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT * FROM notifications WHERE sent_at IS NULL AND attempts < $1 ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`,
      [MAX_ATTEMPTS, limit]);
    for (const row of rows) {
      try {
        await deliver(row, fetchImpl);
        await client.query(`UPDATE notifications SET sent_at = now(), attempts = attempts + 1 WHERE id = $1`, [row.id]);
        sent++;
      } catch (e) {
        await client.query(`UPDATE notifications SET attempts = attempts + 1, last_error = $2 WHERE id = $1`, [row.id, e.message.slice(0, 300)]);
      }
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return sent;
}
