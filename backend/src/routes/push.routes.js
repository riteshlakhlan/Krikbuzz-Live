import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { prisma } from "../config/prisma.js";
import {
  subscribeSubscription,
  unsubscribeByIdForUser,
  unsubscribeForUser,
  toPublicSubscription,
  isPushConfigured,
} from "../services/push.service.js";
import { subscribeLimiter } from "../middleware/rateLimiters.js";

const router = Router();

const EMAIL_ERROR = "Unable to save subscription";

// POST /api/subscribe
// Store a push subscription for the authenticated user.
router.post("/subscribe", authenticateToken, subscribeLimiter, async (req, res) => {
  try {
    const { subscription, matchId = null } = req.body || {};

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: "A valid push subscription is required." });
    }

    // Basic shape validation before hitting the service.
    const keys = subscription.keys || {};
    if (
      typeof subscription.endpoint !== "string" ||
      typeof keys.p256dh !== "string" ||
      typeof keys.auth !== "string"
    ) {
      return res.status(400).json({ error: "Invalid push subscription." });
    }

    const result = await subscribeSubscription({
      subscription,
      matchId,
      userId: req.user.id,
    });

    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    // Never return the raw keys/endpoint secrets; only a safe summary.
    return res.status(201).json({
      message: "Subscribed",
      subscription: toPublicSubscription(result.subscription),
    });
  } catch (error) {
    console.error("Subscribe error:", error.message);
    return res.status(500).json({ error: EMAIL_ERROR });
  }
});

// POST /api/unsubscribe
// Remove the authenticated user's own subscription(s).
// Accepts either an `id` (preferred) or an `endpoint` that belongs to the user.
router.post("/unsubscribe", authenticateToken, subscribeLimiter, async (req, res) => {
  try {
    const { id, endpoint } = req.body || {};

    if (id) {
      const result = await unsubscribeByIdForUser(req.user.id, id);
      if (!result.deleted) {
        return res.status(404).json({ error: "Subscription not found" });
      }
      return res.status(200).json({ ok: true });
    }

    if (endpoint) {
      const result = await unsubscribeForUser(req.user.id, endpoint);
      if (!result.deleted) {
        return res.status(404).json({ error: "Subscription not found" });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "id or endpoint is required." });
  } catch (error) {
    console.error("Unsubscribe error:", error.message);
    return res.status(500).json({ error: "Unable to remove subscription" });
  }
});

// GET /api/push/status
router.get("/push/status", (req, res) => {
  res.json({ configured: isPushConfigured() });
});

export default router;