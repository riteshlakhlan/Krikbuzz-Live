import { Router } from "express";
import { authenticateToken, requireRole } from "../middleware/auth.middleware.js";
import { prisma } from "../config/prisma.js";
import { subscribeSubscription, unsubscribeByEndpoint, isPushConfigured } from "../services/push.service.js";

const router = Router();

// POST /api/subscribe
// Store a push subscription (authenticated users only).
router.post("/subscribe", authenticateToken, async (req, res) => {
  try {
    const { subscription, matchId = null } = req.body || {};

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: "A valid push subscription is required." });
    }

    const result = await subscribeSubscription({
      subscription,
      matchId,
      userId: req.user?.id || null,
    });

    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    return res.status(201).json({ message: "Subscribed", subscription: result.subscription });
  } catch (error) {
    console.error("Subscribe error:", error);
    return res.status(500).json({ error: "Unable to save subscription" });
  }
});

// POST /api/unsubscribe
// Remove a push subscription by endpoint.
router.post("/unsubscribe", async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    if (!endpoint) return res.status(400).json({ error: "endpoint is required." });

    await unsubscribeByEndpoint(endpoint);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Unsubscribe error:", error);
    return res.status(500).json({ error: "Unable to remove subscription" });
  }
});

// GET /api/push/status
router.get("/push/status", (req, res) => {
  res.json({ configured: isPushConfigured() });
});

export default router;