
import "dotenv/config";
import { prisma } from "../src/config/prisma.js";

async function resetDemoMatch() {
  try {
    const match = await prisma.match.findUnique({
      where: { id: "demo" },
    });

    if (!match) {
      throw new Error('Match with ID "demo" was not found.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.chatMessage.deleteMany({
        where: { matchId: "demo" },
      });

      await tx.prediction.deleteMany({
        where: { matchId: "demo" },
      });

      await tx.ball.deleteMany({
        where: { matchId: "demo" },
      });

      await tx.match.update({
        where: { id: "demo" },
        data: {
          currentInnings: 1,
          status: "live",
          winner: null,
          result: null,
        },
      });
    });

    console.log("Demo match reset successfully!");
    console.log("Current innings: 1");
    console.log("Status: live");
    console.log("Users and accounts were preserved.");
  } catch (error) {
    console.error("Demo reset failed:", error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

resetDemoMatch();
