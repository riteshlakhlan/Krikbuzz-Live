import rateLimit from "express-rate-limit";

/**
 * Rate limiters for Krikbuzz Live.
 *
 * Important: the live scoreboard polling and WebSocket reconnects must NOT be
 * blocked. Those are either low-frequency enough or handled by the WS layer, so
 * we apply limits only to state-changing / sensitive endpoints.
 */

const standardHeaders = "draft-7";
const legacyHeaders = false;

// Generic API limiter (baseline). Generous so polling/live endpoints are safe.
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 500,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many requests. Please slow down." },
});

// Login: brute-force protection, keyed by IP + submitted email so a shared IP
// (NAT) isn't locked out of unrelated accounts, while one account can't be
// brute-forced. Fallback key is just the IP when no email is present.
const loginKeyGenerator = (req) => {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const email = (req.body?.email || "").toString().toLowerCase().trim();
  return email ? `${ip}:${email}` : ip;
};

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: loginKeyGenerator,
  message: { error: "Too many login attempts for this account. Please try again later." },
});

// Signup: limit account creation abuse.
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many accounts created from this IP. Please try later." },
});

// Ask the Match (AI-ish endpoint): cost/abuse protection.
export const askLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many questions asked. Please try again later." },
});

// Chat messages: per-user messaging throttle (complement to the existing
// per-user chatRateLimit middleware which is finer-grained).
export const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many chat messages. Please slow down." },
});

// Push subscription endpoints.
export const subscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many subscription requests. Please try again later." },
});

// Admin write operations (create/edit/start/complete): conservative.
export const adminWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many admin actions. Please try again later." },
});

// Predictions.
export const predictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders,
  legacyHeaders,
  message: { error: "Too many predictions submitted. Please try again later." },
});