# Crisis Manager — KLYMB Vibe Code Hackathon (Problem 3)

**Two venues close. A sponsor withdraws. How much of the festival can you save?**

A planner for a fictional college festival (5,000 attendees, 50 volunteers, 10 venues, 30 events,
INR 5 lakh remaining) that produces a feasible starting plan, then processes disruption updates
**in order** — speaker cancels, venues close, sponsor withdraws — replanning after each one while
keeping completed events fixed.

## How it works

- **Deterministic constraint solver** (no LLM in the plan itself, so output is always valid):
  branch-and-bound over event → (venue, slot) assignments with a greedy seed, maximising
  priority-weighted retained events, with penalties for capacity waste and cost, and a stability
  bonus for keeping an event in its original room/slot.
- **Hard constraints:** venue capacity ≥ expected attendance (a 200-person workshop is never
  squeezed into a 120-seat room), no venue/time conflicts, per-slot volunteer staffing ≤ available
  volunteers, total spend ≤ revised budget. An event counts only if all requirements are met.
- **Completed events are fixed** exactly as they ran; speaker-cancelled events are cancelled.
- Every revision ships a **change log with reasons** (moved / cancelled / reinstated and why),
  total spend, remaining funds and unassigned volunteers — schedule, costs and log are consistent
  by construction and checked by an independent validator in the tests.

## API

`POST /api/crisis-manager`

Input (field-name variants like `rooms`, `time_slots`, `staff_required` are also accepted):

```json
{
  "case_id": "demo-crisis",
  "attendees": 5000, "volunteers": 50, "budget_inr": 500000,
  "slots":  [{ "id": "S1", "label": "Day 1 · 10:00" }],
  "venues": [{ "id": "Room220", "name": "Lecture Hall (220)", "capacity": 220, "cost_per_slot": 6000 }],
  "events": [{ "id": "E2", "name": "AI Workshop", "expected_attendance": 200, "priority": 9,
               "cost": 30000, "min_volunteers": 6, "slot": "S2", "venue": "WorkshopRoom",
               "status": "completed | scheduled", "must_keep": false }],
  "updates": [
    { "type": "budget_cut", "percent_drop": 30 },
    { "type": "venue_closed", "venue_id": "WorkshopRoom" },
    { "type": "speaker_cancels", "event_id": "E7" },
    { "type": "sponsor_withdraws", "amount": 150000 },
    { "type": "volunteer_change", "new_total": 40 }
  ]
}
```

Output: the final revised schedule plus one revision per update.

```json
{
  "schedule": [{ "event_id": "E2", "slot": "S2", "room": "Room220", "staffing": 6,
                 "status": "scheduled", "cost": 36000 }],
  "total_spend": 348000, "remaining_funds": 2000, "budget": 350000,
  "unassigned_volunteers": 24, "scheduled_count": 6, "cancelled_count": 1, "completed_count": 1,
  "change_log": [{ "event_id": "E2", "change": "moved", "reason": "Moved WorkshopRoom@S2 → Room220@S2 after: Venue closed: WorkshopRoom." }],
  "revisions": [{ "step": 0, "update": "Initial plan", "schedule": ["…"] },
                { "step": 1, "update": "Budget revised to INR 3,50,000", "schedule": ["…"] }]
}
```

`GET /api/crisis-manager` returns the schema plus the demo input/output.

Demo case (from the problem page): budget drops 30% to INR 3.5 lakh and the 200-person workshop
loses its room; replacements seat 120 and 220. The solver places it in the 220-seat hall, keeps the
must-keep closing ceremony, and cancels only what genuinely cannot fit.

## Run / deploy

```bash
npm install
npm test          # 27 checks: demo, tight budget, closures, staffing, capacity, scale
npm run build
npm start         # http://localhost:3000  (demo page + API)
```

Deploy: import the repo in Vercel (Next.js preset, no settings to change). No environment
variables are required — the solver is deterministic. Optional `LLM_API_KEY` / `LLM_BASE_URL` /
`LLM_MODEL` are documented in `.env.example` for explanation text only; never commit a real key.

Verify the live deployment:

```bash
curl -s https://<your-deployment>/api/crisis-manager | head -c 400
curl -s -X POST https://<your-deployment>/api/crisis-manager \
  -H 'content-type: application/json' \
  -d '{"volunteers":50,"budget_inr":350000,"slots":[{"id":"S1"}],
       "venues":[{"id":"Room120","capacity":120,"cost_per_slot":4000},
                 {"id":"Room220","capacity":220,"cost_per_slot":6000}],
       "events":[{"id":"W","expected_attendance":200,"priority":9,"cost":30000,"min_volunteers":6,"slot":"S1","venue":"Room120"}],
       "updates":[]}'
# → W scheduled in Room220 (the 120-seat room cannot serve 200 people)
```

## Disclosure

Built during the KLYMB.AI Vibe Code Hackathon (18–20 Dec 2026) with AI assistance — see
`PROMPTS.md` for the AI-usage log. Nothing pre-built was reused beyond standard libraries
(Next.js/React). All data is fictional; no API keys or personal details are in this repo.
Deployed commit: _fill in the commit hash you deploy._
