import { useCallback, useEffect, useRef, useState } from "react";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || "";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export default function usePushNotifications(matchId) {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState("default");
  const [subscription, setSubscription] = useState(null);
  const [lastWicketSeq, setLastWicketSeq] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    const isSupported =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(isSupported);

    if (isSupported) {
      setPermission(Notification.permission);
    }
  }, []);

  const showToast = useCallback((title, body) => {
    setToast({ title, body, id: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const subscribe = useCallback(async () => {
    if (!supported) return null;

    if (Notification.permission === "denied") {
      showToast("Notifications blocked", "Allow notifications in your browser settings to get wicket alerts.");
      return null;
    }

    try {
      if (Notification.permission === "default") {
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result !== "granted") return null;
      } else {
        setPermission(Notification.permission);
      }

      const registration = await navigator.serviceWorker.ready;

      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        if (!VAPID_PUBLIC_KEY) {
          // No VAPID key configured; fall back to in-app/browser notifications only.
          return null;
        }
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }

      setSubscription(sub);

      // Persist the subscription with the backend so it can receive pushes.
      try {
        await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/subscribe`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            matchId: matchId || null,
          }),
        });
      } catch (e) {
        console.warn("Failed to store push subscription:", e);
      }

      return sub;
    } catch (e) {
      console.error("Push subscription error:", e);
      showToast("Notification error", e.message || "Unable to enable notifications.");
      return null;
    }
  }, [supported, matchId, showToast]);

  // Called when a new ball arrives. Shows a browser notification + toast on a wicket.
  const notifyIfWicket = useCallback(
    async (ball) => {
      if (!ball || !ball.isWicket) return;
      if (ball.seq <= lastWicketSeq) return;
      setLastWicketSeq(ball.seq);

      const who = ball.batter || "the batter";
      const type = ball.wicketType || "wicket";
      const body = `Wicket! ${who} out (${type}). ${ball.commentary || ""}`;

      // In-app toast
      showToast("Wicket", body);

      // Browser notification via the service worker (works when permitted).
      if (Notification.permission === "granted" && "serviceWorker" in navigator) {
        try {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification("Wicket", {
            body,
            icon: "/icon.svg",
            badge: "/icon.svg",
            tag: `wicket-${ball.seq}`,
            data: { url: "/" },
          });
        } catch (e) {
          console.warn("showNotification failed:", e);
        }
      }
    },
    [lastWicketSeq, showToast]
  );

  return { supported, permission, subscribe, notifyIfWicket, toast, dismissToast: () => setToast(null) };
}