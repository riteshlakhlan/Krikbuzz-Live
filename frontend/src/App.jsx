
import { API_BASE_URL, WS_BASE_URL } from "./config";
import AuthModal from "./AuthModal";
import Predictions from "./Predictions";
import Leaderboard from "./Leaderboard";
import Chat from "./Chat";
import AskMatch from "./AskMatch";
import AdminDashboard from "./AdminDashboard";
import Scorecard from "./Scorecard";
import CricketSimulation from "./CricketSimulation";
import { useEffect, useState } from "react";
import {
  Activity,
  BrainCircuit,
  Trophy,
  MessageCircle,
  Home,
  Menu,
  Bell,
  ChevronRight,
  Radio,
  Target,
  RefreshCw,
} from "lucide-react";
import "./App.css";

const API_URL = API_BASE_URL;

function App() {
  const [match, setMatch] = useState(null);
  const [innings, setInnings] = useState([]);
  const [selectedInnings, setSelectedInnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [commentaries, setCommentaries] = useState([]);
  const [authOpen, setAuthOpen] = useState(false);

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

  async function loadMatchData() {
    try {
      const response = await fetch(`${API_URL}/matches/demo/score`);

      if (!response.ok) {
        throw new Error("Could not load match score");
      }

      const data = await response.json();

      setMatch(data.match);
      setInnings(data.innings);

      setSelectedInnings((current) => {
        const liveInnings = data.match.currentInnings;

        if (current === null || liveInnings > current) {
          return liveInnings;
        }

        return current;
      });

      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let socket;
    let reconnectTimer;
    let stopped = false;
    let lastSeq = 0;

    async function connectLiveUpdates() {
      try {
        const latestResponse = await fetch(
          `${API_URL}/matches/demo/balls/latest`
        );

        if (!latestResponse.ok) {
          throw new Error("Could not get latest ball sequence");
        }

        const latestData = await latestResponse.json();
        lastSeq = latestData.ball?.seq || 0;

        await loadMatchData();

        const commentaryResponse = await fetch(
          `${API_URL}/matches/demo/commentary`
        );

        if (commentaryResponse.ok) {
          const commentaryData = await commentaryResponse.json();

          setCommentaries(
            commentaryData.commentaries.map((item) => ({
              seq: item.seq,
              commentary: item.commentary,
              innings: item.innings,
              over: item.over,
              ballInOver: item.ballInOver,
            }))
          );
        }

        if (stopped) return;

        socket = new WebSocket(
          `${WS_BASE_URL}?matchId=demo&since=${lastSeq}`
        );

        socket.onopen = () => {
          console.log("Krikbuzz WebSocket connected");
        };

        socket.onmessage = async (event) => {
          const data = JSON.parse(event.data);

          if (data.type === "ball") {
            if (data.seq <= lastSeq) return;

            lastSeq = data.seq;
            console.log("New ball received:", data.seq);

            await loadMatchData();
          }

          if (data.type === "commentary" && data.ball) {
            setCommentaries((previous) => {
              const updated = [
                ...previous.filter((item) => item.seq !== data.ball.seq),
                {
                  seq: data.ball.seq,
                  commentary: data.ball.commentary,
                  innings: data.ball.innings,
                  over: data.ball.over,
                  ballInOver: data.ball.ballInOver,
                },
              ];

              return updated
                .sort((a, b) => b.seq - a.seq)
                .slice(0, 10);
            });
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

      if (socket) {
        socket.close();
      }
    };
  }, []);

  const currentScore = innings.find(
    (item) => item.innings === selectedInnings
  );

  const indiaScore = innings.find(
    (item) => item.battingTeam === match?.teamA
  );

  const australiaScore = innings.find(
    (item) => item.battingTeam === match?.teamB
  );

  return (
    <div className="app">
      <header className="navbar">
        <div className="brand">
          <Activity size={27} />
          <span>KRIKBUZZ <b>LIVE</b></span>
        </div>

        <nav>
          <a className="active" href="#home"><Home size={17} /> Home</a>
          <a href="#matches">Matches</a>
          <a href="#predictions">Predictions</a>
          <a href="#leaderboard">Leaderboard</a>
          <a href="#chat">Fan Chat</a>
        </nav>

        <div className="nav-actions">
          <Bell size={20} />
          {user && token ? (
            <div className="user-menu">
              <span>Hi, {user.name}</span>
              <button className="login-btn" onClick={handleLogout}>
                Logout
              </button>
            </div>
          ) : (
            <button
              className="login-btn"
              onClick={() => setAuthOpen(true)}
            >
              Login
            </button>
          )}
          <Menu className="mobile-menu" />
        </div>
      </header>

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onSuccess={handleAuthSuccess}
        />
      )}

      <main className="main-content">
        <section className="welcome" id="home">
          <div>
            <p className="eyebrow">YOUR CRICKET UNIVERSE</p>
            <h1>
              Every ball. Every moment.
              <br />
              <span>Live cricket intelligence.</span>
            </h1>
            <p className="subtitle">
              Follow live matches, predict outcomes and experience
              cricket powered by AI.
            </p>
          </div>

          <div className="welcome-icon">
            <BrainCircuit size={90} />
          </div>
        </section>

        <section className="section-heading" id="matches">
          <div>
            <span className="live-dot"></span>
            <h2>Live Match Centre</h2>
          </div>
          <span className="live-label">LIVE NOW</span>
        </section>

        {loading && <p className="status-message">Loading live match...</p>}

        {error && (
          <div className="error-message">
            {error}
            <button onClick={loadMatchData}>
              <RefreshCw size={16} /> Retry
            </button>
          </div>
        )}

        {match && (
          <section className="match-card">
            <div className="match-top">
              <span>INTERNATIONAL · DEMO MATCH</span>
              <span className="live-badge">
                <span></span> {match.status.toUpperCase()}
              </span>
            </div>

            {match.status === "completed" && match.winner && (
              <div className="match-result">
                🏆 {match.result}
              </div>
            )}

            <div className="teams">

              {/* INDIA */}
              <div className="team-score">
                <h3>
                  <img src="https://flagcdn.com/w40/in.png" alt="India" className="team-flag" />
                  IND
                </h3>
                <p>India</p>
                <div className="team-total">
                  {indiaScore
                    ? `${indiaScore.runs}/${indiaScore.wickets}`
                    : "Yet to bat"}
                </div>
                {indiaScore && (
                  <p>{indiaScore.overs} Overs</p>
                )}
              </div>

              {/* VS IN THE MIDDLE */}
              <div className="versus">VS</div>

              {/* AUSTRALIA */}
              <div className="team-score">
                <h3>
                  <img src="https://flagcdn.com/w40/au.png" alt="Australia" className="team-flag" />
                    AUS
                </h3>
                <p>Australia</p>
                <div className="team-total">
                  {australiaScore
                    ? `${australiaScore.runs}/${australiaScore.wickets}`
                    : "Yet to bat"}
                </div>
                {australiaScore && (
                  <p>{australiaScore.overs} Overs</p>
                )}
              </div>

            </div>

            {currentScore && (
              <div className="live-score">
                <div className="score-heading">
                  <h3>{currentScore.battingTeam}</h3>
                  <span>Innings {currentScore.innings}</span>
                </div>

                <div className="score-number">
                  {currentScore.runs}/{currentScore.wickets}
                </div>

                <div className="score-stats">
                  <div>
                    <span>Overs</span>
                    <strong>{currentScore.overs}</strong>
                  </div>
                  <div>
                    <span>Run Rate</span>
                    <strong>{Number(currentScore.runRate).toFixed(2)}</strong>
                  </div>
                  <div>
                    <span>Legal Balls</span>
                    <strong>{currentScore.legalBalls}</strong>
                  </div>
                </div>
              </div>
            )}

            <div className="innings-selector">
              <label htmlFor="innings">Select innings:</label>
              <select
                id="innings"
                value={selectedInnings ?? ""}
                onChange={(event) =>
                  setSelectedInnings(Number(event.target.value))
                }
              >
                {innings.map((item) => (
                  <option key={item.innings} value={item.innings}>
                    Innings {item.innings} - {item.battingTeam}
                  </option>
                ))}
              </select>
            </div>

            {/* Live ball movement simulation */}
            <CricketSimulation matchId="demo" />

            <div className="match-footer">
              <span>Demo Cricket Stadium</span>
              <span className="refresh-label">
                <RefreshCw size={14} /> Refreshes every 3 seconds
              </span>
            </div>
          </section>
        )}

        <section className="feature-grid">
          <div className="feature-card" id="predictions">
            <Target size={25} />
            <h3>Match Predictions</h3>
            <p>Predict next-over runs and earn points.</p>
            <a href="#predictions">
              Explore predictions <ChevronRight size={15} />
            </a>
          </div>

          <div className="feature-card" id="leaderboard">
            <Trophy size={25} />
            <h3>Leaderboard</h3>
            <p>Compete with fans and track your ranking.</p>
            <a href="#leaderboard">
              View leaderboard <ChevronRight size={15} />
            </a>
          </div>

          <div className="feature-card" id="chat">
            <MessageCircle size={25} />
            <h3>Fan Community</h3>
            <p>Discuss every moment with cricket fans.</p>
            <a href="#chat">
              Join conversation <ChevronRight size={15} />
            </a>
          </div>
        </section>

        <section className="commentary-section">
          <Scorecard matchId="demo" />

          <Predictions
            token={token}
            matchId="demo"
            currentInnings={match?.currentInnings || 1}
            matchStatus={match?.status}
          />

          <Leaderboard matchId="demo" />

          <Chat
            token={token}
            user={user}
            matchId="demo"
          />

          <AskMatch matchId="demo" />

          {user?.role === "admin" && token && (
            <AdminDashboard token={token} />
          )}

          <div className="commentary-heading">
            <div>
              <p className="eyebrow">LIVE MATCH INSIGHTS</p>
              <h2>Ball-by-Ball Commentary</h2>
            </div>
            <span className="ai-live">● LIVE COMMENTARY</span>
          </div>

          {commentaries.length === 0 ? (
            <p className="empty-commentary">
              Waiting for ball-by-ball commentary...
            </p>
          ) : (
            <div className="commentary-list">
              {commentaries.map((item) => (
                <div className="commentary-item" key={item.seq}>
                  <div className="commentary-ball">
                    {Number.isFinite(item.over) &&
                    Number.isFinite(item.ballInOver)
                      ? `${item.over + 1}.${item.ballInOver}`
                      : "—"}
                  </div>

                  <div className="commentary-content">
                    <p>{item.commentary}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ai-banner">
          <div className="ai-icon">
            <BrainCircuit size={30} />
          </div>
          <div>
            <p className="eyebrow">AI-POWERED CRICKET</p>
            <h2>Cricket meets intelligence.</h2>
            <p>
              Smart ball-by-ball commentary and AI-powered match insights.
            </p>
          </div>
          <Radio size={30} className="ai-radio" />
        </section>
      </main>

      <footer>
        <p>© 2026 Krikbuzz Live · Built for cricket fans.</p>
      </footer>
    </div>
  );
}

export default App;
