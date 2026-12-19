// Crisis Manager engine — deterministic constraint solver.
// Maximises priority-weighted retained events subject to: venue capacity,
// venue/time conflicts, per-slot volunteer staffing, and the revised budget.
// Completed events are fixed; updates are applied in order, replanning after each.

export type Status = "scheduled" | "completed" | "cancelled";
export interface Venue { id: string; name: string; capacity: number; costPerSlot: number; closed: boolean; availableSlots?: string[] }
export interface Slot { id: string; label: string }
export interface FestEvent {
  id: string; name: string; attendance: number; priority: number; cost: number;
  minVolunteers: number; durationSlots: number; mustKeep: boolean;
  origSlot?: string; origVenue?: string; completed: boolean; speakerCancelled: boolean;
  allowedSlots?: string[];
}
export interface State { budget: number; volunteers: number; venues: Venue[]; slots: Slot[]; events: FestEvent[]; attendees?: number }
export interface Assignment { event_id: string; slot: string | null; room: string | null; staffing: number; status: Status; cost: number }
export interface Plan {
  schedule: Assignment[]; total_spend: number; remaining_funds: number; budget: number;
  unassigned_volunteers: number; scheduled_count: number; cancelled_count: number; completed_count: number;
  change_log: { event_id: string; change: string; reason: string }[];
}

const num = (v: any, d = 0): number => {
  if (typeof v === "number" && isFinite(v)) return v;
  if (typeof v === "string") { const n = parseFloat(v.replace(/[^0-9.\-]/g, "")); if (isFinite(n)) return n; }
  return d;
};
const str = (v: any, d = ""): string => (v == null ? d : String(v));
const pick = (o: any, keys: string[]) => { for (const k of keys) if (o?.[k] !== undefined) return o[k]; return undefined; };

export function normalize(input: any): { state: State; updates: any[]; caseId?: string } {
  const root = input?.case ?? input?.festival ?? input ?? {};
  const venuesRaw = pick(root, ["venues", "rooms"]) ?? [];
  const slotsRaw = pick(root, ["slots", "time_slots", "timeslots", "schedule_slots"]) ?? [];
  const eventsRaw = pick(root, ["events", "sessions"]) ?? [];
  const slots: Slot[] = (Array.isArray(slotsRaw) && slotsRaw.length ? slotsRaw : [{ id: "S1" }, { id: "S2" }, { id: "S3" }, { id: "S4" }])
    .map((s: any, i: number) => typeof s === "string" ? { id: s, label: s } : { id: str(pick(s, ["id", "slot_id", "name"]), `S${i + 1}`), label: str(pick(s, ["label", "time", "name", "start"]), str(pick(s, ["id", "slot_id"]), `S${i + 1}`)) });
  const venues: Venue[] = venuesRaw.map((v: any, i: number) => ({
    id: str(pick(v, ["id", "venue_id", "room_id", "name"]), `V${i + 1}`),
    name: str(pick(v, ["name", "label"]), str(pick(v, ["id", "venue_id"]), `V${i + 1}`)),
    capacity: num(pick(v, ["capacity", "seats", "seating"])),
    costPerSlot: num(pick(v, ["cost_per_slot", "cost", "rental_cost", "price", "operating_cost"])),
    closed: !!(pick(v, ["closed", "is_closed"]) ?? (str(pick(v, ["status"])).toLowerCase() === "closed")),
    availableSlots: pick(v, ["available_slots", "slots"])?.map?.(String),
  }));
  const events: FestEvent[] = eventsRaw.map((e: any, i: number) => {
    const status = str(pick(e, ["status", "state"])).toLowerCase();
    return {
      id: str(pick(e, ["id", "event_id", "name"]), `E${i + 1}`),
      name: str(pick(e, ["name", "title"]), str(pick(e, ["id", "event_id"]), `E${i + 1}`)),
      attendance: num(pick(e, ["expected_attendance", "attendance", "attendees", "audience", "capacity_needed", "seats_needed"])),
      priority: num(pick(e, ["priority", "value", "importance", "weight"]), 5),
      cost: num(pick(e, ["cost", "operating_cost", "price", "budget"])),
      minVolunteers: num(pick(e, ["min_volunteers", "volunteers_needed", "staff_required", "min_staff", "staffing", "volunteers"]), 0),
      durationSlots: Math.max(1, Math.round(num(pick(e, ["duration_slots", "duration", "slots_needed"]), 1))),
      mustKeep: !!(pick(e, ["must_keep", "mandatory", "required"]) ?? false),
      origSlot: pick(e, ["slot", "slot_id", "original_slot", "time_slot", "scheduled_slot"]) != null ? str(pick(e, ["slot", "slot_id", "original_slot", "time_slot", "scheduled_slot"])) : undefined,
      origVenue: pick(e, ["venue", "venue_id", "room", "room_id", "original_venue", "scheduled_venue"]) != null ? str(pick(e, ["venue", "venue_id", "room", "room_id", "original_venue", "scheduled_venue"])) : undefined,
      completed: status === "completed" || status === "done" || !!(pick(e, ["completed"]) ?? false),
      speakerCancelled: status === "cancelled" || status === "canceled",
      allowedSlots: pick(e, ["allowed_slots", "available_slots"])?.map?.(String),
    };
  });
  const volRaw = pick(root, ["volunteers", "volunteers_total", "total_volunteers", "volunteer_count"]);
  const volunteers = Array.isArray(volRaw) ? volRaw.length : num(volRaw, 50);
  const budget = num(pick(root, ["budget_inr", "budget", "remaining_budget", "available_budget", "funds"]), 500000);
  const updates = pick(root, ["updates", "disruptions", "changes"]) ?? input?.updates ?? [];
  return { state: { budget, volunteers, venues, slots, events, attendees: num(pick(root, ["attendees", "total_attendees"]), 5000) }, updates: Array.isArray(updates) ? updates : [], caseId: pick(root, ["case_id", "id"]) != null ? str(pick(root, ["case_id", "id"])) : undefined };
}

function clone(s: State): State { return JSON.parse(JSON.stringify(s)); }

export function applyUpdate(state: State, u: any): { state: State; description: string } {
  const s = clone(state);
  const type = str(pick(u, ["type", "kind", "event"])).toLowerCase();
  const venueIds: string[] = [].concat(pick(u, ["venue_ids", "venue_id", "room_id", "venue", "room"]) ?? []).map(String);
  const eventIds: string[] = [].concat(pick(u, ["event_ids", "event_id", "event"]) ?? []).map(String);
  let description = str(pick(u, ["description", "reason", "message"]), type || "update");
  if (/venue.*clos|clos.*venue|room.*clos/.test(type)) {
    s.venues.forEach(v => { if (venueIds.includes(v.id) || venueIds.includes(v.name)) v.closed = true; });
    description = `Venue closed: ${venueIds.join(", ")}`;
  } else if (/venue.*open|reopen/.test(type)) {
    s.venues.forEach(v => { if (venueIds.includes(v.id)) v.closed = false; });
    description = `Venue reopened: ${venueIds.join(", ")}`;
  } else if (/budget|sponsor|fund/.test(type)) {
    const nb = pick(u, ["new_budget", "budget_inr", "budget", "remaining_budget", "revised_budget"]);
    const pct = pick(u, ["percent_drop", "drop_percent", "reduction_percent", "percent"]);
    const delta = pick(u, ["delta", "change", "amount", "withdrawn", "cut"]);
    if (nb !== undefined) s.budget = num(nb);
    else if (pct !== undefined) s.budget = Math.round(s.budget * (1 - num(pct) / 100));
    else if (delta !== undefined) s.budget = Math.max(0, s.budget + (type.includes("withdraw") || type.includes("cut") ? -Math.abs(num(delta)) : num(delta)));
    description = `Budget revised to INR ${s.budget.toLocaleString("en-IN")}`;
  } else if (/speaker.*cancel|cancel.*event|event.*cancel/.test(type)) {
    s.events.forEach(e => { if (eventIds.includes(e.id) || eventIds.includes(e.name)) e.speakerCancelled = true; });
    description = `Speaker/event cancelled: ${eventIds.join(", ")}`;
  } else if (/volunteer|staff/.test(type)) {
    const nt = pick(u, ["new_total", "volunteers_total", "total", "volunteers"]);
    const delta = pick(u, ["delta", "change"]);
    if (nt !== undefined) s.volunteers = Array.isArray(nt) ? nt.length : num(nt);
    else if (delta !== undefined) s.volunteers = Math.max(0, s.volunteers + num(delta));
    description = `Volunteers revised to ${s.volunteers}`;
  } else if (/capacity/.test(type)) {
    s.venues.forEach(v => { if (venueIds.includes(v.id)) v.capacity = num(pick(u, ["capacity", "new_capacity"]), v.capacity); });
    description = `Capacity changed: ${venueIds.join(", ")}`;
  } else if (/cost/.test(type)) {
    s.events.forEach(e => { if (eventIds.includes(e.id)) e.cost = num(pick(u, ["cost", "new_cost"]), e.cost); });
    description = `Event cost changed: ${eventIds.join(", ")}`;
  } else if (venueIds.length && pick(u, ["closed"]) !== undefined) {
    s.venues.forEach(v => { if (venueIds.includes(v.id)) v.closed = !!u.closed; });
  }
  return { state: s, description };
}

interface Option { slotIdx: number; venue: Venue; cost: number; score: number }

function eventValue(e: FestEvent): number {
  // Priority dominates; attendance breaks ties at human scale. Must-keep is near-absolute.
  return (e.mustKeep ? 100000 : 0) + e.priority * 100 + Math.min(e.attendance, 5000) / 50;
}

export function solve(state: State, prev?: Assignment[], updateDesc = "Initial plan"): Plan {
  const slotIndex = new Map(state.slots.map((s, i) => [s.id, i]));
  const venueById = new Map(state.venues.map(v => [v.id, v]));
  const assignments = new Map<string, Assignment>();
  let fixedSpend = 0;
  const venueBusy = new Set<string>(); // venueId|slotIdx
  const staffUsed = new Array(state.slots.length).fill(0);

  // Completed events: fixed exactly as they were.
  for (const e of state.events.filter(e => e.completed)) {
    const v = e.origVenue ? venueById.get(e.origVenue) : undefined;
    const cost = e.cost + (v ? v.costPerSlot * e.durationSlots : 0);
    fixedSpend += cost;
    assignments.set(e.id, { event_id: e.id, slot: e.origSlot ?? null, room: e.origVenue ?? null, staffing: e.minVolunteers, status: "completed", cost });
    const si = e.origSlot != null ? slotIndex.get(e.origSlot) : undefined;
    if (si !== undefined && v) for (let d = 0; d < e.durationSlots && si + d < state.slots.length; d++) { venueBusy.add(`${v.id}|${si + d}`); staffUsed[si + d] += e.minVolunteers; }
  }
  for (const e of state.events.filter(e => e.speakerCancelled && !e.completed))
    assignments.set(e.id, { event_id: e.id, slot: null, room: null, staffing: 0, status: "cancelled", cost: 0 });

  const pending = state.events.filter(e => !e.completed && !e.speakerCancelled);
  const optionsFor = (e: FestEvent): Option[] => {
    const opts: Option[] = [];
    for (const v of state.venues) {
      if (v.closed || v.capacity < e.attendance) continue;
      for (let si = 0; si + e.durationSlots <= state.slots.length; si++) {
        const slot = state.slots[si];
        if (e.allowedSlots && !e.allowedSlots.includes(slot.id)) continue;
        if (v.availableSlots && !v.availableSlots.includes(slot.id)) continue;
        const cost = e.cost + v.costPerSlot * e.durationSlots;
        // Score: value, minus capacity waste and cost pressure, plus stability bonus.
        const waste = v.capacity > 0 ? (v.capacity - e.attendance) / v.capacity : 0;
        let score = eventValue(e) - waste * 8 - cost / 400;
        if (e.origVenue === v.id) score += 6;
        if (e.origSlot === slot.id) score += 6;
        opts.push({ slotIdx: si, venue: v, cost, score });
      }
    }
    return opts.sort((a, b) => b.score - a.score);
  };

  // Order: must-keep / high value density first for strong pruning.
  const ordered = pending.map(e => ({ e, opts: optionsFor(e) }))
    .sort((a, b) => eventValue(b.e) / Math.max(1, b.e.cost) - eventValue(a.e) / Math.max(1, a.e.cost));
  const suffixMax = new Array(ordered.length + 1).fill(0);
  for (let i = ordered.length - 1; i >= 0; i--)
    suffixMax[i] = suffixMax[i + 1] + Math.max(0, ...ordered[i].opts.map(o => o.score), 0);

  const budgetLeft = Math.max(0, state.budget - fixedSpend);
  let bestScore = -Infinity;
  let bestChoice: (Option | null)[] = ordered.map(() => null);
  const choice: (Option | null)[] = ordered.map(() => null);
  const deadline = Date.now() + 800;

  const feasible = (e: FestEvent, o: Option, spend: number): boolean => {
    if (spend + o.cost > budgetLeft) return false;
    for (let d = 0; d < e.durationSlots; d++) {
      if (venueBusy.has(`${o.venue.id}|${o.slotIdx + d}`)) return false;
      if (staffUsed[o.slotIdx + d] + e.minVolunteers > state.volunteers) return false;
    }
    return true;
  };
  const place = (e: FestEvent, o: Option, on: boolean) => {
    for (let d = 0; d < e.durationSlots; d++) {
      if (on) venueBusy.add(`${o.venue.id}|${o.slotIdx + d}`); else venueBusy.delete(`${o.venue.id}|${o.slotIdx + d}`);
      staffUsed[o.slotIdx + d] += on ? e.minVolunteers : -e.minVolunteers;
    }
  };

  // Greedy seed so bestChoice is always a valid plan even if search times out.
  {
    let spend = 0, score = 0;
    ordered.forEach(({ e, opts }, i) => {
      const o = opts.find(o => feasible(e, o, spend));
      if (o && o.score > 0) { place(e, o, true); choice[i] = o; spend += o.cost; score += o.score; }
    });
    bestScore = score; bestChoice = [...choice];
    ordered.forEach(({ e }, i) => { if (choice[i]) place(e, choice[i]!, false); choice[i] = null; });
  }

  const dfs = (i: number, spend: number, score: number) => {
    if (score + suffixMax[i] <= bestScore) return;
    if (i === ordered.length) { if (score > bestScore) { bestScore = score; bestChoice = [...choice]; } return; }
    if ((i & 7) === 0 && Date.now() > deadline) return;
    const { e, opts } = ordered[i];
    for (const o of opts) {
      if (o.score <= 0) break;
      if (!feasible(e, o, spend)) continue;
      place(e, o, true); choice[i] = o;
      dfs(i + 1, spend + o.cost, score + o.score);
      place(e, o, false); choice[i] = null;
      if (Date.now() > deadline) return;
    }
    choice[i] = null; // cancel branch
    dfs(i + 1, spend, score);
  };
  dfs(0, 0, 0);

  ordered.forEach(({ e }, i) => {
    const o = bestChoice[i];
    if (o) assignments.set(e.id, { event_id: e.id, slot: state.slots[o.slotIdx].id, room: o.venue.id, staffing: e.minVolunteers, status: "scheduled", cost: o.cost });
    else assignments.set(e.id, { event_id: e.id, slot: null, room: null, staffing: 0, status: "cancelled", cost: 0 });
  });

  const schedule = state.events.map(e => assignments.get(e.id)!);
  const total = schedule.reduce((a, x) => a + x.cost, 0);
  // Peak-slot staffing determines unassigned volunteers.
  const peak = new Array(state.slots.length).fill(0);
  for (const e of state.events) {
    const a = assignments.get(e.id)!;
    if (a.status === "cancelled" || !a.slot) continue;
    const si = slotIndex.get(a.slot); if (si === undefined) continue;
    for (let d = 0; d < e.durationSlots && si + d < peak.length; d++) peak[si + d] += a.staffing;
  }

  const prevMap = new Map((prev ?? []).map(a => [a.event_id, a]));
  const change_log: Plan["change_log"] = [];
  for (const e of state.events) {
    const a = assignments.get(e.id)!; const p = prevMap.get(e.id);
    if (e.completed) { if (!p) change_log.push({ event_id: e.id, change: "completed (fixed)", reason: "Already completed before the update; kept unchanged." }); continue; }
    if (e.speakerCancelled) { change_log.push({ event_id: e.id, change: "cancelled", reason: `Speaker/event cancelled (${updateDesc}).` }); continue; }
    if (a.status === "cancelled") {
      const anyVenue = state.venues.some(v => !v.closed && v.capacity >= e.attendance);
      const reason = !anyVenue ? `No open venue seats ${e.attendance} people.`
        : e.minVolunteers > state.volunteers ? `Needs ${e.minVolunteers} volunteers, only ${state.volunteers} available.`
        : `Could not fit within revised budget INR ${state.budget.toLocaleString("en-IN")} / venue / staffing constraints after: ${updateDesc}. Lower priority than retained events.`;
      if (!p || p.status !== "cancelled") change_log.push({ event_id: e.id, change: "cancelled", reason });
    } else if (!p) {
      change_log.push({ event_id: e.id, change: "scheduled", reason: `Placed in ${a.room} at ${a.slot} (capacity, staffing and budget satisfied).` });
    } else if (p.status === "cancelled") {
      change_log.push({ event_id: e.id, change: "reinstated", reason: `Feasible again after: ${updateDesc}. Placed in ${a.room} at ${a.slot}.` });
    } else if (p.room !== a.room || p.slot !== a.slot) {
      change_log.push({ event_id: e.id, change: "moved", reason: `Moved ${p.room ?? "—"}@${p.slot ?? "—"} → ${a.room}@${a.slot} after: ${updateDesc}.` });
    }
  }
  if (!change_log.length) change_log.push({ event_id: "-", change: "no changes", reason: `Plan already feasible after: ${updateDesc}.` });

  return {
    schedule, total_spend: total, remaining_funds: state.budget - total, budget: state.budget,
    unassigned_volunteers: Math.max(0, state.volunteers - Math.max(0, ...peak)),
    scheduled_count: schedule.filter(a => a.status === "scheduled").length,
    cancelled_count: schedule.filter(a => a.status === "cancelled").length,
    completed_count: schedule.filter(a => a.status === "completed").length,
    change_log,
  };
}

// Independent validator — used by tests and as a final safety net.
export function validate(state: State, plan: Plan): string[] {
  const errs: string[] = [];
  const venueById = new Map(state.venues.map(v => [v.id, v]));
  const slotIndex = new Map(state.slots.map((s, i) => [s.id, i]));
  const busy = new Set<string>(); const staff = new Array(state.slots.length).fill(0);
  let spend = 0;
  for (const a of plan.schedule) {
    const e = state.events.find(x => x.id === a.event_id)!;
    if (a.status === "cancelled") { if (a.cost !== 0) errs.push(`${a.event_id}: cancelled but cost ${a.cost}`); continue; }
    spend += a.cost;
    if (a.staffing < e.minVolunteers) errs.push(`${a.event_id}: understaffed`);
    const v = a.room ? venueById.get(a.room) : undefined;
    if (a.status === "scheduled") {
      if (!v) errs.push(`${a.event_id}: unknown room`);
      else {
        if (v.closed) errs.push(`${a.event_id}: in closed venue ${v.id}`);
        if (v.capacity < e.attendance) errs.push(`${a.event_id}: capacity ${v.capacity} < ${e.attendance}`);
        const expected = e.cost + v.costPerSlot * e.durationSlots;
        if (a.cost !== expected) errs.push(`${a.event_id}: cost ${a.cost} != ${expected}`);
      }
    }
    const si = a.slot != null ? slotIndex.get(a.slot) : undefined;
    if (si !== undefined && a.room) for (let d = 0; d < e.durationSlots && si + d < state.slots.length; d++) {
      const k = `${a.room}|${si + d}`;
      if (busy.has(k)) errs.push(`${a.event_id}: venue/time conflict ${k}`); busy.add(k);
      staff[si + d] += a.staffing;
    }
  }
  staff.forEach((n, i) => { if (n > state.volunteers) errs.push(`slot ${state.slots[i].id}: staff ${n} > ${state.volunteers}`); });
  if (spend !== plan.total_spend) errs.push(`total_spend ${plan.total_spend} != sum ${spend}`);
  if (plan.remaining_funds !== state.budget - spend) errs.push("remaining_funds inconsistent");
  const completedSpend = plan.schedule.filter(a => a.status === "completed").reduce((x, a) => x + a.cost, 0);
  if (spend > state.budget && spend > completedSpend) errs.push(`over budget: ${spend} > ${state.budget}`);
  return errs;
}

export function runCrisis(input: any) {
  const { state, updates, caseId } = normalize(input);
  const revisions: any[] = [];
  let current = state;
  let plan = solve(current, undefined, "Initial plan");
  revisions.push({ step: 0, update: "Initial plan", ...plan });
  updates.forEach((u: any, i: number) => {
    const applied = applyUpdate(current, u);
    current = applied.state;
    plan = solve(current, plan.schedule, applied.description);
    revisions.push({ step: i + 1, update: applied.description, ...plan });
  });
  return {
    ...(caseId ? { case_id: caseId } : {}),
    schedule: plan.schedule, total_spend: plan.total_spend, remaining_funds: plan.remaining_funds,
    budget: plan.budget, unassigned_volunteers: plan.unassigned_volunteers,
    scheduled_count: plan.scheduled_count, cancelled_count: plan.cancelled_count, completed_count: plan.completed_count,
    change_log: plan.change_log, revisions,
  };
}

export const SAMPLE = {
  case_id: "demo-crisis",
  attendees: 5000, volunteers: 50, budget_inr: 500000,
  slots: [{ id: "S1", label: "Day 1 · 10:00" }, { id: "S2", label: "Day 1 · 14:00" }, { id: "S3", label: "Day 2 · 10:00" }, { id: "S4", label: "Day 2 · 14:00" }],
  venues: [
    { id: "MainStage", name: "Main Stage", capacity: 2000, cost_per_slot: 40000 },
    { id: "HallA", name: "Hall A", capacity: 500, cost_per_slot: 15000 },
    { id: "WorkshopRoom", name: "Workshop Room", capacity: 250, cost_per_slot: 8000 },
    { id: "Room120", name: "Seminar Room (120)", capacity: 120, cost_per_slot: 4000 },
    { id: "Room220", name: "Lecture Hall (220)", capacity: 220, cost_per_slot: 6000 },
    { id: "Arena", name: "Arena", capacity: 1000, cost_per_slot: 25000 },
  ],
  events: [
    { id: "E1", name: "Opening Keynote", expected_attendance: 1800, priority: 10, cost: 60000, min_volunteers: 12, slot: "S1", venue: "MainStage", status: "completed" },
    { id: "E2", name: "AI Workshop (200 seats)", expected_attendance: 200, priority: 9, cost: 30000, min_volunteers: 6, slot: "S2", venue: "WorkshopRoom" },
    { id: "E3", name: "Robotics Demo", expected_attendance: 450, priority: 8, cost: 45000, min_volunteers: 8, slot: "S2", venue: "HallA" },
    { id: "E4", name: "Startup Panel", expected_attendance: 400, priority: 7, cost: 25000, min_volunteers: 5, slot: "S3", venue: "HallA" },
    { id: "E5", name: "Design Sprint", expected_attendance: 110, priority: 6, cost: 18000, min_volunteers: 4, slot: "S3", venue: "Room120" },
    { id: "E6", name: "Battle of Bands", expected_attendance: 900, priority: 8, cost: 70000, min_volunteers: 14, slot: "S4", venue: "Arena" },
    { id: "E7", name: "Poetry Slam", expected_attendance: 100, priority: 4, cost: 8000, min_volunteers: 3, slot: "S4", venue: "Room120" },
    { id: "E8", name: "Closing Ceremony", expected_attendance: 1500, priority: 10, cost: 50000, min_volunteers: 12, slot: "S4", venue: "MainStage", must_keep: true },
  ],
  updates: [
    { type: "budget_cut", percent_drop: 30, description: "Sponsor withdraws: budget drops 30% to INR 3.5 lakh" },
    { type: "venue_closed", venue_id: "WorkshopRoom", description: "Workshop loses its room" },
    { type: "venue_closed", venue_id: "Arena", description: "Arena closes (safety)" },
  ],
};
