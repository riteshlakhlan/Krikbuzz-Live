
import express from "express";
import { prisma } from "../config/prisma.js";
import { authenticateToken, requireAdminDb } from "../middleware/auth.middleware.js";
import { askMatchQuestion } from "../services/askMatch.service.js";
import { askLimiter, predictLimiter, adminWriteLimiter } from "../middleware/rateLimiters.js";
import {
  startMatchSimulator,
  stopMatchSimulator,
  getMatchSimulatorStatus,
  ensureLiveDemoMatch,
} from "../services/demoSimulator.js";

const router = express.Router();

const FORMAT_VALUES = ["T20", "ODI", "Test"];

function parseDate(value) {
  if (value === undefined || value === null || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;

  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;

  const date = new Date(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseTime(value) {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value.trim())) {
    return null;
  }

  const [hours, minutes] = value.trim().split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;

  return `${hours.toString().padStart(2, "0")}:${minutes
    .toString()
    .padStart(2, "0")}`;
}

function toStartDateTime(date, time) {
  if (!date || !time) return null;

  const [hours, minutes] = time.split(":").map(Number);
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    hours,
    minutes,
    0,
    0
  );
}

function normalizeMatchPayload(body, { partial = false } = {}) {
  const errors = [];
  const data = {};

  const requireString = (field, label, minLength = 1, maxLength = 80) => {
    if (!partial || body[field] !== undefined) {
      if (typeof body[field] !== "string") {
        errors.push(`${label} must be text.`);
        return null;
      }
      const trimmed = body[field].trim();
      if (trimmed.length < minLength) {
        errors.push(`${label} is required.`);
        return null;
      }
      if (trimmed.length > maxLength) {
        errors.push(`${label} must be at most ${maxLength} characters.`);
        return null;
      }
      data[field] = trimmed;
    }
    return data[field] ?? null;
  };

  requireString("teamA", "Team A name");
  requireString("teamB", "Team B name");

  if (data.teamA && data.teamB && data.teamA.toLowerCase() === data.teamB.toLowerCase()) {
    errors.push("Team A and Team B must be different.");
  }

  if (!partial || body.venue !== undefined) {
    if (body.venue !== undefined && body.venue !== null) {
      if (typeof body.venue !== "string") {
        errors.push("Venue must be text.");
      } else if (body.venue.trim().length > 120) {
        errors.push("Venue must be at most 120 characters.");
      } else {
        data.venue = body.venue.trim() || null;
      }
    } else {
      data.venue = null;
    }
  }

  if (!partial || body.format !== undefined) {
    if (typeof body.format !== "string" || !FORMAT_VALUES.includes(body.format.trim().toUpperCase())) {
      errors.push("Match format must be one of T20, ODI or Test.");
    } else {
      data.format = body.format.trim().toUpperCase();
    }
  }

  if (!partial || body.competition !== undefined) {
    if (body.competition !== undefined && body.competition !== null) {
      if (typeof body.competition !== "string") {
        errors.push("Competition must be text.");
      } else if (body.competition.trim().length > 120) {
        errors.push("Competition must be at most 120 characters.");
      } else {
        data.competition = body.competition.trim() || null;
      }
    } else {
      data.competition = null;
    }
  }

  if (!partial || body.matchDate !== undefined) {
    const date = parseDate(body.matchDate);
    if (body.matchDate !== undefined && body.matchDate !== null && !date) {
      errors.push("Match date must be a valid date in YYYY-MM-DD format.");
    } else {
      data.matchDate = date;
    }
  }

  if (!partial || body.startTime !== undefined) {
    const time = parseTime(body.startTime);
    if (body.startTime !== undefined && body.startTime !== null && !time) {
      errors.push("Start time must be in HH:MM 24-hour format.");
    } else {
      data.startTime = time;
    }
  }

  if (!partial || body.status !== undefined) {
    if (
      typeof body.status !== "string" ||
      !["scheduled", "live", "completed"].includes(body.status)
    ) {
      errors.push("Initial status must be Scheduled or Live.");
    } else {
      data.status = body.status;
    }
  }

  if (!partial && data.status === "live" && (!data.matchDate || !data.startTime)) {
    errors.push("Start date and time are required to start a match.");
  }

  return { data, errors };
}

const cleanMatch = (match) => ({
  id: match.id,
  teamA: match.teamA,
  teamB: match.teamB,
  venue: match.venue,
  format: match.format,
  competition: match.competition,
  matchDate: match.matchDate,
  startTime: match.startTime,
  status: match.status,
  currentInnings: match.currentInnings,
  isDemo: match.isDemo,
  winner: match.winner,
  result: match.result,
  createdAt: match.createdAt,
});

// GET /api/matches
// Get all matches
router.get("/", async (req, res) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({ matches: matches.map(cleanMatch) });
  } catch (error) {
    console.error("Get matches error:", error);
    return res.status(500).json({
      error: "Unable to retrieve matches",
    });
  }
});

// POST /api/matches
// Admin-only: Create a new match
router.post(
  "/",
  authenticateToken,
  requireAdminDb,
  adminWriteLimiter,
  async (req, res) => {
    try {
      const { data, errors } = normalizeMatchPayload(req.body);

      if (errors.length > 0) {
        return res.status(400).json({
          error: errors[0],
          errors,
        });
      }

      const startDateTime = toStartDateTime(data.matchDate, data.startTime);

      if (data.status === "live" && (!startDateTime || Number.isNaN(startDateTime.getTime()))) {
        return res.status(400).json({
          error: "Start date and time are required to start a match.",
        });
      }

      // Store the start date and time as a single UTC datetime.
      const startTimeDateTime = toStartDateTime(data.matchDate, data.startTime);

      const match = await prisma.match.create({
        data: {
          teamA: data.teamA,
          teamB: data.teamB,
          venue: data.venue ?? null,
          format: data.format ?? "T20",
          competition: data.competition ?? null,
          matchDate: data.matchDate ?? null,
          startTime: startTimeDateTime ?? null,
          status: data.status ?? "scheduled",
          currentInnings: 1,
          isDemo: false,
        },
        select: {
          id: true,
          teamA: true,
          teamB: true,
          venue: true,
          format: true,
          competition: true,
          matchDate: true,
          startTime: true,
          status: true,
          currentInnings: true,
          isDemo: true,
          winner: true,
          result: true,
          createdAt: true,
        },
      });

      // If the match is created as live, start its simulator immediately.
      if (match.status === "live") {
        try {
          await startMatchSimulator(match.id, req.app.locals.broadcastBall);
        } catch (simError) {
          console.error("Could not start simulator for new match:", match.id, simError.message);
        }
      }

      return res.status(201).json({
        message: "Match created successfully",
        match: cleanMatch(match),
      });
    } catch (error) {
      if (error.code === "P2002") {
        return res.status(409).json({
          error: "A match with these details already exists.",
        });
      }

      console.error("Create match error:", error);
      return res.status(500).json({
        error: "Unable to create match",
      });
    }
  }
);


// PUT /api/matches/:id
// Admin-only: Edit an existing match
router.put(
  "/:id",
  authenticateToken,
  requireAdminDb,
  async (req, res) => {
    try {
      const existing = await prisma.match.findUnique({
        where: { id: req.params.id },
      });

      if (!existing) {
        return res.status(404).json({ error: "Match not found" });
      }

      if (existing.status === "completed") {
        return res.status(409).json({
          error: "Completed matches cannot be edited",
        });
      }

      const { data, errors } = normalizeMatchPayload(req.body, { partial: true });

      if (errors.length > 0) {
        return res.status(400).json({
          error: errors[0],
          errors,
        });
      }

      const startDateTime = toStartDateTime(data.matchDate, data.startTime);

      const updated = await prisma.match.update({
        where: { id: req.params.id },
        data: {
          teamA: data.teamA ?? existing.teamA,
          teamB: data.teamB ?? existing.teamB,
          venue: data.venue !== undefined ? data.venue : existing.venue,
          format: data.format ?? existing.format,
          competition:
            data.competition !== undefined
              ? data.competition
              : existing.competition,
          matchDate: data.matchDate !== undefined ? data.matchDate : existing.matchDate,
          startTime: startDateTime ?? existing.startTime,
        },
        select: {
          id: true,
          teamA: true,
          teamB: true,
          venue: true,
          format: true,
          competition: true,
          matchDate: true,
          startTime: true,
          status: true,
          currentInnings: true,
          isDemo: true,
          winner: true,
          result: true,
          createdAt: true,
        },
      });

      return res.status(200).json({
        message: "Match updated successfully",
        match: cleanMatch(updated),
      });
    } catch (error) {
      console.error("Update match error:", error);
      return res.status(500).json({
        error: "Unable to update match",
      });
    }
  }
);

// POST /api/matches/:id/start
// Admin-only: Start (set live) a scheduled match
router.post(
  "/:id/start",
  authenticateToken,
  requireAdminDb,
  adminWriteLimiter,
  async (req, res) => {
    try {
      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      if (match.status === "completed") {
        return res.status(409).json({
          error: "Cannot start a completed match",
        });
      }

      if (match.status === "live") {
        return res.status(200).json({
          message: "Match is already live",
          match: cleanMatch(match),
        });
      }

      const updated = await prisma.match.update({
        where: { id: req.params.id },
        data: { status: "live" },
        select: {
          id: true,
          teamA: true,
          teamB: true,
          venue: true,
          format: true,
          competition: true,
          matchDate: true,
          startTime: true,
          status: true,
          currentInnings: true,
          isDemo: true,
          winner: true,
          result: true,
          createdAt: true,
        },
      });

      // Start the ball simulator so the match actually produces live deliveries.
      try {
        await startMatchSimulator(req.params.id, req.app.locals.broadcastBall);
      } catch (simError) {
        console.error("Could not start simulator for match:", req.params.id, simError.message);
      }

      return res.status(200).json({
        message: "Match started successfully",
        match: cleanMatch(updated),
      });
    } catch (error) {
      console.error("Start match error:", error);
      return res.status(500).json({
        error: "Unable to start match",
      });
    }
  }
);

// POST /api/matches/:id/complete
// Admin-only: Complete a match and persist a winner/result
router.post(
  "/:id/complete",
  authenticateToken,
  requireAdminDb,
  adminWriteLimiter,
  async (req, res) => {
    try {
      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      if (match.status === "completed") {
        return res.status(200).json({
          message: "Match is already completed",
          match: cleanMatch(match),
        });
      }

      const balls = await prisma.ball.findMany({
        where: { matchId: match.id },
        orderBy: [
          { innings: "asc" },
          { seq: "asc" },
        ],
        select: { innings: true, totalRuns: true, isWicket: true },
      });

      let winner = match.winner;
      let result = match.result;

      if (balls.length > 0) {
        const inningsTotals = new Map();

        for (const ball of balls) {
          const current = inningsTotals.get(ball.innings) ?? {
            runs: 0,
            wickets: 0,
          };
          current.runs += ball.totalRuns;
          if (ball.isWicket) current.wickets += 1;
          inningsTotals.set(ball.innings, current);
        }

        const inningsList = Array.from(inningsTotals.entries())
          .sort(([a], [b]) => a - b)
          .map(([innings, totals]) => ({ innings, ...totals }));

        if (inningsList.length === 1) {
          winner = inningsList[0].innings === 1 ? match.teamB : match.teamA;
          result = `${winner} won by ${10 - inningsList[0].wickets} wickets`;
        } else if (inningsList.length >= 2) {
          const first = inningsList[0];
          const second = inningsList[inningsList.length - 1];

          if (second.runs > first.runs) {
            winner = second.innings === 1 ? match.teamB : match.teamA;
            result = `${winner} won by ${10 - second.wickets} wickets`;
          } else if (first.runs > second.runs) {
            winner = first.innings === 1 ? match.teamA : match.teamB;
            result = `${winner} won by ${first.runs - second.runs} runs`;
          } else {
            result = "Match tied";
          }
        }
      }

      const updated = await prisma.match.update({
        where: { id: match.id },
        data: {
          status: "completed",
          winner: winner ?? null,
          result: result ?? "Match completed",
        },
        select: {
          id: true,
          teamA: true,
          teamB: true,
          venue: true,
          format: true,
          competition: true,
          matchDate: true,
          startTime: true,
          status: true,
          currentInnings: true,
          isDemo: true,
          winner: true,
          result: true,
          createdAt: true,
        },
      });

      return res.status(200).json({
        message: "Match completed successfully",
        match: cleanMatch(updated),
      });
    } catch (error) {
      console.error("Complete match error:", error);
      return res.status(500).json({
        error: "Unable to complete match",
      });
    }
  }
);


// GET /api/matches/live
// Public: return the most recently updated live match (real match preferred,
// falling back to the demo match), with its score and recent deliveries.
router.get("/live", async (req, res) => {
  try {
    const baseSelect = {
      id: true,
      teamA: true,
      teamB: true,
      venue: true,
      format: true,
      competition: true,
      matchDate: true,
      startTime: true,
      status: true,
      currentInnings: true,
      isDemo: true,
      winner: true,
      result: true,
      createdAt: true,
    };

    // Prefer a real (non-demo) live match, most recently updated first.
    let match = await prisma.match.findFirst({
      where: { status: "live", isDemo: false },
      orderBy: { updatedAt: "desc" },
      select: baseSelect,
    });

    // Fall back to the live demo match.
    if (!match) {
      match = await prisma.match.findFirst({
        where: { status: "live", isDemo: true },
        orderBy: { updatedAt: "desc" },
        select: baseSelect,
      });
    }

    // If no match is live, surface the most recently completed match so the
    // dashboard can show who won.
    if (!match) {
      match = await prisma.match.findFirst({
        where: { status: "completed" },
        orderBy: { updatedAt: "desc" },
        select: baseSelect,
      });
    }

    if (!match) {
      return res.status(404).json({ error: "No match available" });
    }

    // Fast aggregates per innings (avoids loading every delivery).
    const grouped = await prisma.ball.groupBy({
      by: ["innings"],
      where: { matchId: match.id },
      _sum: { totalRuns: true },
      _count: { _all: true },
    });

    // Wickets per innings.
    const wicketGroups = await prisma.ball.groupBy({
      by: ["innings"],
      where: { matchId: match.id, isWicket: true },
      _count: { _all: true },
    });

    // Legal balls per innings (for overs/run rate).
    const legalGroups = await prisma.ball.groupBy({
      by: ["innings"],
      where: { matchId: match.id, isLegal: true },
      _count: { _all: true },
    });

    const wicketByInnings = new Map(wicketGroups.map((g) => [g.innings, g._count._all]));
    const legalByInnings = new Map(legalGroups.map((g) => [g.innings, g._count._all]));

    // Batting team per innings (groupBy innings+battingTeam; one row per innings).
    const teamGroups = await prisma.ball.groupBy({
      by: ["innings", "battingTeam"],
      where: { matchId: match.id },
      _count: { _all: true },
    });
    const teamByInnings = new Map(
      teamGroups.map((g) => [g.innings, g.battingTeam])
    );

    const innings = grouped.map((g) => {
      const inningsNumber = g.innings;
      const totalRuns = g._sum.totalRuns ?? 0;
      const legalBalls = legalByInnings.get(inningsNumber) ?? 0;
      const wickets = wicketByInnings.get(inningsNumber) ?? 0;
      return {
        innings: inningsNumber,
        battingTeam: teamByInnings.get(inningsNumber) || null,
        runs: totalRuns,
        wickets,
        legalBalls,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
        runRate: legalBalls > 0 ? Number((totalRuns / (legalBalls / 6)).toFixed(2)) : 0,
      };
    });

    const recentBalls = await prisma.ball.findMany({
      where: { matchId: match.id },
      orderBy: { seq: "desc" },
      take: 10,
      select: {
        seq: true,
        innings: true,
        over: true,
        ballInOver: true,
        battingTeam: true,
        batter: true,
        bowler: true,
        runsBatter: true,
        extras: true,
        totalRuns: true,
        extraType: true,
        isLegal: true,
        isWicket: true,
        wicketType: true,
        commentary: true,
      },
    });

    const latestSeq = recentBalls.length > 0 ? recentBalls[0].seq : 0;

    const summaries = await prisma.inningsSummary.findMany({
      where: { matchId: match.id },
      orderBy: { innings: "asc" },
    });

    return res.status(200).json({
      match: cleanMatch(match),
      innings,
      latestBalls: recentBalls.length > 0 ? [recentBalls[0]] : [],
      latestSeq,
      recentBalls: recentBalls.reverse(),
      summaries,
    });
  } catch (error) {
    console.error("Live match error:", error);
    return res.status(500).json({ error: "Unable to retrieve live match" });
  }
});

// GET /api/matches/:id/commentary
// Get recent commentary with delivery details
router.get("/:id/commentary", async (req, res) => {
  try {
    const balls = await prisma.ball.findMany({
      where: {
        matchId: req.params.id,
        commentary: { not: null },
      },
      orderBy: { seq: "desc" },
      take: 10,
      select: {
        seq: true,
        innings: true,
        over: true,
        ballInOver: true,
        battingTeam: true,
        batter: true,
        bowler: true,
        runsBatter: true,
        extras: true,
        totalRuns: true,
        extraType: true,
        isLegal: true,
        isWicket: true,
        wicketType: true,
        commentary: true,
      },
    });

    return res.json({ commentaries: balls });
  } catch (error) {
    console.error("Commentary history error:", error);
    return res.status(500).json({
      error: "Could not load commentary",
    });
  }
});

// GET /api/matches/:id
// Get one match
router.get("/:id", async (req, res) => {
  try {
    const match = await prisma.match.findUnique({
      where: { id: req.params.id },
    });

    if (!match) {
      return res.status(404).json({
        error: "Match not found",
      });
    }

    return res.status(200).json({ match });
  } catch (error) {
    console.error("Get match error:", error);
    return res.status(500).json({
      error: "Unable to retrieve match",
    });
  }
});

// GET /api/matches/:id/balls?since=0
// Get deliveries with seq greater than since
router.get("/:id/balls", async (req, res) => {
  try {
    const matchId = req.params.id;
    const since = req.query.since ?? "0";

    if (!/^\d+$/.test(String(since))) {
      return res.status(400).json({
        error: "since must be a non-negative integer",
      });
    }

    const sequence = Number(since);

    if (!Number.isSafeInteger(sequence)) {
      return res.status(400).json({
        error: "since is outside the supported range",
      });
    }

    const matchExists = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });

    if (!matchExists) {
      return res.status(404).json({
        error: "Match not found",
      });
    }

    const balls = await prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: sequence },
      },
      orderBy: { seq: "asc" },
    });

    return res.status(200).json({ balls });
  } catch (error) {
    console.error("Get balls error:", error);
    return res.status(500).json({
      error: "Unable to retrieve ball data",
    });
  }
});

// GET /api/matches/:id/balls/latest
// Get the complete latest delivery for animation
router.get("/:id/balls/latest", async (req, res) => {
  try {
    const ball = await prisma.ball.findFirst({
      where: { matchId: req.params.id },
      orderBy: { seq: "desc" },
      select: {
        seq: true,
        innings: true,
        over: true,
        ballInOver: true,
        battingTeam: true,
        batter: true,
        bowler: true,
        runsBatter: true,
        extras: true,
        totalRuns: true,
        extraType: true,
        isLegal: true,
        isWicket: true,
        wicketType: true,
        commentary: true,
      },
    });

    if (!ball) {
      return res.status(404).json({
        error: "No balls found",
      });
    }

    return res.json({ ball });
  } catch (error) {
    console.error("Latest ball error:", error);
    return res.status(500).json({
      error: "Could not fetch latest ball",
    });
  }
});

// GET /api/matches/:id/score
// Calculate score from stored deliveries
router.get("/:id/score", async (req, res) => {
  try {
    const match = await prisma.match.findUnique({
      where: { id: req.params.id },
    });

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const balls = await prisma.ball.findMany({
      where: { matchId: match.id },
      orderBy: [
        { innings: "asc" },
        { seq: "asc" },
      ],
    });

    const inningsScores = {};

    for (const ball of balls) {
      const n = ball.innings;

      if (!inningsScores[n]) {
        inningsScores[n] = {
          innings: n,
          battingTeam: ball.battingTeam,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          overs: "0.0",
          runRate: 0,
          batting: {},
          bowling: {},
          extras: {
            total: 0,
            wides: 0,
            noBalls: 0,
            byes: 0,
            legByes: 0,
            other: 0,
          },
          fallOfWickets: [],
        };
      }

      const score = inningsScores[n];
      const batterName = ball.batter || "Unknown Batter";
      const bowlerName = ball.bowler || "Unknown Bowler";
      const extraType = (ball.extraType || "").toLowerCase();

      score.runs += ball.totalRuns;

      if (ball.isLegal) {
        score.legalBalls++;
      }

      if (!score.batting[batterName]) {
        score.batting[batterName] = {
          batter: batterName,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
        };
      }

      const batter = score.batting[batterName];

      batter.runs += ball.runsBatter;

      if (!extraType.includes("wide")) {
        batter.balls++;
      }

      if (ball.runsBatter === 4) batter.fours++;
      if (ball.runsBatter === 6) batter.sixes++;

      if (!score.bowling[bowlerName]) {
        score.bowling[bowlerName] = {
          bowler: bowlerName,
          balls: 0,
          runs: 0,
          wickets: 0,
          overs: "0.0",
          economy: 0,
        };
      }

      const bowler = score.bowling[bowlerName];

      if (ball.isLegal) {
        bowler.balls++;
      }

      const isBye =
        extraType.includes("bye") &&
        !extraType.includes("leg");

      const isLegBye = extraType.includes("leg");

      if (!isBye && !isLegBye) {
        bowler.runs += ball.totalRuns;
      }

      const wicketType = (ball.wicketType || "").toLowerCase();

      const bowlerCreditedWicket =
        ball.isWicket &&
        ![
          "run out",
          "runout",
          "retired hurt",
          "obstructing the field",
        ].includes(wicketType);

      if (bowlerCreditedWicket) {
        bowler.wickets++;
      }

      if (ball.extras > 0) {
        score.extras.total += ball.extras;

        if (extraType.includes("wide")) {
          score.extras.wides += ball.extras;
        } else if (extraType.includes("no")) {
          score.extras.noBalls += ball.extras;
        } else if (isLegBye) {
          score.extras.legByes += ball.extras;
        } else if (isBye) {
          score.extras.byes += ball.extras;
        } else {
          score.extras.other += ball.extras;
        }
      }

      if (ball.isWicket) {
        score.wickets++;

        const legalBallsBeforeWicket = await prisma.ball.count({
          where: {
            matchId: req.params.id,
            innings: ball.innings,
            isLegal: true,
            seq: { lte: ball.seq },
          },
        });

        const completedOvers = Math.floor(
          legalBallsBeforeWicket / 6
        );

        const ballsInOver = legalBallsBeforeWicket % 6;

        score.fallOfWickets.push({
          wicket: score.wickets,
          score: score.runs,
          batter: batterName,
          over: `${completedOvers}.${ballsInOver}`,
          wicketType: ball.wicketType || "Unknown",
        });
      }
    }

    for (const score of Object.values(inningsScores)) {
      const completedOvers = Math.floor(score.legalBalls / 6);
      const remainingBalls = score.legalBalls % 6;

      score.overs = `${completedOvers}.${remainingBalls}`;

      score.runRate = score.legalBalls > 0
        ? Number(
            (score.runs / (score.legalBalls / 6)).toFixed(2)
          )
        : 0;

      for (const batter of Object.values(score.batting)) {
        batter.strikeRate = batter.balls > 0
          ? Number(
              (batter.runs / batter.balls * 100).toFixed(2)
            )
          : 0;
      }

      for (const bowler of Object.values(score.bowling)) {
        bowler.overs =
          `${Math.floor(bowler.balls / 6)}.${bowler.balls % 6}`;

        bowler.economy = bowler.balls > 0
          ? Number(
              (bowler.runs / (bowler.balls / 6)).toFixed(2)
            )
          : 0;
      }

      score.batting = Object.values(score.batting);
      score.bowling = Object.values(score.bowling);
    }
    // Recover winner/result if missing in a completed match
let winner = match.winner;
let result = match.result;

if (match.status === "completed" && (!winner || !result)) {
  const firstInnings = inningsScores[1];
  const secondInnings = inningsScores[2];

  if (firstInnings && secondInnings) {
    if (secondInnings.runs > firstInnings.runs) {
      winner = match.teamB;
      result = `${match.teamB} won by ${10 - secondInnings.wickets} wickets`;
    } else if (firstInnings.runs > secondInnings.runs) {
      winner = match.teamA;
      result = `${match.teamA} won by ${firstInnings.runs - secondInnings.runs} runs`;
    } else {
      result = "Match tied";
    }

    await prisma.match.update({
      where: { id: match.id },
      data: { winner, result },
    });
  }
}
    const summaries = await prisma.inningsSummary.findMany({
      where: { matchId: match.id },
      orderBy: { innings: "asc" },
    });

    return res.status(200).json({
      match: {
        id: match.id,
        teamA: match.teamA,
        teamB: match.teamB,
        status: match.status,
        currentInnings: match.currentInnings,
        winner,
        result,
      },
      innings: Object.values(inningsScores),
      summaries,
    });
  } catch (error) {
    console.error("Get score error:", error);

    return res.status(500).json({
      error: "Unable to calculate score",
    });
  }
});

// POST /api/matches/:id/predictions
// Submit prediction for next unstarted over
router.post("/:id/predictions", authenticateToken, predictLimiter, async (req, res) => {
  try {
    const matchId = req.params.id;
    const userId = req.user.id;
    const { innings, over, bucket } = req.body;

    const validBuckets = ["0-5", "6-10", "11+"];

    if (
      !Number.isSafeInteger(innings) ||
      innings < 1 ||
      !Number.isSafeInteger(over) ||
      over < 0 ||
      !validBuckets.includes(bucket)
    ) {
      return res.status(400).json({
        error: "Invalid innings, over, or prediction bucket",
      });
    }

    const match = await prisma.match.findUnique({
      where: { id: matchId },
    });

    if (!match) {
      return res.status(404).json({
        error: "Match not found",
      });
    }

    if (match.status !== "live") {
      return res.status(409).json({
        error: "Predictions are only available for live matches",
      });
    }

    if (innings !== match.currentInnings) {
      return res.status(409).json({
        error: "Prediction must be for the current innings",
      });
    }

    const latestBall = await prisma.ball.findFirst({
      where: { matchId, innings },
      orderBy: [
        { over: "desc" },
        { seq: "desc" },
      ],
    });

    const nextOver = latestBall ? latestBall.over + 1 : 0;

    if (over !== nextOver) {
      return res.status(409).json({
        error: "This over has already started or is not the next over",
        nextOver,
      });
    }

    const existingBall = await prisma.ball.findFirst({
      where: { matchId, innings, over },
    });

    if (existingBall) {
      return res.status(409).json({
        error: "Predictions for this over are locked",
      });
    }

    const prediction = await prisma.prediction.create({
      data: {
        userId,
        matchId,
        innings,
        over,
        bucket,
      },
    });

    return res.status(201).json({
      message: "Prediction submitted successfully",
      prediction,
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        error: "You have already predicted for this over",
      });
    }

    console.error("Submit prediction error:", error);

    return res.status(500).json({
      error: "Unable to submit prediction",
    });
  }
});

// GET /api/matches/:id/leaderboard
// Get match leaderboard
router.get("/:id/leaderboard", async (req, res) => {
  try {
    const matchId = req.params.id;

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });

    if (!match) {
      return res.status(404).json({
        error: "Match not found",
      });
    }

    const predictions = await prisma.prediction.findMany({
      where: { matchId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    const scores = new Map();

    for (const prediction of predictions) {
      const userId = prediction.userId;

      if (!scores.has(userId)) {
        scores.set(userId, {
          userId,
          name: prediction.user.name,
          points: 0,
          predictions: 0,
          correctPredictions: 0,
        });
      }

      const entry = scores.get(userId);

      entry.points += prediction.points;
      entry.predictions++;

      if (prediction.points === 10) {
        entry.correctPredictions++;
      }
    }

    const leaderboard = Array.from(scores.values())
      .sort((a, b) => {
        if (b.points !== a.points) {
          return b.points - a.points;
        }

        return a.name.localeCompare(b.name);
      })
      .map((entry, index) => ({
        rank: index + 1,
        ...entry,
      }));

    return res.status(200).json({ leaderboard });
  } catch (error) {
    console.error("Leaderboard error:", error);

    return res.status(500).json({
      error: "Unable to retrieve leaderboard",
    });
  }
});

// POST /api/matches/:id/ask
router.post("/:id/ask", askLimiter, async (req, res) => {
  try {
    const { question } = req.body || {};

    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.length > 500
    ) {
      return res.status(400).json({
        error: "Question is required and must be under 500 characters.",
      });
    }

    const clean = question
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .trim();

    if (clean.length === 0) {
      return res.status(400).json({ error: "Question contains invalid characters." });
    }

    const result = await askMatchQuestion(req.params.id, clean);

    return res.status(200).json(result);
  } catch (error) {
    console.error("Ask Match error:", error.message);

    if (error.message === "Match not found") {
      return res.status(404).json({ error: error.message });
    }

    return res.status(500).json({
      error: "Unable to answer your question right now.",
    });
  }
});


// GET /api/matches/:id/simulator/status
router.get(
  "/:id/simulator/status",
  authenticateToken,
  requireAdminDb,
  async (req, res) => {
    try {
      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
        select: { id: true, status: true },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      return res.json({
        matchId: match.id,
        matchStatus: match.status,
        ...getMatchSimulatorStatus(match.id),
      });
    } catch (error) {
      console.error("Simulator status error:", error);
      return res.status(500).json({ error: "Unable to get simulator status" });
    }
  }
);

// POST /api/matches/:id/simulator/start
router.post(
  "/:id/simulator/start",
  authenticateToken,
  requireAdminDb,
  adminWriteLimiter,
  async (req, res) => {
    try {
      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      if (match.status === "completed") {
        return res.status(400).json({
          error: "Cannot start a completed match",
        });
      }

      const result = await startMatchSimulator(
        match.id,
        req.app.locals.broadcastBall
      );

      return res.json({
        message: "Match simulator started successfully",
        matchId: match.id,
        ...result,
      });
    } catch (error) {
      console.error("Simulator start error:", error);
      return res.status(500).json({
        error: error.message || "Unable to start simulator",
      });
    }
  }
);

// POST /api/matches/:id/simulator/stop
router.post(
  "/:id/simulator/stop",
  authenticateToken,
  requireAdminDb,
  adminWriteLimiter,
  async (req, res) => {
    try {
      const match = await prisma.match.findUnique({
        where: { id: req.params.id },
        select: { id: true },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      const result = stopMatchSimulator(match.id);

      return res.json({
        message: "Match simulator stopped",
        matchId: match.id,
        ...result,
      });
    } catch (error) {
      console.error("Simulator stop error:", error);
      return res.status(500).json({
        error: "Unable to stop simulator",
      });
    }
  }
);


export default router;
