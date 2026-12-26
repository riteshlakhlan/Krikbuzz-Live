
import { scoreCompletedOver } from "./prediction.service.js";
import { prisma } from "../config/prisma.js";
import { generateBallCommentary } from "./commentary.service.js";

const MATCH_ID = "demo";
const BALL_INTERVAL = 3000;
const MAX_LEGAL_BALLS = 120;

const TEAM_PLAYERS = {
  India: {
    batters: [
      "Rohit Sharma", "Virat Kohli", "Shubman Gill",
      "KL Rahul", "Suryakumar Yadav", "Hardik Pandya",
      "Ravindra Jadeja", "Axar Patel", "Jasprit Bumrah",
      "Mohammed Siraj", "Kuldeep Yadav",
    ],
    bowlers: [
      "Jasprit Bumrah", "Mohammed Siraj", "Kuldeep Yadav",
      "Hardik Pandya", "Ravindra Jadeja", "Axar Patel",
    ],
  },
  Australia: {
    batters: [
      "Travis Head", "David Warner", "Steve Smith",
      "Marnus Labuschagne", "Mitchell Marsh", "Glenn Maxwell",
      "Alex Carey", "Pat Cummins", "Mitchell Starc",
      "Josh Hazlewood", "Adam Zampa",
    ],
    bowlers: [
      "Pat Cummins", "Mitchell Starc", "Josh Hazlewood",
      "Adam Zampa", "Mitchell Marsh", "Glenn Maxwell",
      "Travis Head",
    ],
  },
};

// Each match has independent timers and innings states.
const simulators = new Map();
const inningsState = new Map();
const bowlingState = new Map();

function stateKey(matchId, innings) {
  return `${matchId}:${innings}`;
}

function getPlayers(team, type) {
  const knownPlayers = TEAM_PLAYERS[team]?.[type];

  if (knownPlayers?.length) return knownPlayers;

  const label = type === "batters" ? "Batter" : "Bowler";

  return Array.from(
    { length: 11 },
    (_, index) => `${team} ${label} ${index + 1}`
  );
}

function initializeInnings(matchId, innings, battingTeam) {
  const players = getPlayers(battingTeam, "batters");

  inningsState.set(stateKey(matchId, innings), {
    strikerIndex: 0,
    nonStrikerIndex: 1,
    nextBatterIndex: 2,
    battingTeam,
    players,
  });
}

async function restoreInningsState(tx, matchId, innings, battingTeam) {
  const players = getPlayers(battingTeam, "batters");

  const balls = await tx.ball.findMany({
    where: { matchId, innings },
    orderBy: { seq: "asc" },
    select: {
      runsBatter: true,
      isWicket: true,
      isLegal: true,
      ballInOver: true,
    },
  });

  const state = {
    strikerIndex: 0,
    nonStrikerIndex: 1,
    nextBatterIndex: 2,
    battingTeam,
    players,
  };

  for (const ball of balls) {
    if (ball.isWicket) {
      if (state.nextBatterIndex < players.length) {
        state.strikerIndex = state.nextBatterIndex++;
      }
    } else if (ball.runsBatter % 2 === 1) {
      [state.strikerIndex, state.nonStrikerIndex] =
        [state.nonStrikerIndex, state.strikerIndex];
    }

    if (ball.isLegal && ball.ballInOver === 6) {
      [state.strikerIndex, state.nonStrikerIndex] =
        [state.nonStrikerIndex, state.strikerIndex];
    }
  }

  inningsState.set(stateKey(matchId, innings), state);
}

async function restoreBowlingState(tx, matchId, innings) {
  const balls = await tx.ball.findMany({
    where: { matchId, innings },
    orderBy: { seq: "asc" },
    select: { over: true, bowler: true },
  });

  const oversByBowler = {};
  const bowlerByOver = new Map();

  for (const ball of balls) {
    bowlerByOver.set(ball.over, ball.bowler);
  }

  for (const bowler of bowlerByOver.values()) {
    oversByBowler[bowler] = (oversByBowler[bowler] || 0) + 1;
  }

  const legalBalls = await tx.ball.count({
    where: { matchId, innings, isLegal: true },
  });

  const currentOver = Math.floor(legalBalls / 6);
  const currentBowler = bowlerByOver.get(currentOver) || null;

  bowlingState.set(stateKey(matchId, innings), {
    oversByBowler,
    lastBowler: bowlerByOver.get(currentOver - 1) || null,
    currentOver: currentBowler ? currentOver : -1,
    currentBowler,
  });
}

function selectBowler(matchId, innings, over, bowlingPlayers) {
  const key = stateKey(matchId, innings);

  if (!bowlingState.has(key)) {
    bowlingState.set(key, {
      oversByBowler: {},
      lastBowler: null,
      currentOver: -1,
      currentBowler: null,
    });
  }

  const state = bowlingState.get(key);

  if (state.currentOver === over) {
    return state.currentBowler;
  }

  const available = bowlingPlayers.filter(
    (player) =>
      player !== state.lastBowler &&
      (state.oversByBowler[player] || 0) < 4
  );

  // Fallback for unusual bowling configurations.
  const selectedPool = available.length
    ? available
    : bowlingPlayers.filter(
        (player) => (state.oversByBowler[player] || 0) < 4
      );

  if (!selectedPool.length) {
    throw new Error("No eligible bowler available");
  }

  const selected = selectedPool[over % selectedPool.length];

  state.oversByBowler[selected] =
    (state.oversByBowler[selected] || 0) + 1;

  state.lastBowler = selected;
  state.currentOver = over;
  state.currentBowler = selected;

  return selected;
}

function updateInningsState(matchId, ball) {
  const state = inningsState.get(
    stateKey(matchId, ball.innings)
  );

  if (!state) return;

  if (ball.isWicket) {
    if (state.nextBatterIndex < state.players.length) {
      state.strikerIndex = state.nextBatterIndex++;
    }
  } else if (ball.runsBatter % 2 === 1) {
    [state.strikerIndex, state.nonStrikerIndex] =
      [state.nonStrikerIndex, state.strikerIndex];
  }

  if (ball.isLegal && ball.ballInOver === 6) {
    [state.strikerIndex, state.nonStrikerIndex] =
      [state.nonStrikerIndex, state.strikerIndex];
  }
}

function generateDelivery() {
  const value = Math.random();

  if (value < 0.04) {
    return {
      runsBatter: 0,
      extras: 1,
      totalRuns: 1,
      extraType: "wide",
      isLegal: false,
      isWicket: false,
    };
  }

  if (value < 0.07) {
    return {
      runsBatter: 0,
      extras: 1,
      totalRuns: 1,
      extraType: "no-ball",
      isLegal: false,
      isWicket: false,
    };
  }

  if (value < 0.10) {
    return {
      runsBatter: 0,
      extras: 0,
      totalRuns: 0,
      extraType: null,
      isLegal: true,
      isWicket: true,
      wicketType: "bowled",
    };
  }

  const runs = [0, 0, 1, 1, 2, 3, 4, 6][
    Math.floor(Math.random() * 8)
  ];

  return {
    runsBatter: runs,
    extras: 0,
    totalRuns: runs,
    extraType: null,
    isLegal: true,
    isWicket: false,
    wicketType: null,
  };
}

async function createBallAttempt(tx, matchId) {
  const match = await tx.match.findUnique({ where: { id: matchId } });
  if (!match || match.status === "completed") return null;

  let innings = match.currentInnings;
  if (innings !== 1 && innings !== 2) {
    throw new Error("Invalid innings number: " + innings);
  }

  let legalBallCount = await tx.ball.count({ where: { matchId, innings, isLegal: true } });
  let wicketCount = await tx.ball.count({ where: { matchId, innings, isWicket: true } });

  // Move to the second innings when the first innings ends.
  if (legalBallCount >= MAX_LEGAL_BALLS || wicketCount >= 10) {
    if (innings === 1) {
      innings = 2;
      await tx.match.update({ where: { id: matchId }, data: { currentInnings: 2 } });
      console.log(matchId + ": First innings completed.");
    } else {
      const first = await tx.ball.aggregate({ where: { matchId, innings: 1 }, _sum: { totalRuns: true } });
      const second = await tx.ball.aggregate({ where: { matchId, innings: 2 }, _sum: { totalRuns: true } });
      const wickets = await tx.ball.count({ where: { matchId, innings: 2, isWicket: true } });
      const teamARuns = first._sum.totalRuns ?? 0;
      const teamBRuns = second._sum.totalRuns ?? 0;

      let winner = null;
      let result;
      if (teamBRuns > teamARuns) { winner = match.teamB; result = match.teamB + " won by " + (10 - wickets) + " wickets"; }
      else if (teamARuns > teamBRuns) { winner = match.teamA; result = match.teamA + " won by " + (teamARuns - teamBRuns) + " runs"; }
      else { result = "Match tied"; }

if (match.isDemo) {
        // Demo won/completed: mark the match complete with its result, then the
        // caller starts the NEXT demo match and bowls its first ball.
        await tx.match.update({
          where: { id: matchId },
          data: { status: "completed", winner, result },
        });
        console.log(matchId + ": DEMO COMPLETED - " + result + " (starting next match)");
        return "DEMO_COMPLETE";
      }

      await tx.match.update({ where: { id: matchId }, data: { status: "completed", winner, result } });
      console.log(matchId + ": MATCH COMPLETED - " + result);
      return null;
    }
  }

  legalBallCount = await tx.ball.count({ where: { matchId, innings, isLegal: true } });
  wicketCount = await tx.ball.count({ where: { matchId, innings, isWicket: true } });

  const battingTeam = innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = innings === 1 ? match.teamB : match.teamA;

  const key = stateKey(matchId, innings);
  if (!inningsState.has(key)) await restoreInningsState(tx, matchId, innings, battingTeam);
  if (!bowlingState.has(key)) await restoreBowlingState(tx, matchId, innings);

  const state = inningsState.get(key);
  const over = Math.floor(legalBallCount / 6);
  const ballInOver = (legalBallCount % 6) + 1;

  const delivery = generateDelivery();
  const batter = state.players[state.strikerIndex];
  const bowler = selectBowler(matchId, innings, over, getPlayers(bowlingTeam, "bowlers"));

  const latestBall = await tx.ball.findFirst({ where: { matchId }, orderBy: { seq: "desc" }, select: { seq: true } });

  return tx.ball.create({
    data: {
      matchId,
      seq: (latestBall ? latestBall.seq : 0) + 1,
      innings,
      over,
      ballInOver,
      battingTeam,
      batter,
      bowler,
      ...delivery,
      commentary: null,
    },
  });
}

async function createNextBall(matchId) {
  const before = await prisma.match.findUnique({
    where: { id: matchId },
    select: { currentInnings: true },
  });

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await prisma.$transaction((tx) => createBallAttempt(tx, matchId));

    if (result === "DEMO_COMPLETE") {
      // The demo was won: create the NEXT match and return its first ball so the
      // ticker immediately continues with a fresh match.
      return startNextDemoMatch(matchId);
    }

    if (result === "RESET") {
      void generateInningsSummaryIfReady(matchId, 2);
      continue;
    }
    if (!result) return null;        // completed or error

    updateInningsState(matchId, result);

    if (before && before.currentInnings === 1 && result.innings === 2) {
      void generateInningsSummaryIfReady(matchId, 1);
    } else if (before && before.currentInnings === 2 && result.innings === 2) {
      const after = await prisma.match.findUnique({
        where: { id: matchId },
        select: { currentInnings: true, status: true },
      });
      if (after && (after.currentInnings === 2 || after.status === "completed")) {
        void generateInningsSummaryIfReady(matchId, 2);
      }
    }

    return result;
  }

  return null;
}

// Create a fresh India vs Australia demo match and return its first ball so the
// simulator keeps going match-after-match. Returns null if it fails.
export async function startNextDemoMatch(previousMatchId) {
  try {
    const count = await prisma.match.count({ where: { isDemo: true } });
    const nextId = `demo-next-${Date.now()}-${count}`;

    await prisma.match.create({
      data: {
        id: nextId,
        teamA: "India",
        teamB: "Australia",
        venue: "Demo Cricket Stadium",
        format: "T20",
        competition: "Demo Series",
        status: "live",
        currentInnings: 1,
        isDemo: true,
        matchDate: new Date(),
        startTime: new Date(),
      },
    });

    const firstBall = await prisma.$transaction((tx) => createBallAttempt(tx, nextId));

    if (!firstBall || firstBall === "DEMO_COMPLETE" || firstBall === "RESET") {
      return null;
    }

    updateInningsState(nextId, firstBall);

    // Hand the ticker over to the new match so it keeps bowling.
    const previous = simulators.get(previousMatchId);
    if (previous) {
      previous.running = false;
      if (previous.timer) clearTimeout(previous.timer);
    }
    simulators.set(nextId, {
      running: true,
      timer: null,
      broadcastBall: previous ? previous.broadcastBall : undefined,
    });

    console.log(`Started next demo match ${nextId} (first ball seq ${firstBall.seq}).`);
    return firstBall;
  } catch (e) {
    console.error("startNextDemoMatch error:", e.message);
    return null;
  }
}

// Generate and persist an innings summary once the innings has data to summarise.
async function generateInningsSummaryIfReady(matchId, inningsNumber) {
  try {
    const balls = await prisma.ball.count({ where: { matchId, innings: inningsNumber } });
    if (balls === 0) return;
    const { generateInningsSummary } = await import("./inningsSummary.service.js");
    await generateInningsSummary(matchId, inningsNumber);
  } catch (e) {
    console.error("Failed to generate innings summary:", e.message);
  }
}
async function runNextBall(matchId) {
  const simulator = simulators.get(matchId);

  if (!simulator?.running) return;

  try {
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { status: true },
    });

    if (!match || match.status === "completed") {
      stopMatchSimulator(matchId);
      return;
    }

    const ball = await createNextBall(matchId);

    if (!ball) {
      stopMatchSimulator(matchId);
      return;
    }

    simulator.broadcastBall(ball);

    generateBallCommentary(ball);

    if (ball.isLegal && ball.ballInOver === 6) {
      scoreCompletedOver(
        ball.matchId,
        ball.innings,
        ball.over
      ).catch((error) => {
        console.error("Prediction scoring error:", error);
      });
    }

    console.log(
      `${ball.matchId} | Ball ${ball.seq} | ${ball.battingTeam} | ` +
      `Innings ${ball.innings} | Over ${ball.over}.${ball.ballInOver}`
    );

    // Reschedule against the match that actually produced the ball (this handles
    // the demo "won -> next match" handoff, where the new id takes over).
    const activeId = ball.matchId;
    const active = simulators.get(activeId);
    if (active && active.running) {
      active.timer = setTimeout(() => runNextBall(activeId), BALL_INTERVAL);
    }
  } catch (error) {
    console.error(`${matchId} simulator error:`, error);
  }
}

// Start any scheduled or live match.
export async function startMatchSimulator(matchId, broadcastBall) {
  if (typeof broadcastBall !== "function") {
    throw new Error("WebSocket broadcast function is required");
  }

  if (simulators.get(matchId)?.running) {
    return { running: true, message: "Simulator is already running" };
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new Error("Match not found");
  }

  if (match.status === "completed") {
    throw new Error("Cannot start a completed match");
  }

  if (match.status === "scheduled") {
    await prisma.match.update({
      where: { id: matchId },
      data: { status: "live" },
    });
  }

  const simulator = {
    running: true,
    timer: null,
    broadcastBall,
  };

  simulators.set(matchId, simulator);

  
  runNextBall(matchId);

  return { running: true };
}

export function stopMatchSimulator(matchId) {
  const simulator = simulators.get(matchId);

  if (!simulator) {
    return { running: false };
  }

  simulator.running = false;

  if (simulator.timer) {
    clearTimeout(simulator.timer);
  }

  simulators.delete(matchId);

  console.log(`Simulator stopped for match ${matchId}`);

  return { running: false };
}

export function getMatchSimulatorStatus(matchId) {
  return {
    running: simulators.get(matchId)?.running ?? false,
  };
}

// Existing demo functions are retained for backward compatibility.
export async function startDemoSimulator(broadcastBall) {
  const match = await prisma.match.upsert({
    where: { id: MATCH_ID },
    update: {},
    create: {
      id: MATCH_ID,
      teamA: "India",
      teamB: "Australia",
      venue: "Demo Cricket Stadium",
      status: "live",
      currentInnings: 1,
      isDemo: true,
    },
  });

  // Do not automatically restart a completed demo match.
  if (match.status === "completed") {
    console.log("Demo match is completed. Skipping simulator startup.");
    return { started: false, reason: "Match already completed" };
  }

  return startMatchSimulator(MATCH_ID, broadcastBall);
}

export function stopDemoSimulator() {
  return stopMatchSimulator(MATCH_ID);
}

export function getSimulatorStatus() {
  return getMatchSimulatorStatus(MATCH_ID);
}

// Ensure a deterministic, live India vs Australia demo match exists and is
// running so the public dashboard always has real-time data to display.
export async function ensureLiveDemoMatch(broadcastBall) {
  let match = await prisma.match.findUnique({
    where: { id: MATCH_ID },
    select: {
      id: true,
      teamA: true,
      teamB: true,
      status: true,
      isDemo: true,
    },
  });

  if (!match) {
    match = await prisma.match.upsert({
      where: { id: MATCH_ID },
      update: {},
create: {
          id: MATCH_ID,
          teamA: "India",
          teamB: "Australia",
          venue: "Demo Cricket Stadium",
          format: "T20",
          competition: "Demo Series",
          status: "live",
          currentInnings: 1,
          isDemo: true,
          matchDate: new Date(),
          startTime: new Date(),
        },
    });
  }

  const ballCount = await prisma.ball.count({ where: { matchId: match.id } });

  if (match.status === "completed" || (ballCount === 0 && match.currentInnings > 1)) {
    await prisma.ball.deleteMany({ where: { matchId: match.id } });

    await prisma.match.update({
      where: { id: match.id },
      data: {
        status: "live",
        currentInnings: 1,
        winner: null,
        result: null,
      },
    });

    match.status = "live";
    match.currentInnings = 1;
    match.winner = null;
    match.result = null;
  }

  if (match.status !== "live") {
    await prisma.match.update({
      where: { id: match.id },
      data: { status: "live" },
    });
  }

  const status = getMatchSimulatorStatus(match.id);

  if (!status.running) {
    await startMatchSimulator(match.id, broadcastBall);
  }

  return match;
}
