import { runCrisis, normalize, applyUpdate, solve, validate, SAMPLE } from "../lib/engine";

let pass = 0, fail = 0;
const check = (name: string, cond: boolean, extra = "") => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
};
const validFinal = (input: any) => {
  const { state, updates } = normalize(input);
  let cur = state, plan = solve(cur);
  for (const u of updates) { cur = applyUpdate(cur, u).state; plan = solve(cur, plan.schedule); }
  return { errs: validate(cur, plan), plan, state: cur };
};
const byId = (r: any, id: string) => r.schedule.find((a: any) => a.event_id === id);

// 1. Demo case: budget -30% to 3.5L, workshop (200) loses room -> 220 hall, not 120.
{
  const r = runCrisis(SAMPLE);
  const e2 = byId(r, "E2");
  check("demo: workshop moved to 220-seat hall", e2.status === "scheduled" && e2.room === "Room220", JSON.stringify(e2));
  check("demo: within INR 3.5 lakh", r.total_spend <= 350000 && r.remaining_funds === 350000 - r.total_spend, `${r.total_spend}`);
  check("demo: completed keynote fixed", byId(r, "E1").status === "completed" && byId(r, "E1").room === "MainStage");
  check("demo: must-keep closing saved", byId(r, "E8").status === "scheduled");
  check("demo: arena event cancelled (no feasible room)", byId(r, "E6").status === "cancelled");
  check("demo: revision after each update", r.revisions.length === 1 + SAMPLE.updates.length);
  check("demo: change log explains moves/cancels", r.change_log.length > 0 && r.change_log.every((c: any) => c.reason.length > 10));
  check("demo: plan valid", validFinal(SAMPLE).errs.length === 0, validFinal(SAMPLE).errs.join(";"));
}

// 2. Tight budget: keep high priority, drop low priority.
{
  const input = { volunteers: 50, budget_inr: 100000,
    slots: [{ id: "S1" }, { id: "S2" }],
    venues: [{ id: "V1", capacity: 500, cost_per_slot: 0 }],
    events: [
      { id: "HI", expected_attendance: 400, priority: 10, cost: 90000, min_volunteers: 5, slot: "S1", venue: "V1" },
      { id: "LO", expected_attendance: 100, priority: 2, cost: 90000, min_volunteers: 5, slot: "S2", venue: "V1" },
    ], updates: [] };
  const r = runCrisis(input);
  check("tight budget: high priority kept, low dropped", byId(r, "HI").status === "scheduled" && byId(r, "LO").status === "cancelled" && r.total_spend <= 100000);
  check("tight budget: valid", validFinal(input).errs.length === 0);
}

// 3. Venue closure forces a move to another slot/room.
{
  const input = { volunteers: 50, budget_inr: 500000,
    slots: [{ id: "S1" }, { id: "S2" }],
    venues: [{ id: "A", capacity: 300, cost_per_slot: 5000 }, { id: "B", capacity: 300, cost_per_slot: 5000 }],
    events: [{ id: "E1", expected_attendance: 250, priority: 8, cost: 10000, min_volunteers: 4, slot: "S1", venue: "A" }],
    updates: [{ type: "venue_closed", venue_id: "A" }] };
  const r = runCrisis(input);
  check("closure: event moved to B", byId(r, "E1").status === "scheduled" && byId(r, "E1").room === "B");
  check("closure: valid", validFinal(input).errs.length === 0);
}

// 4. Speaker cancels; completed event untouched by later budget cut.
{
  const input = { volunteers: 50, budget_inr: 500000,
    slots: [{ id: "S1" }, { id: "S2" }],
    venues: [{ id: "A", capacity: 500, cost_per_slot: 10000 }],
    events: [
      { id: "DONE", expected_attendance: 400, priority: 9, cost: 200000, min_volunteers: 10, slot: "S1", venue: "A", status: "completed" },
      { id: "TALK", expected_attendance: 300, priority: 9, cost: 50000, min_volunteers: 5, slot: "S2", venue: "A" },
      { id: "GIG", expected_attendance: 300, priority: 7, cost: 50000, min_volunteers: 5, slot: "S2", venue: "A" },
    ],
    updates: [{ type: "speaker_cancels", event_id: "TALK" }, { type: "budget_cut", percent_drop: 40 }] };
  const r = runCrisis(input);
  check("speaker cancel honoured", byId(r, "TALK").status === "cancelled");
  check("completed fixed despite budget cut", byId(r, "DONE").status === "completed" && byId(r, "DONE").slot === "S1");
  check("remaining event fits halved budget", byId(r, "GIG").status === "scheduled" && r.total_spend <= 300000, `${r.total_spend}`);
  check("speaker/budget: valid", validFinal(input).errs.length === 0, validFinal(input).errs.join(";"));
}

// 5. Capacity crunch: 200 people never squeezed into 120 seats.
{
  const input = { volunteers: 50, budget_inr: 500000,
    slots: [{ id: "S1" }],
    venues: [{ id: "Small", capacity: 120, cost_per_slot: 1000 }],
    events: [{ id: "W", expected_attendance: 200, priority: 10, cost: 1000, min_volunteers: 2, slot: "S1", venue: "Small" }],
    updates: [] };
  const r = runCrisis(input);
  check("capacity crunch: cancelled rather than infeasible", byId(r, "W").status === "cancelled");
  check("capacity crunch: valid", validFinal(input).errs.length === 0);
}

// 6. Staffing crunch: two events same slot need more volunteers than exist.
{
  const input = { volunteers: 10, budget_inr: 500000,
    slots: [{ id: "S1" }, { id: "S2" }],
    venues: [{ id: "A", capacity: 500, cost_per_slot: 0 }, { id: "B", capacity: 500, cost_per_slot: 0 }],
    events: [
      { id: "X", expected_attendance: 300, priority: 9, cost: 10000, min_volunteers: 8, slot: "S1", venue: "A" },
      { id: "Y", expected_attendance: 300, priority: 8, cost: 10000, min_volunteers: 8, slot: "S1", venue: "B" },
    ], updates: [] };
  const r = runCrisis(input);
  check("staffing: both saved by separating slots", byId(r, "X").status === "scheduled" && byId(r, "Y").status === "scheduled" && byId(r, "X").slot !== byId(r, "Y").slot, JSON.stringify(r.schedule));
  check("staffing: valid", validFinal(input).errs.length === 0);
}

// 7. Infeasible edge: budget below completed spend — still valid best-effort output.
{
  const input = { volunteers: 50, budget_inr: 500000,
    slots: [{ id: "S1" }, { id: "S2" }],
    venues: [{ id: "A", capacity: 500, cost_per_slot: 0 }],
    events: [
      { id: "DONE", expected_attendance: 400, priority: 9, cost: 400000, min_volunteers: 5, slot: "S1", venue: "A", status: "completed" },
      { id: "NEXT", expected_attendance: 300, priority: 9, cost: 50000, min_volunteers: 5, slot: "S2", venue: "A" },
    ],
    updates: [{ type: "budget_change", new_budget: 300000 }] };
  const r = runCrisis(input);
  check("infeasible edge: upcoming cancelled, completed kept", byId(r, "NEXT").status === "cancelled" && byId(r, "DONE").status === "completed");
  check("infeasible edge: totals consistent", r.total_spend === 400000 && r.remaining_funds === -100000);
  check("infeasible edge: valid", validFinal(input).errs.length === 0, validFinal(input).errs.join(";"));
}

// 8. Scale sanity: 30 events / 10 venues / 50 volunteers, two closures + sponsor withdrawal.
{
  const venues = Array.from({ length: 10 }, (_, i) => ({ id: `V${i + 1}`, capacity: 150 + i * 200, cost_per_slot: 3000 + i * 2000 }));
  const slots = Array.from({ length: 6 }, (_, i) => ({ id: `S${i + 1}` }));
  const events = Array.from({ length: 30 }, (_, i) => ({
    id: `E${i + 1}`, expected_attendance: 100 + (i * 137) % 1400, priority: 1 + (i * 7) % 10,
    cost: 4000 + (i * 1733) % 15000, min_volunteers: 2 + (i % 8),
    slot: `S${1 + i % 6}`, venue: `V${1 + i % 10}`,
  }));
  const input = { attendees: 5000, volunteers: 50, budget_inr: 500000, slots, venues, events,
    updates: [{ type: "venue_closed", venue_id: "V9" }, { type: "venue_closed", venue_id: "V10" }, { type: "sponsor_withdraws", amount: 150000 }] };
  const t0 = Date.now();
  const r = runCrisis(input);
  const ms = Date.now() - t0;
  check("scale: valid plan", validFinal(input).errs.length === 0, validFinal(input).errs.join(";"));
  check("scale: within revised budget", r.total_spend <= 350000, `${r.total_spend}`);
  check("scale: saves a majority of events", r.scheduled_count >= 15, `${r.scheduled_count}/30`);
  check("scale: fast enough", ms < 10000, `${ms}ms`);
  console.log(`  scale: ${r.scheduled_count}/30 scheduled, spend ${r.total_spend}, ${ms}ms`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
