# PROMPTS.md — AI-usage log (Crisis Manager, Problem 3)

Built during the KLYMB.AI Vibe Code Hackathon with AI assistance. Major prompts / steering,
in order, with what was tested and revised after each.

1. **Spec first.** "Fetch the exact Problem 3 spec from klymb.ai/hackathons/klymb-vibe-code —
   endpoint, schema, constraints, scoring, demo case. The page is authority."
   → Page names no endpoint; required output is "a revised schedule after each update with event
   IDs, slots, rooms, staffing, status and costs, total spend, remaining funds and a change log
   with reasons". Chose `POST /api/crisis-manager` mirroring Problem 1's naming pattern, returning
   the final schedule plus a `revisions[]` array (one per update).

2. **Engine design.** "Deterministic constraint solver core (greedy + branch-and-bound):
   capacity, time conflicts, per-slot staffing, revised budget; completed events fixed;
   objective aligned to scoring; output always valid; LLM only for explanation text, never the plan."
   → Implemented in `lib/engine.ts`: authority-free pure solver, greedy seed so a valid plan
   exists even if search hits its time budget, independent `validate()` used by tests.

3. **Demo case as the acceptance test.** "Budget drops 30% to INR 3.5 lakh; workshop for 200
   loses its room; replacements seat 120 and 220 — must pick 220."
   → Encoded as the built-in sample and the first test block (8 assertions).

4. **Adversarial tests before polish.** Tight budget (priority wins), closure forcing a move,
   speaker cancel + budget cut with a completed event fixed, capacity crunch (cancel rather
   than squeeze 200 into 120), staffing crunch (separate slots to save both), infeasible edge
   (budget below completed spend → valid best-effort, consistent totals), and a 30-event /
   10-venue / 50-volunteer scale case with two closures + sponsor withdrawal.

5. **Revisions from test failures (deliberate steering, not copy-paste):**
   - First run: 25/27. One failure was my own test arithmetic (completed event's venue cost
     pushed the total over) — fixed the test, not the engine.
   - Scale case saved only 13/30: the objective barely penalised cost, so expensive events
     crowded out several cheap ones. Raised the cost penalty (`cost/20000` → `cost/400`) so
     budget efficiency and completed-event count trade off sensibly; also capped search at
     800 ms per revision for endpoint latency. Re-ran: 27/27, 18/30 saved at scale.

6. **Demo page.** "Before/after schedule grid, budget summary, what was cut/moved and why."
   → Paste-JSON editor preloaded with the demo crisis; before table, after grid by slot,
   per-step change log with reasons.

7. **Submission hygiene.** README with I/O examples, curl verification, disclosure;
   `.env.example` with no real keys; `.gitignore` covering `.env*`; fictional data only.
