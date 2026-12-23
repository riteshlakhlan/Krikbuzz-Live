
import { prisma } from "../config/prisma.js";

const BUCKETS = ["0-5", "6-10", "11+"];

function getActualBucket(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

function calculatePoints(predicted, actual) {
  const predictedIndex = BUCKETS.indexOf(predicted);
  const actualIndex = BUCKETS.indexOf(actual);

  if (predictedIndex === actualIndex) {
    return 10;
  }

  if (Math.abs(predictedIndex - actualIndex) === 1) {
    return 3;
  }

  return 0;
}

export async function scoreCompletedOver(matchId, innings, over) {
  // An over is complete after six legal deliveries.
  const legalBalls = await prisma.ball.count({
    where: {
      matchId,
      innings,
      over,
      isLegal: true,
    },
  });

  if (legalBalls < 6) {
    return;
  }

  // Calculate total runs, including extras.
  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      innings,
      over,
    },
  });

  const totalRuns = balls.reduce(
    (total, ball) => total + ball.totalRuns,
    0
  );

  const actualBucket = getActualBucket(totalRuns);

  const predictions = await prisma.prediction.findMany({
    where: {
      matchId,
      innings,
      over,
      scored: false,
    },
  });

  for (const prediction of predictions) {
    const points = calculatePoints(
      prediction.bucket,
      actualBucket
    );

    // Update only if this prediction has not already been scored.
    await prisma.prediction.updateMany({
      where: {
        id: prediction.id,
        scored: false,
      },
      data: {
        points,
        scored: true,
      },
    });
  }

  console.log(
    `Over completed: ${innings}.${over + 1} | ` +
    `Runs: ${totalRuns} | Actual bucket: ${actualBucket}`
  );
}
