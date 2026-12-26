import { useEffect, useState } from "react";
import { API_BASE_URL, WS_BASE_URL } from "./config";
import AuthModal from "./AuthModal";
import Predictions from "./Predictions";
import Leaderboard from "./Leaderboard";
import Chat from "./Chat";
import AdminDashboard from "./AdminDashboard";
import Scorecard from "./Scorecard";
import AskCard from "./AskCard";
import LiveHero from "./LiveHero";
import BallByBall from "./BallByBall";
import MatchDetails from "./MatchDetails";
import usePushNotifications from "./usePushNotifications";
import {
  Home,
  LayoutDashboard,
  Trophy,
  MessageCircle,
  Sparkles,
  ShieldCheck,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Radio,
  Bell,
} from "lucide-react";
import "./App.css";
import "./dashboard.css";

const API_URL = API_BASE_URL;

const MAIN_TABS = [
  { id: "commentary", label: "Ball-by-Ball", icon: Radio },
  { id: "scorecard", label: "Scorecard", icon: LayoutDashboard },
  { id: "predictions", label: "Predictions", icon: Trophy },
  { id: "leaderboard", label: "Leaderboard", icon: Trophy },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "ask", label: "Ask the Match", icon: Sparkles },
];

function App() {
  const { notifyIfWicket, toast, dismissToast, permission, subscribe } = usePushNotifications();

  const [match, setMatch] = useState(null);
  const [innings, setInnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("commentary");
  const [authOpen, setAuthOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [token, setToken] = useState(
    () => localStorage.getItem("krikbuzz_token") || ""
  );

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("krikbuzz_user") || "null");
    } catch {
      return null;
    }
  });

  const isAdmin = Boolean(user && token && user.role === "admin");

  function handleAuthSuccess(data) {
    localStorage.setItem("krikbuzz_token", data.token);
    localStorage.setItem("krikbuzz_user", JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  }

  function handleLogout() {
    localStorage.removeItem("krikbuzz_token");
    localStorage.removeItem("krikbuzz_user");
    setToken("");
    setUser(null);
  }

  async function loadLiveMatch() {
    try {
      const response = await fetch(`${API_URL}/matches/live`);

      if (!response.ok) {
        throw new Error("Could not load live match");
      }

      const data = await response.json();
      setMatch(data.match);
      setInnings(data.innings || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLiveMatch();

    const interval = setInterval(loadLiveMatch, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let socket;
    let reconnectTimer;
    let stopped = false;
    let lastSeq = 0;

    async function connectLiveUpdates() {
      try {
        const latestResponse = await fetch(
          `${API_URL}/matches/live`
        );

        if (stopped) return;

        if (latestResponse.ok) {
          const latestData = await latestResponse.json();
          lastSeq = latestData.latestBalls?.[0]?.seq || 0;
        }

        socket = new WebSocket(
          `${WS_BASE_URL}?matchId=${match?.id || "demo"}&since=${lastSeq}`
        );

        socket.onopen = () => {
          console.log("Krikbuzz WebSocket connected");
        };

        socket.onmessage = (event) => {
          const data = JSON.parse(event.data);

          if (data.type === "ball" && data.seq > lastSeq) {
            lastSeq = data.seq;
            if (data.isWicket) notifyIfWicket(data);
            loadLiveMatch();
          }
        };

        socket.onerror = (error) => {
          console.error("WebSocket error:", error);
        };

        socket.onclose = () => {
          console.log("WebSocket disconnected");

          if (!stopped) {
            reconnectTimer = setTimeout(connectLiveUpdates, 2000);
          }
        };
      } catch (error) {
        console.error("Live connection failed:", error);

        if (!stopped) {
          reconnectTimer = setTimeout(connectLiveUpdates, 3000);
        }
      }
    }

    connectLiveUpdates();

    return () => {
      stopped = true;
      clearTimeout(reconnectTimer);

      if (socket) socket.close();
    };
  }, [match?.id]);

  function navigate(tab) {
    setActiveTab(tab);
    setMobileOpen(false);

    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const renderTab = () => {
    switch (activeTab) {
      case "scorecard":
        return <Scorecard matchId={match?.id || "demo"} />;
      case "predictions":
        return (
          <Predictions
            token={token}
            matchId={match?.id || "demo"}
            currentInnings={match?.currentInnings || 1}
            matchStatus={match?.status}
          />
        );
      case "leaderboard":
        return <Leaderboard matchId={match?.id || "demo"} />;
      case "chat":
        return <Chat token={token} user={user} matchId={match?.id || "demo"} />;
      case "ask":
        return <AskCard matchId={match?.id || "demo"} />;
      case "commentary":
      default:
        return null;
    }
  };

  const navItems = [
    { id: "home", label: "Home", icon: Home },
{ id: "scorecard", label: "Scorecard", icon: LayoutDashboard },
    { id: "predictions", label: "Predictions", icon: Trophy },
{ id: "leaderboard", label: "Leaderboard", icon: Trophy },
    { id: "chat", label: "Chat", icon: MessageCircle },
    { id: "ask", label: "Ask the Match", icon: Sparkles },
  ];

  if (isAdmin) {
    navItems.push({ id: "admin", label: "Admin Dashboard", icon: ShieldCheck });
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="icon-btn mobile-menu-btn"
            onClick={() => setMobileOpen((open) => !open)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>

          <a className="brand" href="#home" onClick={() => navigate("home")}>
            <span className="brand-mark">
              <Radio size={22} />
            </span>
            <span className="brand-text">
              <strong>KRIKBUZZ <em>LIVE</em></strong>
              <small>CRICKET, IN REAL TIME</small>
            </span>
          </a>

          <nav className={`main-nav ${mobileOpen ? "open" : ""}`} aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id ||
                (item.id === "home" && activeTab === "commentary");
              return (
                <button
                  key={item.id}
                  className={`nav-item ${isActive ? "active" : ""}`}
                  onClick={() => navigate(item.id)}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar-actions">
            {("Notification" in window) || "Notification" in window ? (
              <button
                className={`notify-btn ${permission === "granted" ? "granted" : ""}`}
                onClick={subscribe}
                title={
                  permission === "granted"
                    ? "Wicket notifications enabled"
                    : "Enable wicket push notifications"
                }
              >
                <Bell size={17} />
              </button>
            ) : null}
            {user && token ? (
              <div className="profile-menu">
                <button
                  className="profile-btn"
                  onClick={() => setMobileOpen((open) => !open)}
                  aria-label="Account menu"
                >
                  <span className="avatar">
                    {(user.name || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="profile-name">{user.name}</span>
                  <ChevronDown size={15} />
                </button>
                {mobileOpen && (
                  <div className="profile-dropdown">
                    <div className="profile-dropdown-head">
                      <strong>{user.name}</strong>
                      <span>{user.role || "fan"}</span>
                    </div>
                    <button onClick={handleLogout}>
                      <LogOut size={16} /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button className="login-btn" onClick={() => setAuthOpen(true)}>
                Login
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="dashboard">
        <LiveHero
          match={match}
          innings={innings}
          loading={loading}
          error={error}
          onRetry={loadLiveMatch}
        />

        <nav className="subtabs" aria-label="Match sections">
          {MAIN_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                className={`subtab ${activeTab === tab.id ? "active" : ""}`}
                onClick={() => navigate(tab.id)}
              >
                <Icon size={17} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="layout">
          {activeTab === "admin" ? (
            <div style={{ gridColumn: "1 / -1" }}>
              <AdminDashboard token={token} />
            </div>
          ) : (
            <>
              <div className="layout-main">
                {activeTab === "commentary" || activeTab === "home" ? (
                  <BallByBall matchId={match?.id || "demo"} />
                ) : (
                  renderTab()
                )}
              </div>

              <aside className="layout-side">
                <MatchDetails match={match} innings={innings} />
                {activeTab !== "ask" && <AskCard matchId={match?.id || "demo"} />}
                {activeTab !== "leaderboard" && (
                  <Leaderboard matchId={match?.id || "demo"} />
                )}
              </aside>
            </>
          )}
        </div>
      </main>

      <footer className="footer">
        <div className="footer-brand">
          <span className="brand-mark small">
            <Radio size={18} />
          </span>
          <div>
            <strong>Krikbuzz Live</strong>
            <p>Open-source Cricket Match Centre</p>
          </div>
        </div>
        <div className="footer-status">
          <span className="status-live">
            <span className="live-dot" /> Live Updates
          </span>
          <span className="status-demo">Demo Data Only</span>
        </div>
        <div className="footer-meta">
          <span>© 2026 Krikbuzz Live</span>
          <a href="#home" aria-label="Home">
            <Home size={15} />
          </a>
        </div>
      </footer>

      {toast && (
        <div className="notif-toast" role="alert">
          <span className="toast-title">
            <Bell size={16} /> {toast.title}
          </span>
          <p className="toast-body">{toast.body}</p>
          <button onClick={dismissToast} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}

export default App;