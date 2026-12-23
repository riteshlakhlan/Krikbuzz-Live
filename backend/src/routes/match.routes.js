
import express from "express";
import { prisma } from "../config/prisma.js";
import { authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { askMatchQuestion } from "../services/askMatch.service.js";
import {
  startDemoSimulator,
  stopDemoSimulator,
  getSimulatorStatus,
} from "../services/demoSimulator.js";

const router = express.Router();

// GET /api/matches
// Get all matches
router.get("/", async (req, res) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({ matches });
  } catch (error) {
    console.error("Get matches error:", error);
    return res.status(500).json({
      error: "Unable to retrieve matches",
    });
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
router.post("/:id/predictions", authenticateToken, async (req, res) => {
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
router.post("/:id/ask", async (req, res) => {
  try {
    const { question } = req.body;

    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.trim().length > 500
    ) {
      return res.status(400).json({
        error: "Question is required and must be under 500 characters.",
      });
    }

    const result = await askMatchQuestion(
      req.params.id,
      question.trim()
    );

    return res.status(200).json(result);
  } catch (error) {
    console.error("Ask Match error:", error);

    if (error.message === "Match not found") {
      return res.status(404).json({ error: error.message });
    }

    return res.status(500).json({
      error: "Unable to answer your question right now.",
    });
  }
});

// Admin-only: Check simulator status
router.get(
  "/:id/simulator/status",
  authenticateToken,
  requireRole("admin"),
  (req, res) => {
    if (req.params.id !== "demo") {
      return res.status(404).json({
        error: "Demo match not found",
      });
    }

    return res.json(getSimulatorStatus());
  }
);

// Admin-only: Start simulator
router.post(
  "/:id/simulator/start",
  authenticateToken,
  requireRole("admin"),
  async (req, res) => {
    try {
      if (req.params.id !== "demo") {
        return res.status(404).json({
          error: "Demo match not found",
        });
      }

      await startDemoSimulator(req.app.locals.broadcastBall);

      return res.json({
        message: "Demo simulator started",
        ...getSimulatorStatus(),
      });
    } catch (error) {
      console.error("Simulator start error:", error);

      return res.status(500).json({
        error: "Unable to start simulator",
      });
    }
  }
);

// Admin-only: Stop simulator
router.post(
  "/:id/simulator/stop",
  authenticateToken,
  requireRole("admin"),
  (req, res) => {
    if (req.params.id !== "demo") {
      return res.status(404).json({
        error: "Demo match not found",
      });
    }

    stopDemoSimulator();

    return res.json({
      message: "Demo simulator stopped",
      ...getSimulatorStatus(),
    });
  }
);

export default router;
