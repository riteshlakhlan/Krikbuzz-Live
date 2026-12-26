
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { createServer } from "node:http";

import { prisma } from "./config/prisma.js";
import authRoutes from "./routes/auth.routes.js";
import matchRoutes from "./routes/match.routes.js";
import chatRoutes from "./routes/chat.routes.js";
import pushRoutes from "./routes/push.routes.js";
import { readLimiter } from "./middleware/rateLimiters.js";
import { ensureLiveDemoMatch } from "./services/demoSimulator.js";
import { attachWebSocketServer } from "./websocket/liveServer.js";

const app = express();

// Render (and most PaaS reverse proxies) terminate TLS and forward the client
// IP in X-Forwarded-For. Trust exactly ONE proxy hop so Express derives the
// correct client IP (needed for correct rate-limit keys and logs). Do NOT set
// `true` (that would trust arbitrary X-Forwarded-For values from clients).
app.set("trust proxy", 1);

// ---------------------------------------------------------------------------
// Security headers (helmet). The CSP allows the Vite dev server, the PWA
// service worker scope, and WebSocket/connect to the API origin.
// ---------------------------------------------------------------------------
const allowedOrigins = (() => {
  const raw =
    process.env.CLIENT_ORIGINS ||
    "http://localhost:5173,http://localhost:5174,https://krikbuzz-live-chi.vercel.app";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
})();

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser / no-origin requests (server-to-server, curl, health checks).
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    const err = new Error("Not allowed by CORS");
    err.status = 403;
    return callback(err);
  },
  credentials: false,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
};

app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: "100kb" }));

// Read-only protection (generous ceiling): applies only to GET requests and
// excludes the health check, so normal dashboard polling (multiple tabs, live
// score, ball-by-ball, scorecard, leaderboard) is never throttled, while
// abusive read loops/scrapers are still capped. Sensitive write/auth endpoints
// have their own tighter limiters applied per-route (login/signup/ask/chat/
// subscribe/admin/predictions). There is NO restrictive blanket limiter.
app.use("/api", (req, res, next) => {
  if (req.method === "GET" && req.path !== "/health" && req.path !== "/api/health") {
    return readLimiter(req, res, next);
  }
  return next();
});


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

// 404 for unknown API routes (no internal details).
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Central error handler: never leak stack traces or internal DB errors.
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.type === "entity.too.large") {
    status = 413;
    message = "Request body too large.";
  } else if (err.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON payload.";
  } else if (status >= 500) {
    console.error("Unhandled error:", err.name, err.message);
    message = "Internal server error.";
  }

  res.status(status).json({ error: message });
});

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
