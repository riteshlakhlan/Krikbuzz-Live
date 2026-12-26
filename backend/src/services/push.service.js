import * as webpushModule from "web-push";
import { prisma } from "../config/prisma.js";

const webpush = webpushModule.default || webpushModule;

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@krikbuzz.live";

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

export function isPushConfigured() {
  return Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
}

export async function subscribeSubscription({ subscription, matchId = null, userId = null }) {
  const sub = subscription || {};
  const endpoint = sub.endpoint;
  const keys = sub.keys || {};

  if (!endpoint || !keys.p256dh || !keys.auth) {
    return { error: "Invalid subscription." };
  }

  const existing = await prisma.pushSubscription.findUnique({ where: { endpoint } });
  if (existing) {
    return { subscription: existing, created: false };
  }

  const created = await prisma.pushSubscription.create({
    data: {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      matchId: matchId || null,
      userId: userId || null,
    },
  });

  return { subscription: created, created: true };
}

export async function unsubscribeByEndpoint(endpoint) {
  await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  return { ok: true };
}

// Delete a subscription but only if it belongs to the given user. Returns the
// number of rows deleted (0 if not owned / not found).
export async function unsubscribeForUser(userId, endpoint) {
  const result = await prisma.pushSubscription.deleteMany({
    where: { endpoint, userId },
  });
  return { ok: true, deleted: result.count };
}

// Remove a subscription by its id, scoped to the owner (IDOR protection).
export async function unsubscribeByIdForUser(userId, id) {
  const result = await prisma.pushSubscription.deleteMany({
    where: { id, userId },
  });
  return { ok: true, deleted: result.count };
}

// Public-safe representation: never expose the push secrets (p256dh/auth).
export function toPublicSubscription(sub) {
  if (!sub) return null;
  return {
    id: sub.id,
    matchId: sub.matchId,
    createdAt: sub.createdAt,
  };
}

export async function sendWicketPush(ball) {
  if (!isPushConfigured()) return { sent: 0, skipped: "push not configured" };

  const where = ball.matchId
    ? { OR: [{ matchId: ball.matchId }, { matchId: null }] }
    : { matchId: null };

  const subs = await prisma.pushSubscription.findMany({ where });

  let sent = 0;
  const failures = [];

  for (const sub of subs) {
    const pushSubscription = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.p256dh, auth: sub.auth },
    };

    const payload = JSON.stringify({
      title: "Wicket",
      body: `${ball.batter || "Batter"} out (${ball.wicketType || "wicket"}). ${ball.commentary || ""}`,
      tag: `wicket-${ball.seq}`,
      renotify: true,
      data: { url: "/", matchId: ball.matchId, seq: ball.seq },
    });

    try {
      await webpush.sendNotification(pushSubscription, payload);
      sent += 1;
    } catch (error) {
      // Remove expired/invalid subscriptions.
      if (error && (error.statusCode === 404 || error.statusCode === 410)) {
        await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
      }
      failures.push(error.message);
    }
  }

  return { sent, failures };
}