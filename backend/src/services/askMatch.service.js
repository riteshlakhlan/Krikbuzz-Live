
// import { prisma } from "../config/prisma.js";
// import { gemini, GEMINI_MODEL } from "../config/gemini.js";

// export async function askMatchQuestion(matchId, question) {
//   // Get match information.
//   const match = await prisma.match.findUnique({
//     where: { id: matchId },
//   });

//   if (!match) {
//     throw new Error("Match not found");
//   }

//   // Get all balls from the current innings.
//   const balls = await prisma.ball.findMany({
//     where: {
//       matchId,
//       innings: match.currentInnings,
//     },
//     orderBy: { seq: "asc" },
//   });

//   const runs = balls.reduce(
//     (total, ball) => total + ball.totalRuns,
//     0
//   );

//   const wickets = balls.filter(
//     (ball) => ball.isWicket
//   ).length;

//   const legalBalls = balls.filter(
//     (ball) => ball.isLegal
//   ).length;

//   const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

//   const runRate = legalBalls > 0
//     ? (runs / (legalBalls / 6)).toFixed(2)
//     : "0.00";

//   // Calculate the latest over's runs.
//   const latestOver = legalBalls > 0
//     ? Math.floor((legalBalls - 1) / 6)
//     : null;

//   const lastOverBalls = latestOver === null
//     ? []
//     : balls.filter((ball) => ball.over === latestOver);

//   const lastOverRuns = lastOverBalls.reduce(
//     (total, ball) => total + ball.totalRuns,
//     0
//   );

//   // Only verified database facts are provided to Gemini.
//   const matchContext = {
//     teams: `${match.teamA} vs ${match.teamB}`,
//     currentInnings: match.currentInnings,
//     battingTeam: balls.at(-1)?.battingTeam || "Not available",
//     runs,
//     wickets,
//     overs,
//     legalBalls,
//     runRate,
//     latestOver: latestOver === null ? "Not available" : latestOver + 1,
//     latestOverRuns: lastOverRuns,
//   };

//   const prompt = `
// You are Ask Match AI for Krikbuzz Live.

// Answer the user's cricket question using ONLY the verified
// database information below.

// VERIFIED MATCH DATA:
// ${JSON.stringify(matchContext, null, 2)}

// USER QUESTION:
// ${question}

// RULES:
// 1. Never invent scores, player names, wickets or statistics.
// 2. Do not use outside cricket knowledge to invent match facts.
// 3. If the supplied information does not answer the question,
//    clearly say that the information is not available.
// 4. Give short, clear answers.
// 5. Do not claim that an innings or match is complete unless
//    the supplied data confirms it.
// `;

//   const response = await gemini.interactions.create({
//     model: GEMINI_MODEL,
//     input: prompt,
//   });

//   const answer = response.output_text?.trim();

//   if (!answer) {
//     throw new Error("AI could not generate an answer");
//   }

//   return { answer };
// }



import { prisma } from "../config/prisma.js";

export async function askMatchQuestion(matchId, question) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new Error("Match not found");
  }

  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      innings: match.currentInnings,
    },
    orderBy: { seq: "asc" },
  });

  const runs = balls.reduce(
    (total, ball) => total + ball.totalRuns,
    0
  );

  const wickets = balls.filter(ball => ball.isWicket).length;

  const legalBalls = balls.filter(ball => ball.isLegal).length;

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

  const runRate = legalBalls > 0
    ? (runs / (legalBalls / 6)).toFixed(2)
    : "0.00";

  const battingTeam =
    balls.length > 0
      ? balls[balls.length - 1].battingTeam
      : "Not available";

  const q = question.toLowerCase();

  if (
    q.includes("score") ||
    q.includes("runs") ||
    q.includes("how many")
  ) {
    return {
      answer: `${battingTeam} have scored ${runs}/${wickets} in ${overs} overs.`
    };
  }

  if (q.includes("wicket")) {
    return {
      answer: `${wickets} wickets have fallen in the current innings.`
    };
  }

  if (q.includes("run rate") || q.includes("runrate")) {
    return {
      answer: `The current run rate is ${runRate} runs per over.`
    };
  }

  if (q.includes("over")) {
    return {
      answer: `${overs} overs have been completed in the current innings.`
    };
  }

  return {
    answer: "I can currently answer questions about the current score, runs, wickets, overs and run rate."
  };
}
