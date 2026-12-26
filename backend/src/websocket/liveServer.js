
import { WebSocketServer, WebSocket } from "ws";
import { prisma } from "../config/prisma.js";
import { sendWicketPush } from "../services/push.service.js";

// Shared connections for all matches.
const clientsByMatch = new Map();

// Hard caps to prevent a single client/misconfiguration from exhausting the server.
const MAX_GLOBAL_CLIENTS = 20000;
const MAX_CLIENTS_PER_MATCH = 5000;
const MAX_REPLAY_BALLS = 200; // cap replay burst for a reconnecting client
const HEARTBEAT_MS = 30000;

export function attachWebSocketServer(server) {
  const wss = new WebSocketServer({ noServer: true });

  function registerClient(matchId, socket, since) {
    const client = {
      matchId,
      socket,
      ready: false,
      pending: [],
      lastSeq: since,
      isAlive: true,
    };

    if (!clientsByMatch.has(matchId)) {
      clientsByMatch.set(matchId, new Set());
    }

    clientsByMatch.get(matchId).add(client);

    return client;
  }

  function removeClient(matchId, client) {
    const clients = clientsByMatch.get(matchId);

    if (!clients) return;

    clients.delete(client);

    if (clients.size === 0) {
      clientsByMatch.delete(matchId);
    }
  }

  function sendBall(client, ball) {
    if (client.socket.readyState !== WebSocket.OPEN) return;

    client.socket.send(
      JSON.stringify({
        type: "ball",
        ...ball,
      })
    );

    client.lastSeq = ball.seq;
  }

  // Broadcast a saved cricket delivery.
  async function broadcastBall(ball) {
    const clients = clientsByMatch.get(ball.matchId);

    if (clients) {
      for (const client of clients) {
        if (client.ready) {
          sendBall(client, ball);
        } else {
          client.pending.push(ball);
        }
      }
    }

    // Fire a web-push notification when a wicket falls (best-effort).
    if (ball.isWicket) {
      try {
        await sendWicketPush(ball);
      } catch (error) {
        console.error("Wicket push error:", error.message);
      }
    }
  }

  server.broadcastBall = broadcastBall;

  server.on("upgrade", (request, socket, head) => {
    let url;
    try {
      url = new URL(request.url, "http://localhost");
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }

    const matchId = url.searchParams.get("matchId");
    const sinceValue = url.searchParams.get("since") ?? "0";

    if (!matchId || matchId.length > 64) {
      socket.destroy();
      return;
    }

    const since = Number(sinceValue);
    if (!Number.isSafeInteger(since) || since < 0) {
      socket.destroy();
      return;
    }

    // Global + per-match connection caps (return 403-ish via close after upgrade).
    if (countGlobalClients() >= MAX_GLOBAL_CLIENTS) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, matchId, since);
    });
  });

  function countGlobalClients() {
    let total = 0;
    for (const clients of clientsByMatch.values()) total += clients.size;
    return total;
  }

  wss.on("connection", async (ws, matchId, since) => {
    let client;

    try {
      const match = await prisma.match.findUnique({
        where: { id: matchId },
        select: { id: true },
      });

      if (!match) {
        ws.close(1008, "Match not found");
        return;
      }

      const perMatch = clientsByMatch.get(matchId)?.size ?? 0;
      if (perMatch >= MAX_CLIENTS_PER_MATCH) {
        ws.close(1013, "Too many connections");
        return;
      }

      client = registerClient(matchId, ws, since);

      // Heartbeat: detect dead connections and reap them.
      ws.isAlive = true;
      ws.on("pong", () => {
        ws.isAlive = true;
      });

      ws.on("close", () => removeClient(matchId, client));
      ws.on("error", () => removeClient(matchId, client));

      // Cap the replay to avoid huge bursts; the client can reconnect with a
      // higher `since` if it needs older data.
      const missedBalls = await prisma.ball.findMany({
        where: {
          matchId,
          seq: { gt: since },
        },
        orderBy: { seq: "asc" },
        take: MAX_REPLAY_BALLS,
      });

      for (const ball of missedBalls) {
        if (ws.readyState !== WebSocket.OPEN) break;
        sendBall(client, ball);
      }

      client.pending.sort((a, b) => a.seq - b.seq);

      for (const ball of client.pending) {
        if (ball.seq > client.lastSeq) {
          sendBall(client, ball);
        }
      }

      client.pending = [];
      client.ready = true;
    } catch (error) {
      console.error("WebSocket connection error:", error.message);

      if (client) removeClient(matchId, client);

      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, "Internal server error");
      }
    }
  });

  // Heartbeat interval to terminate stalled connections.
  const heartbeatInterval = setInterval(() => {
    for (const clients of clientsByMatch.values()) {
      for (const client of clients) {
        if (client.isAlive === false) {
          client.socket.terminate();
          removeClient(client.matchId, client);
          continue;
        }
        client.isAlive = false;
        try {
          client.socket.ping();
        } catch {
          // ignore
        }
      }
    }
  }, HEARTBEAT_MS);

  wss.on("close", () => clearInterval(heartbeatInterval));

  console.log("WebSocket server attached at /ws");

  return { broadcastBall };
}

// Broadcast a saved chat message to connected users of the same match.
export function broadcastChatMessage(message) {
  const clients = clientsByMatch.get(message.matchId);

  if (!clients) return;

  const payload = JSON.stringify({
    type: "chat",
    message,
  });

  for (const client of clients) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(payload);
    }
  }
}

export function broadcastCommentary(ball) {
  const clients = clientsByMatch.get(ball.matchId);

  if (!clients) return;

  const payload = JSON.stringify({
    type: "commentary",
    ball,
  });

  for (const client of clients) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(payload);
    }
  }
}

