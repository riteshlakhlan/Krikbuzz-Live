import { useEffect, useState } from "react";
import { API_BASE_URL } from "./config";
import { Trophy, TrendingUp, ExternalLink } from "lucide-react";

const API_URL = API_BASE_URL;

export default function Leaderboard({ matchId = "demo" }) {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await fetch(`${API_URL}/matches/${matchId}/leaderboard`);
        if (!response.ok) throw new Error("Failed to load leaderboard");
        const data = await response.json();
        if (!active) return;
        setPlayers(data.leaderboard || data.players || []);
        setError("");
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    const interval = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [matchId]);

  return (
    <section className="card leaderboard-card">
      <header className="card-header compact">
        <h2>
          <Trophy size={20} /> Leaderboard
        </h2>
        <span className="live-pill">
          <span className="live-dot" /> LIVE
        </span>
      </header>

      {loading && <p className="card-status">Loading leaderboard…</p>}

      {error && <p className="card-error">{error}</p>}

      {!loading && !error && players.length === 0 && (
        <div className="card-empty">
          <TrendingUp size={26} />
          <p>No predictions scored yet. Be the first to predict!</p>
        </div>
      )}

      {players.length > 0 && (
        <>
          <ul className="leaderboard-list">
            {players.slice(0, 5).map((player, index) => {
              const rank = index + 1;
              return (
                <li key={player.id || player.userId || rank} className={`lb-row lb-rank-${rank}`}>
                  <span className="lb-rank">{rank}</span>
                  <span className="lb-avatar">
                    {(player.name || player.username || "?").charAt(0).toUpperCase()}
                  </span>
                  <span className="lb-info">
                    <strong>{player.name || player.username || "Fan"}</strong>
                    <span>{player.email ? "Fan" : "Predictor"}</span>
                  </span>
                  <span className="lb-points">{player.points ?? player.score ?? 0}</span>
                </li>
              );
            })}
          </ul>
          <button className="card-link" type="button">
            View all <ExternalLink size={14} />
          </button>
        </>
      )}
    </section>
  );
}