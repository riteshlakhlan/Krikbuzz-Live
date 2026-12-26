import { prisma } from "../config/prisma.js";
import { gemini, GEMINI_MODEL } from "../config/gemini.js";

function topScorer(batting = []) {
  if (!Array.isArray(batting) || batting.length === 0) return null;
  return [...batting].sort((a, b) => b.runs - a.runs)[0];
}

function bestBowler(bowling = []) {
  if (!Array.isArray(bowling) || bowling.length === 0) return null;
  return [...bowling].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0];
}

function buildFallbackHighlights(inningsData) {
  const battingTeam = inningsData.battingTeam || "The batting side";
  const runs = inningsData.runs ?? 0;
  const wickets = inningsData.wickets ?? 0;
  const overs = inningsData.overs ?? "0.0";
  const batterList = inningsData.batting || [];
  const bowlerList = inningsData.bowling || [];

  const highlights = [];

  const top = topScorer(batterList);
  if (top) {
    highlights.push(
      `${top.batter} led the innings with ${top.runs} off ${top.balls} balls (SR ${top.strikeRate}).`
    );
  }

  const best = bestBowler(bowlerList);
  if (best && best.wickets > 0) {
    highlights.push(
      `${best.bowler}` +
        (best.wickets === 1 ? " took the wicket of the innings" : ` took ${best.wickets} wickets`) +
        ` in ${best.overs} overs (econ ${best.economy}).`
    );
  }

  // Fallback third highlight: the innings total / wickets.
  highlights.push(
    `${battingTeam} finished on ${runs}/${wickets} in ${overs} overs (RR ${inningsData.runRate ?? 0}).`
  );

  // Ensure exactly three highlights, de-duplicated and non-empty.
  const seen = new Set();
  const result = [];
  for (const h of highlights) {
    const clean = (h || "").trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  while (result.length < 3) {
    result.push(`Innings summary unavailable for one detail.`);
  }
  return result.slice(0, 3);
}

function buildPrompt(inningsData) {
  return `
You are a cricket analyst writing an innings summary for Krikbuzz Live.

Summarise the finished innings using ONLY the verified data below. Do not invent facts.

VERIFIED DATA:
${JSON.stringify(inningsData, null, 2)}

TASKS:
1. Write a 2-3 sentence plain-language summary of the innings.
2. List exactly THREE key highlights. Each highlight must be one short sentence
   grounded in the data (top scorer, leading wicket-taker, total/wickets, or a
   notable over/partnership if present in the data).

RULES:
- Return JSON only, no markdown, no code fences:
{"summary": "...", "highlights": ["...", "...", "..."]}
- If the data is insufficient, still return exactly three highlights using the
  available facts (score, wickets, top scorer if present, else the batting team).
`;
}

async function generateWithAi(inningsData) {
  const response = await gemini.interactions.create({
    model: GEMINI_MODEL,
    input: buildPrompt(inningsData),
  });

  const text = response?.output_text?.trim();
  if (!text) return null;

  // Strip any code fences the model may add.
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (e) {
    return null;
  }

  if (!parsed || !Array.isArray(parsed.highlights)) return null;

  const highlights = parsed.highlights
    .filter((h) => typeof h === "string" && h.trim())
    .slice(0, 3);

  while (highlights.length < 3) highlights.push("Innings summary unavailable for one detail.");

  return {
    summary: (parsed.summary || "").trim() || null,
    highlights: highlights.slice(0, 3),
  };
}

/**
 * Generate (and persist) an AI summary with exactly 3 highlights for a finished
 * innings. Returns the stored summary. Falls back to deterministic highlights
 * if the AI call fails or is not configured.
 */
export async function generateInningsSummary(matchId, inningsNumber) {
  const innings = await prisma.inningsSummary?.findUnique?.({
    where: { matchId_innings: { matchId, innings: inningsNumber } },
  });
  if (innings) return innings;

  // Build the innings data from stored balls (same shape as /score innings).
  const balls = await prisma.ball.findMany({
    where: { matchId, innings: inningsNumber },
    orderBy: { seq: "asc" },
  });

  if (balls.length === 0) return null;

  const battingTeam = balls[0].battingTeam;
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  const battingMap = new Map();
  const bowlingMap = new Map();

  for (const ball of balls) {
    runs += ball.totalRuns;
    if (ball.isLegal) legalBalls += 1;
    if (ball.isWicket) wickets += 1;

    const batterName = ball.batter || "Unknown Batter";
    const bowlerName = ball.bowler || "Unknown Bowler";

    if (!battingMap.has(batterName)) {
      battingMap.set(batterName, { batter: batterName, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0 });
    }
    const b = battingMap.get(batterName);
    b.runs += ball.runsBatter;
    if (!(ball.extraType || "").toLowerCase().includes("wide")) b.balls += 1;
    if (ball.runsBatter === 4) b.fours += 1;
    if (ball.runsBatter === 6) b.sixes += 1;

    if (!bowlingMap.has(bowlerName)) {
      bowlingMap.set(bowlerName, { bowler: bowlerName, balls: 0, runs: 0, wickets: 0, overs: "0.0", economy: 0 });
    }
    const bow = bowlingMap.get(bowlerName);
    if (ball.isLegal) bow.balls += 1;
    const isLegBye = (ball.extraType || "").toLowerCase().includes("leg");
    const isBye = (ball.extraType || "").toLowerCase().includes("bye") && !isLegBye;
    if (!isBye && !isLegBye) bow.runs += ball.totalRuns;
    if (ball.isWicket) {
      const wt = (ball.wicketType || "").toLowerCase();
      if (!["run out", "runout", "retired hurt", "obstructing the field"].includes(wt)) {
        bow.wickets += 1;
      }
    }
  }

  const batting = [...battingMap.values()].map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(2)) : 0,
  }));

  const bowling = [...bowlingMap.values()].map((bw) => ({
    ...bw,
    overs: `${Math.floor(bw.balls / 6)}.${bw.balls % 6}`,
    economy: bw.balls > 0 ? Number((bw.runs / (bw.balls / 6)).toFixed(2)) : 0,
  }));

  const inningsData = {
    innings: inningsNumber,
    battingTeam,
    runs,
    wickets,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0,
    batting,
    bowling,
  };

  let generated;
  try {
    generated = await generateWithAi(inningsData);
  } catch (e) {
    console.error("Innings summary AI error:", e.message);
    generated = null;
  }

  const highlights = (generated && generated.highlights && generated.highlights.length === 3)
    ? generated.highlights
    : buildFallbackHighlights(inningsData);

  const summary = (generated && generated.summary) || buildFallbackSummary(inningsData);

  const saved = await prisma.inningsSummary.upsert({
    where: { matchId_innings: { matchId, innings: inningsNumber } },
    update: { summary, highlights, createdAt: new Date() },
    create: { matchId, innings: inningsNumber, summary, highlights },
  });

  return saved;
}

function buildFallbackSummary(inningsData) {
  const team = inningsData.battingTeam || "The batting side";
  return `${team} scored ${inningsData.runs}/${inningsData.wickets} in ${inningsData.overs} overs.`;
}