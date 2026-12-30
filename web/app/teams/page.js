import { pool } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import TeamAdmin from "./admin";
export const dynamic = "force-dynamic";

// Teams and members. Admins manage; everyone else sees their own teams.
export default async function Teams() {
  const user = await requirePageUser();
  const { rows: teams } = await pool.query(`SELECT id, name FROM teams ORDER BY name`);
  const { rows: members } = await pool.query(`SELECT tm.team_id, u.email FROM team_members tm JOIN users u ON u.id = tm.user_id`);
  const visible = user.role === "admin" ? teams : teams.filter(t => members.some(m => m.team_id === t.id && m.email === user.email));
  return (
    <main>
      <p className="eyebrow">Workspaces</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>TEAMS</h1>
      {visible.map(t => (
        <section className="card" key={t.id} style={{ marginTop: 16 }}>
          <h2>{t.name}</h2>
          <ul className="list">
            {members.filter(m => m.team_id === t.id).map(m => <li key={m.email}><span>{m.email}</span></li>)}
          </ul>
        </section>
      ))}
      {user.role === "admin" && <TeamAdmin teams={teams} />}
    </main>
  );
}
