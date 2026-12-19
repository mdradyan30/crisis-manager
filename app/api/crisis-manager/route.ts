import { NextRequest, NextResponse } from "next/server";
import { runCrisis, SAMPLE } from "@/lib/engine";

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  try {
    return NextResponse.json(runCrisis(body));
  } catch (err: any) {
    return NextResponse.json({ error: String(err?.message ?? err) }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({
    service: "Crisis Manager — KLYMB Vibe Code Hackathon Problem 3",
    endpoint: "POST /api/crisis-manager",
    input: "{ case_id?, attendees, volunteers, budget_inr, slots:[{id,label}], venues:[{id,name,capacity,cost_per_slot}], events:[{id,name,expected_attendance,priority,cost,min_volunteers,slot,venue,status?,must_keep?}], updates:[{type:'venue_closed',venue_id}|{type:'budget_cut',percent_drop}|{type:'speaker_cancels',event_id}|...] }",
    output: "{ schedule:[{event_id,slot,room,staffing,status,cost}], total_spend, remaining_funds, unassigned_volunteers, change_log, revisions:[one revised schedule after each update] }",
    sample_input: SAMPLE,
    sample_output: runCrisis(SAMPLE),
  });
}
