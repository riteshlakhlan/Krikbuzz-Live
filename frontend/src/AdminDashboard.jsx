import { API_BASE_URL } from "./config";
import { useEffect, useState, useCallback } from "react";
import {
  ShieldCheck,
  Play,
  Square,
  RefreshCw,
  Activity,
  Trophy,
  Target,
  Gauge,
} from "lucide-react";

const API_URL = API_BASE_URL;

function AdminDashboard({ token }) {
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [latestBall, setLatestBall] = useState(null);
const [recentBalls, setRecentBalls] = useState([]);

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const fetchStatus = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_URL}/matches/demo/simulator/status`,
        { headers }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to fetch status");
      }

      setRunning(data.running);
    } catch (err) {
      setError(err.message);
    }
  }, [token]);

  const fetchScore = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_URL}/matches/demo/score`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to fetch score");
      }

      const currentInnings = data.innings.find(
        (item) => item.innings === data.match.currentInnings
      );

      setScore({
        match: data.match,
        currentInnings,
      });
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const fetchLatestBall = useCallback(async () => {
    try {
        const response = await fetch(
        `${API_URL}/matches/demo/balls/latest`
        );

        const data = await response.json();

        if (!response.ok) {
        throw new Error(data.error || "Unable to fetch latest ball");
        }

        setLatestBall(data.ball);
    } catch (err) {
        setError(err.message);
    }
    }, []);

    const fetchRecentBalls = useCallback(async () => {
     try {
        const latestResponse = await fetch(
        `${API_URL}/matches/demo/balls/latest`
        );

        const latestData = await latestResponse.json();

        if (!latestResponse.ok) {
        throw new Error("Unable to fetch latest ball");
        }

        const latestSeq = latestData.ball?.seq || 0;
        const since = Math.max(0, latestSeq - 10);

        const response = await fetch(
        `${API_URL}/matches/demo/balls?since=${since}`
        );

        const data = await response.json();

        if (!response.ok) {
        throw new Error("Unable to fetch recent balls");
        }

        setRecentBalls(data.balls.slice(-10).reverse());
    } catch (err) {
        setError(err.message);
    }
    }, []);

  const refreshDashboard = useCallback(() => {
    fetchStatus();
    fetchScore();
    fetchLatestBall();
    fetchRecentBalls();
  }, [fetchStatus, fetchScore, fetchLatestBall, fetchRecentBalls]);

  const controlSimulator = async (action) => {
    try {
      setLoading(true);
      setMessage("");
      setError("");

      const response = await fetch(
        `${API_URL}/matches/demo/simulator/${action}`,
        {
          method: "POST",
          headers,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Simulator action failed");
      }

      setRunning(data.running);
      setMessage(data.message);

      await fetchScore();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshDashboard();

    const interval = setInterval(refreshDashboard, 3000);

    return () => clearInterval(interval);
  }, [refreshDashboard]);

  const current = score?.currentInnings;

  return (
    <section className="admin-dashboard">
      <div className="admin-header">
        <ShieldCheck size={28} />

        <div>
          <h2>Admin Dashboard</h2>
          <p>Manage your Krikbuzz Live demo match.</p>
        </div>
      </div>

      <div className="simulator-card">
        <div className="simulator-title">
          <Activity size={22} />
          <h3>Demo Match Simulator</h3>
        </div>

        <p>
          Match: <strong>India vs Australia</strong>
        </p>

        <p>
          Status:{" "}
          <strong className={running ? "status-running" : "status-stopped"}>
            {running ? "Running" : "Stopped"}
          </strong>
        </p>

        <div className="admin-actions">
          <button
            onClick={() => controlSimulator("start")}
            disabled={loading || running}
          >
            <Play size={17} />
            Start
          </button>

          <button
            onClick={() => controlSimulator("stop")}
            disabled={loading || !running}
          >
            <Square size={17} />
            Stop
          </button>

          <button
            onClick={refreshDashboard}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </div>

        {loading && <p>Processing request...</p>}
        {message && <p className="admin-success">{message}</p>}
        {error && <p className="admin-error">{error}</p>}
      </div>

      <div className="admin-stats">
        <div className="admin-stat-card">
          <Trophy size={22} />
          <span>Current Innings</span>
          <strong>{score?.match.currentInnings ?? "--"}</strong>
        </div>

        <div className="admin-stat-card">
          <Target size={22} />
          <span>Current Score</span>
          <strong>
            {current
              ? `${current.runs}/${current.wickets}`
              : "--"}
          </strong>
        </div>

        <div className="admin-stat-card">
          <Activity size={22} />
          <span>Overs</span>
          <strong>{current?.overs ?? "--"}</strong>
        </div>

        <div className="admin-stat-card">
          <Gauge size={22} />
          <span>Run Rate</span>
          <strong>
            {current ? Number(current.runRate).toFixed(2) : "--"}
          </strong>
        </div>
      </div>

      <div className="admin-ball-activity">
        <div className="admin-ball-header">
            <Activity size={22} />
            <h3>Live Ball Activity</h3>
        </div>

        {latestBall ? (
            <div className="admin-ball-details">
            <div>
                <span>Ball Sequence</span>
                <strong>#{latestBall.seq}</strong>
            </div>

            <div>
                <span>Innings</span>
                <strong>{latestBall.innings}</strong>
            </div>

            <div>
                <span>Over</span>
                <strong>{latestBall.over + 1}</strong>
            </div>

            <div>
                <span>Ball Number</span>
                <strong>{latestBall.ballInOver}</strong>
            </div>
            </div>
        ) : (
            <p>Loading latest ball information...</p>
        )}
        </div>

      <div className="admin-recent-balls">
        <h3>Recent Ball-by-Ball Activity</h3>

        {recentBalls.length === 0 ? (
            <p>No recent deliveries available.</p>
        ) : (
            <div className="admin-balls-list">
            {recentBalls.map((ball) => (
                <div className="admin-ball-row" key={ball.seq}>
                <div className="admin-ball-number">
                    <strong>{ball.over + 1}.{ball.ballInOver}</strong>
                    <span>Seq #{ball.seq}</span>
                </div>

                <div className="admin-ball-info">
                    <strong>
                    {ball.batter || "Batter"} vs {ball.bowler || "Bowler"}
                    </strong>

                    <span>
                    {ball.isWicket
                        ? "WICKET"
                        : `${ball.totalRuns} runs`}
                    {ball.extras > 0 ? ` • ${ball.extras} extras` : ""}
                    </span>

                    {ball.commentary && (
                    <p>{ball.commentary}</p>
                    )}
                </div>
                </div>
            ))}
            </div>
        )}
        </div>  

      {current && (
        <div className="admin-current-match">
          <h3>Current Innings Details</h3>
          <p>
            Batting Team: <strong>{current.battingTeam}</strong>
          </p>
          <p>
            Legal Balls: <strong>{current.legalBalls}</strong>
          </p>
          <p>
            Match Status: <strong>{score.match.status}</strong>
          </p>
        </div>
      )}
    </section>
  );
}

export default AdminDashboard;
