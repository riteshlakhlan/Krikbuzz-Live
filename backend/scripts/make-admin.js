
import "dotenv/config";
import { prisma } from "../src/config/prisma.js";

async function makeAdmin() {
  const email = process.argv[2]?.trim().toLowerCase();

  if (!email) {
    console.error(
      "Usage: node scripts/make-admin.js user@example.com"
    );
    process.exitCode = 1;
    return;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      console.error("User not found. Register this user first.");
      process.exitCode = 1;
      return;
    }

    if (user.role === "admin") {
      console.log(`${email} is already an admin.`);
      return;
    }

    await prisma.user.update({
      where: { email },
      data: { role: "admin" },
    });

    console.log(`Success! ${email} is now an admin.`);
  } catch (error) {
    console.error("Admin setup failed:", error.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

makeAdmin();

