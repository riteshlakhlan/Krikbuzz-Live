import { scoreCompletedOver } from "./prediction.service.js";
import { prisma } from "../config/prisma.js";
import { generateBallCommentary } from "./commentary.service.js";

const MATCH_ID = "demo";
const TEAM_PLAYERS = {
  India: {
    batters: [
      "Rohit Sharma",
      "Virat Kohli",
      "Shubman Gill",
      "KL Rahul",
      "Suryakumar Yadav",
      "Hardik Pandya",
      "Ravindra Jadeja",
      "Axar Patel",
      "Jasprit Bumrah",
      "Mohammed Siraj",
      "Kuldeep Yadav",
    ],
    bowlers: [
      "Jasprit Bumrah",
      "Mohammed Siraj",
      "Kuldeep Yadav",
      "Hardik Pandya",
      "Ravindra Jadeja",
      "Axar Patel",
    ],
  },

  Australia: {
    batters: [
      "Travis Head",
      "David Warner",
      "Steve Smith",
      "Marnus Labuschagne",
      "Mitchell Marsh",
      "Glenn Maxwell",
      "Alex Carey",
      "Pat Cummins",
      "Mitchell Starc",
      "Josh Hazlewood",
      "Adam Zampa",
    ],
    bowlers: [
      "Pat Cummins",
      "Mitchell Starc",
      "Josh Hazlewood",
      "Adam Zampa",
      "Mitchell Marsh",
      "Glenn Maxwell",
      "Travis Head",
    ],
  },
};

function getPlayerForDelivery(team, type, innings, over) {
  const players = TEAM_PLAYERS[team]?.[type];

  if (!players || players.length === 0) {
    return type === "batters" ? "Demo Batter" : "Demo Bowler";
  }

  const index =
    type === "batters"
      ? Math.floor(over / 3) % players.length
      : Math.floor(over / 2 + innings) % players.length;

  return players[index];
}
const BALL_INTERVAL = 3000;
const MAX_LEGAL_BALLS = 120; // 20 overs
const inningsState = new Map();
const bowlingState = new Map();


function initializeInnings(innings, battingTeam) {
  const players = TEAM_PLAYERS[battingTeam].batters;

  inningsState.set(innings, {
    strikerIndex: 0,
    nonStrikerIndex: 1,
    nextBatterIndex: 2,
    currentBowlerIndex: 0,
    battingTeam,
    players,
  });
}

async function restoreInningsState(tx, innings, battingTeam) {
  const players = TEAM_PLAYERS[battingTeam].batters;

  const balls = await tx.ball.findMany({
    where: {
      matchId: MATCH_ID,
      innings,
    },
    orderBy: {
      seq: "asc",
    },
    select: {
      batter: true,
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
    currentBowlerIndex: 0,
    battingTeam,
    players,
  };

  for (const ball of balls) {
    if (ball.isWicket) {
      if (state.nextBatterIndex < players.length) {
        state.strikerIndex = state.nextBatterIndex;
        state.nextBatterIndex++;
      }
    } else if (ball.runsBatter % 2 === 1) {
      [state.strikerIndex, state.nonStrikerIndex] = [
        state.nonStrikerIndex,
        state.strikerIndex,
      ];
    }

    if (ball.isLegal && ball.ballInOver === 6) {
      [state.strikerIndex, state.nonStrikerIndex] = [
        state.nonStrikerIndex,
        state.strikerIndex,
      ];
    }
  }

  inningsState.set(innings, state);
}
async function restoreBowlingState(tx, innings, bowlingPlayers) {
  const balls = await tx.ball.findMany({
    where: {
      matchId: MATCH_ID,
      innings,
    },
    orderBy: {
      seq: "asc",
    },
    select: {
      over: true,
      bowler: true,
    },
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
    where: {
      matchId: MATCH_ID,
      innings,
      isLegal: true,
    },
  });

  const currentOver = Math.floor(legalBalls / 6);
  const currentBowler = bowlerByOver.get(currentOver) || null;
  const lastBowler = bowlerByOver.get(currentOver - 1) || null;

  bowlingState.set(innings, {
    oversByBowler,
    lastBowler,
    currentOver: currentBowler ? currentOver : -1,
    currentBowler,
  });
}

function selectBowler(innings, over, bowlingPlayers) {
  if (!bowlingState.has(innings)) {
    bowlingState.set(innings, {
      oversByBowler: {},
      lastBowler: null,
      currentOver: -1,
      currentBowler: null,
    });
  }

  const state = bowlingState.get(innings);

  // Continue with the same bowler during the current over.
  if (state.currentOver === over) {
    const currentBowlerOvers =
      state.oversByBowler[state.currentBowler] || 0;

    if (currentBowlerOvers > 4) {
      throw new Error(
        `Bowling limit exceeded: ${state.currentBowler}`
      );
    }

    return state.currentBowler;
  }

  // Select a new bowler for the next over.
  const availableBowlers = bowlingPlayers.filter(
    (player) =>
      player !== state.lastBowler &&
      (state.oversByBowler[player] || 0) < 4
  );

  if (availableBowlers.length === 0) {
    console.warn("No eligible bowler available. Using Demo Bowler.");

    state.currentOver = over;
    state.currentBowler = "Demo Bowler";
    state.lastBowler = "Demo Bowler";

    return "Demo Bowler";
  }

  const selectedBowler =
    availableBowlers[over % availableBowlers.length];

  state.oversByBowler[selectedBowler] =
    (state.oversByBowler[selectedBowler] || 0) + 1;

  state.lastBowler = selectedBowler;
  state.currentOver = over;
  state.currentBowler = selectedBowler;

  return selectedBowler;
}


function updateInningsState(ball) {
  const state = inningsState.get(ball.innings);

  if (!state) return;

  // Handle wicket: replace the dismissed striker.
  if (ball.isWicket) {
    if (state.nextBatterIndex < state.players.length) {
      state.strikerIndex = state.nextBatterIndex;
      state.nextBatterIndex++;
    }
  } else {
    // Rotate strike when batters score an odd number of runs.
    if (ball.runsBatter % 2 === 1) {
      [state.strikerIndex, state.nonStrikerIndex] = [
        state.nonStrikerIndex,
        state.strikerIndex,
      ];
    }
  }

  // Change ends after the sixth legal delivery.
  if (ball.isLegal && ball.ballInOver === 6) {
    [state.strikerIndex, state.nonStrikerIndex] = [
      state.nonStrikerIndex,
      state.strikerIndex,
    ];
  }
}

let simulatorRunning = false;
let simulatorTimer = null;
let simulatorBroadcast = null;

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


async function createNextBall(broadcastBall) {
  const newBall = await prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: MATCH_ID },
    });

    if (!match) {
      throw new Error("Demo match was not found");
    }

    if (match.status === "completed") {
      return null;
    }

    const latestBall = await tx.ball.findFirst({
      where: { matchId: MATCH_ID },
      orderBy: { seq: "desc" },
    });

    let innings = match.currentInnings;

    if (innings !== 1 && innings !== 2) {
      throw new Error(`Invalid innings number: ${innings}`);
    }

    const legalBallCount = await tx.ball.count({
      where: {
        matchId: MATCH_ID,
        innings,
        isLegal: true,
      },
    });

    const wicketCount = await tx.ball.count({
      where: {
        matchId: MATCH_ID,
        innings,
        isWicket: true,
      },
    });

    // Check whether the current innings has finished.
    if (
      legalBallCount >= MAX_LEGAL_BALLS ||
      wicketCount >= 10
    ) {
      if (innings === 1) {
        innings = 2;

        await tx.match.update({
          where: { id: MATCH_ID },
          data: { currentInnings: 2 },
        });

        console.log("First innings completed. Starting second innings.");
      } else {
        // Second innings completed: calculate the final result.
        const firstInnings = await tx.ball.aggregate({
          where: {
            matchId: MATCH_ID,
            innings: 1,
          },
          _sum: { totalRuns: true },
        });

        const secondInnings = await tx.ball.aggregate({
          where: {
            matchId: MATCH_ID,
            innings: 2,
          },
          _sum: { totalRuns: true },
        });

        const secondInningsWickets = await tx.ball.count({
          where: {
            matchId: MATCH_ID,
            innings: 2,
            isWicket: true,
          },
        });

        const teamARuns = firstInnings._sum.totalRuns ?? 0;
        const teamBRuns = secondInnings._sum.totalRuns ?? 0;

        let winner = null;
        let result;

        if (teamBRuns > teamARuns) {
          winner = match.teamB;
          const wicketsRemaining = 10 - secondInningsWickets;
          result = `${match.teamB} won by ${wicketsRemaining} wickets`;
        } else if (teamARuns > teamBRuns) {
          winner = match.teamA;
          result = `${match.teamA} won by ${teamARuns - teamBRuns} runs`;
        } else {
          result = "Match tied";
        }

        await tx.match.update({
          where: { id: MATCH_ID },
          data: {
            status: "completed",
            currentInnings: 2,
            winner,
            result,
          },
        });

        console.log(`MATCH COMPLETED: ${result}`);
        return null;
      }
    }

    const ballsInInnings = await tx.ball.count({
      where: {
        matchId: MATCH_ID,
        innings,
        isLegal: true,
      },
    });

    const wicketsInInnings = await tx.ball.count({
      where: {
        matchId: MATCH_ID,
        innings,
        isWicket: true,
      },
    });

    if (wicketsInInnings >= 10) {
      throw new Error("Innings is already completed");
    }

    const over = Math.floor(ballsInInnings / 6);
    const ballInOver = (ballsInInnings % 6) + 1;

    const delivery = generateDelivery();

    const battingTeam =
      innings % 2 === 1 ? match.teamA : match.teamB;

    if (!inningsState.has(innings)) {
      await restoreInningsState(tx, innings, battingTeam);
    }

    const state = inningsState.get(innings);

    const bowlingTeam =
      battingTeam === "India" ? "Australia" : "India";

    const bowlingPlayers = TEAM_PLAYERS[bowlingTeam].bowlers;

    if (!bowlingState.has(innings)) {
      await restoreBowlingState(tx, innings, bowlingPlayers);
    }

    const batter = state.players[state.strikerIndex];

    const bowler = selectBowler(
      innings,
      over,
      bowlingPlayers
    );

    // Save the ball before checking the chase target.
    const ball = await tx.ball.create({
      data: {
        matchId: MATCH_ID,
        seq: (latestBall?.seq ?? 0) + 1,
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

    // Check whether Australia has reached India's target.
    if (innings === 2) {
      const firstInnings = await tx.ball.aggregate({
        where: {
          matchId: MATCH_ID,
          innings: 1,
        },
        _sum: { totalRuns: true },
      });

      const secondInnings = await tx.ball.aggregate({
        where: {
          matchId: MATCH_ID,
          innings: 2,
        },
        _sum: { totalRuns: true },
      });

      const teamARuns = firstInnings._sum.totalRuns ?? 0;
      const teamBRuns = secondInnings._sum.totalRuns ?? 0;

      if (teamBRuns > teamARuns) {
        const wicketsLost = await tx.ball.count({
          where: {
            matchId: MATCH_ID,
            innings: 2,
            isWicket: true,
          },
        });

        const wicketsRemaining = 10 - wicketsLost;

        const result =
          `${match.teamB} won by ${wicketsRemaining} wickets`;

        await tx.match.update({
          where: { id: MATCH_ID },
          data: {
            status: "completed",
            currentInnings: 2,
            winner: match.teamB,
            result,
          },
        });

        console.log(`MATCH COMPLETED: ${result}`);
      }
    }

    return ball;
  });

  if (!newBall) {
    return null;
  }

  // Update batting state after the ball is saved.
  updateInningsState(newBall);

  // Broadcast the saved ball.
  broadcastBall(newBall);

  // Generate commentary asynchronously.
  generateBallCommentary(newBall);

  // Score predictions after the sixth legal delivery.
  if (newBall.isLegal && newBall.ballInOver === 6) {
    scoreCompletedOver(
      newBall.matchId,
      newBall.innings,
      newBall.over
    ).catch((error) => {
      console.error("Prediction scoring error:", error);
    });
  }

  console.log(
    `Ball ${newBall.seq}: ${newBall.battingTeam} | ` +
    `${newBall.innings}.${newBall.over + 1}.${newBall.ballInOver} | ` +
    `Batter: ${newBall.batter} | ` +
    `Bowler: ${newBall.bowler} | ` +
    `${newBall.totalRuns} run(s)` +
    (newBall.isWicket ? " | WICKET!" : "")
  );

  return newBall;
}



export async function startDemoSimulator(broadcastBall) {
  if (typeof broadcastBall !== "function") {
    throw new Error("WebSocket broadcast function is required");
  }

  if (simulatorRunning) {
    console.log("Demo simulator is already running");
    return;
  }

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

if (match.status === "completed") {
  console.log(
    "Demo match is completed. Reset it before starting a new match."
  );
  return;
}

if (match.status === "scheduled") {
  await prisma.match.update({
    where: { id: MATCH_ID },
    data: { status: "live" },
  });
}

  simulatorBroadcast = broadcastBall;
  simulatorRunning = true;

  console.log("Demo match ready: India vs Australia (ID: demo)");
  console.log("Demo simulator started");

  
async function runNextBall() {
  if (!simulatorRunning) return;

  try {
    const ball = await createNextBall(simulatorBroadcast);

    // Match completed: stop the simulator.
    if (!ball) {
      stopDemoSimulator();
      return;
    }
  } catch (error) {
    console.error("Demo simulator error:", error);
  }

  if (simulatorRunning) {
    simulatorTimer = setTimeout(runNextBall, BALL_INTERVAL);
  }
}


  runNextBall();
}

export function stopDemoSimulator() {
  if (!simulatorRunning) {
    console.log("Demo simulator is already stopped");
    return;
  }

  simulatorRunning = false;

  if (simulatorTimer) {
    clearTimeout(simulatorTimer);
    simulatorTimer = null;
  }

  console.log("Demo simulator stopped");
}

export function getSimulatorStatus() {
  return {
    running: simulatorRunning,
  };
}
