"use client";
import { useMemo, useState } from "react";
import { runCrisis, SAMPLE } from "@/lib/engine";

const inr = (n: number) => "INR " + n.toLocaleString("en-IN");

export default function Home() {
  const [text, setText] = useState(JSON.stringify(SAMPLE, null, 2));
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(() => runCrisis(SAMPLE));
  const [input, setInput] = useState<any>(SAMPLE);

  const run = () => {
    try {
      const parsed = JSON.parse(text);
      setInput(parsed); setResult(runCrisis(parsed)); setError("");
    } catch (e: any) { setError(String(e?.message ?? e)); }
  };

  const names = useMemo(() => new Map((input.events ?? []).map((e: any) => [String(e.id), e.name ?? e.id])), [input]);
  const slots = input.slots ?? [];
  const before = result?.revisions?.[0];
  const after = result;

  const ScheduleTable = ({ plan, title }: { plan: any; title: string }) => (
    <div className="card"><h2 style={{ marginTop: 0 }}>{title}</h2>
      <table><thead><tr><th>Event</th><th>Slot</th><th>Room</th><th>Staff</th><th>Status</th><th>Cost</th></tr></thead>
        <tbody>{plan.schedule.map((a: any) => (
          <tr key={a.event_id}><td><b>{names.get(a.event_id) ?? a.event_id}</b><div className="muted">{a.event_id}</div></td>
            <td>{a.slot ?? "—"}</td><td>{a.room ?? "—"}</td><td>{a.staffing}</td>
            <td><span className={`pill ${a.status}`}>{a.status}</span></td><td>{inr(a.cost)}</td></tr>))}
        </tbody></table>
      <div className="stats">
        <div className="stat"><b>{inr(plan.total_spend)}</b><span>Total spend</span></div>
        <div className="stat"><b>{inr(plan.remaining_funds)}</b><span>Remaining of {inr(plan.budget)}</span></div>
        <div className="stat"><b>{plan.scheduled_count + plan.completed_count}</b><span>Events saved (scheduled + completed)</span></div>
        <div className="stat"><b>{plan.cancelled_count}</b><span>Cancelled</span></div>
        <div className="stat"><b>{plan.unassigned_volunteers}</b><span>Unassigned volunteers (peak slot)</span></div>
      </div>
    </div>
  );

  return (
    <main>
      <h1>🚨 Crisis Manager</h1>
      <p className="sub">Two venues close. A sponsor withdraws. How much of the festival can you save?
        A deterministic constraint solver replans a 5,000-attendee college festival after every update —
        respecting venue capacity, minimum staffing, time conflicts and the revised budget. Completed events stay fixed.
        API: <code>POST /api/crisis-manager</code></p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Festival + crisis updates (JSON)</h2>
        <textarea value={text} onChange={e => setText(e.target.value)} spellCheck={false} />
        {error && <p style={{ color: "#ff8fa0" }}>{error}</p>}
        <p><button onClick={run}>Replan the festival</button>{" "}
          <button style={{ background: "#2a2f4d" }} onClick={() => { setText(JSON.stringify(SAMPLE, null, 2)); setInput(SAMPLE); setResult(runCrisis(SAMPLE)); }}>Reset demo crisis</button></p>
        <p className="muted">Demo: budget drops 30% to INR 3.5 lakh, the 200-person workshop loses its room
          (replacements seat 120 and 220 — the solver must pick the 220 hall), then the Arena closes.</p>
      </div>

      {before && <ScheduleTable plan={before} title="Before — feasible starting plan" />}

      <div className="card"><h2 style={{ marginTop: 0 }}>After — schedule grid</h2>
        <div className="grid">
          {slots.map((s: any) => (
            <div className="slotbox" key={s.id}><h3>{s.label ?? s.id}</h3>
              {after.schedule.filter((a: any) => a.slot === s.id).map((a: any) => (
                <div className="ev" key={a.event_id}><b>{names.get(a.event_id) ?? a.event_id}</b>
                  <div className="muted">{a.room} · {a.staffing} volunteers · {inr(a.cost)} · {a.status}</div></div>
              ))}
              {!after.schedule.some((a: any) => a.slot === s.id) && <div className="muted">Nothing scheduled</div>}
            </div>
          ))}
        </div>
        {after.schedule.some((a: any) => a.status === "cancelled") && (
          <p className="muted">Cancelled: {after.schedule.filter((a: any) => a.status === "cancelled").map((a: any) => names.get(a.event_id) ?? a.event_id).join(", ")}</p>)}
      </div>

      <ScheduleTable plan={after} title="After — revised schedule & budget" />

      <div className="card"><h2 style={{ marginTop: 0 }}>What changed, and why</h2>
        {result.revisions.map((r: any) => (
          <div key={r.step}><h3>Step {r.step}: {r.update}</h3>
            <ul>{r.change_log.map((c: any, i: number) => (
              <li key={i}><b>{names.get(c.event_id) ?? c.event_id}</b> — {c.change}. <span className="muted">{c.reason}</span></li>))}
            </ul>
            <p className="muted">Spend {inr(r.total_spend)} · remaining {inr(r.remaining_funds)} · unassigned volunteers {r.unassigned_volunteers}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
