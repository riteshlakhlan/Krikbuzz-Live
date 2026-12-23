
// import { gemini, GEMINI_MODEL } from "../config/gemini.js";
// import { prisma } from "../config/prisma.js";
// import { broadcastCommentary } from "../websocket/liveServer.js";

// export async function generateBallCommentary(ball) {
//   try {
//     const prompt = `
// You are a professional cricket commentator.

// Generate ONE short, natural cricket commentary sentence.

// Use ONLY these verified delivery facts:
// Batting team: ${ball.battingTeam}
// Batter: ${ball.batter || "Unknown"}
// Bowler: ${ball.bowler || "Unknown"}
// Innings: ${ball.innings}
// Over number: ${ball.over + 1}
// Ball number: ${ball.ballInOver}
// Batter runs: ${ball.runsBatter}
// Extras: ${ball.extras}
// Total runs: ${ball.totalRuns}
// Extra type: ${ball.extraType || "None"}
// Wicket: ${ball.isWicket ? "Yes" : "No"}
// Wicket type: ${ball.wicketType || "None"}

// Rules:
// - Never invent player names, match statistics or events.
// - Do not claim a boundary unless the delivery data supports it.
// - Do not claim a wicket unless isWicket is true.
// - Keep the commentary under 25 words.
// - Return only the commentary sentence.
// `;

//     const response = await gemini.interactions.create({
//       model: GEMINI_MODEL,
//       input: prompt,
//     });

//     const commentary = response.output_text?.trim();

//     if (!commentary) {
//       throw new Error("Gemini returned empty commentary");
//     }

//     const updatedBall = await prisma.ball.update({
//       where: { id: ball.id },
//       data: { commentary },
//       select: {
//         id: true,
//         matchId: true,
//         seq: true,
//         commentary: true,
//       },
//     });

//     broadcastCommentary(updatedBall);

//     console.log(`AI commentary generated for ball ${ball.seq}`);

//   } catch (error) {
//     console.error(
//       `AI commentary failed for ball ${ball.seq}:`,
//       error.message
//     );
//   }
// }



import { gemini, GEMINI_MODEL } from "../config/gemini.js";
import { prisma } from "../config/prisma.js";
import { broadcastCommentary } from "../websocket/liveServer.js";

// Generate immediate commentary without using Gemini.
function generateBasicCommentary(ball) {
  if (ball.isWicket) {
    return `WICKET! ${ball.batter || "The batter"} is out. ${ball.wicketType || "Dismissal"}!`;
  }

  if (ball.runsBatter === 6) {
    return "SIX! A maximum from the batter!";
  }

  if (ball.runsBatter === 4) {
    return "FOUR! The batter finds the boundary!";
  }

  if (ball.totalRuns === 0) {
    return "Dot ball. The bowler keeps the batter quiet.";
  }

  if (ball.extras > 0) {
    return `${ball.totalRuns} run(s) from the delivery, including extras.`;
  }

  return `${ball.totalRuns} run(s) scored from the delivery.`;
}

export async function generateBallCommentary(ball) {
  try {
    // Every ball receives immediate basic commentary.
    const basicCommentary = generateBasicCommentary(ball);

    const updatedBall = await prisma.ball.update({
      where: { id: ball.id },
      data: { commentary: basicCommentary },
      select: {
        id: true,
        matchId: true,
        seq: true,
        innings: true,
        over: true,
        ballInOver: true,
        commentary: true,
      },
    });

    // Broadcast commentary immediately.
    broadcastCommentary(updatedBall);

    // Use Gemini only once every 100 balls.
    if (ball.seq % 100 !== 0) {
      return;
    }

    const prompt = `
You are a professional cricket commentator.

Generate ONE short, natural cricket commentary sentence.

Use ONLY these verified delivery facts:
Batting team: ${ball.battingTeam}
Batter: ${ball.batter || "Unknown"}
Bowler: ${ball.bowler || "Unknown"}
Innings: ${ball.innings}
Over number: ${ball.over + 1}
Ball number: ${ball.ballInOver}
Batter runs: ${ball.runsBatter}
Extras: ${ball.extras}
Total runs: ${ball.totalRuns}
Extra type: ${ball.extraType || "None"}
Wicket: ${ball.isWicket ? "Yes" : "No"}
Wicket type: ${ball.wicketType || "None"}

Rules:
- Never invent player names, statistics or events.
- Keep commentary under 25 words.
- Return only the commentary sentence.
`;

    const response = await gemini.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
    });

    const aiCommentary = response.output_text?.trim();

    if (!aiCommentary) {
      throw new Error("Gemini returned empty commentary");
    }

    const aiUpdatedBall = await prisma.ball.update({
      where: { id: ball.id },
      data: { commentary: aiCommentary },
      select: {
        id: true,
        matchId: true,
        seq: true,
        commentary: true,
      },
    });

    broadcastCommentary(aiUpdatedBall);

    console.log(`AI commentary generated for ball ${ball.seq}`);

  } catch (error) {
    console.error(
      `Commentary failed for ball ${ball.seq}:`,
      error.message
    );
  }
}
