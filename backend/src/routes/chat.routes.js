
import express from "express";
import { prisma } from "../config/prisma.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { chatRateLimit } from "../middleware/chatRateLimit.middleware.js";
import { chatLimiter } from "../middleware/rateLimiters.js";
import { moderateChatMessage } from "../services/chatModeration.service.js";
import { broadcastChatMessage } from "../websocket/liveServer.js";

const router = express.Router();

// GET chat history
router.get("/:id/chat", async (req, res) => {
  try {
    const { id } = req.params;

    const messages = await prisma.chatMessage.findMany({
      where: { matchId: id },
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 100,
    });

    return res.json({ messages });
  } catch (error) {
    console.error("Chat history error:", error);
    return res.status(500).json({ error: "Failed to fetch chat history" });
  }
});

// POST a chat message
router.post(
  "/:id/chat",
  authenticateToken,
  chatLimiter,
  chatRateLimit,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { text } = req.body;

      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Message text is required" });
      }

      if (text.trim().length > 500) {
        return res.status(400).json({
          error: "Message cannot exceed 500 characters",
        });
      }

      const match = await prisma.match.findUnique({
        where: { id },
        select: { id: true },
      });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      const moderation = await moderateChatMessage(text.trim());

      if (!moderation.allowed) {
        return res.status(422).json({
          error: moderation.reason,
        });
      }

      const message = await prisma.chatMessage.create({
        data: {
          text: text.trim(),
          userId: req.user.id,
          matchId: id,
        },
        include: {
          user: {
            select: { id: true, name: true },
          },
        },
      });
      
      // Broadcast only after the message has been saved.
      broadcastChatMessage(message);

      return res.status(201).json({
        message: "Chat message sent successfully",
        chatMessage: message,
      });
    } catch (error) {
      console.error("Send chat message error:", error);
      return res.status(500).json({ error: "Failed to send chat message" });
    }
  }
);

export default router;
