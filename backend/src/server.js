
import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "node:http";

import { prisma } from "./config/prisma.js";
import authRoutes from "./routes/auth.routes.js";
import matchRoutes from "./routes/match.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import pushRoutes from "./routes/push.routes.js";
import { ensureLiveDemoMatch } from "./services/demoSimulator.js";
import { attachWebSocketServer } from "./websocket/liveServer.js";

const app = express();

app.use(cors());
app.use(express.json());


// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);
app.use("/api/matches", chatRoutes);
app.use("/api", pushRoutes);

// Create one HTTP server for Express and WebSockets
const server = createServer(app);

async function startServer() {
  try {
    await prisma.$connect();

    console.log("PostgreSQL connected successfully");

    // Attach WebSocket server
    const { broadcastBall } = attachWebSocketServer(server);

    app.locals.broadcastBall = broadcastBall;

    const PORT = process.env.PORT || 5000;

    // Ensure a live demo match exists and is running for the public dashboard.
    await ensureLiveDemoMatch(broadcastBall);

    server.listen(PORT, () => {
      console.log(`Krikbuzz backend running on port ${PORT}`);
      console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws`);
    });

  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();
