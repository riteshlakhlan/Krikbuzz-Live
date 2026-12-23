
const messageTimestamps = new Map();

const WINDOW_MS = 10 * 1000;
const MAX_MESSAGES = 5;

export function chatRateLimit(req, res, next) {
  const userId = req.user.id;
  const now = Date.now();

  const timestamps = messageTimestamps.get(userId) || [];

  // Keep only timestamps from the last 10 seconds.
  const recentMessages = timestamps.filter(
    (timestamp) => now - timestamp < WINDOW_MS
  );

  if (recentMessages.length >= MAX_MESSAGES) {
    return res.status(429).json({
      error: "Rate limit exceeded. Maximum 5 messages per 10 seconds.",
    });
  }

  recentMessages.push(now);
  messageTimestamps.set(userId, recentMessages);

  next();
}
