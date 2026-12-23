import { API_BASE_URL } from "./config";
import { useEffect, useState } from "react";

const API_URL = API_BASE_URL;

function Leaderboard({ matchId = "demo" }) {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadLeaderboard() {
    try {
      setError("");

      const response = await fetch(
        `${API_URL}/matches/${matchId}/leaderboard`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not load leaderboard.");
      }

      setPlayers(data.leaderboard || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLeaderboard();

    const interval = setInterval(loadLeaderboard, 10000);

    return () => clearInterval(interval);
  }, [matchId]);

  return (
    <section className="leaderboard-section">
      <div className="leaderboard-heading">
        <div>
          <h2>🏆 Prediction Leaderboard</h2>
          <p>See who is leading the prediction game.</p>
        </div>
        <span className="leaderboard-live">LIVE</span>
      </div>

      {loading ? (
        <p className="leaderboard-status">Loading leaderboard...</p>
      ) : error ? (
        <p className="leaderboard-error">{error}</p>
      ) : players.length === 0 ? (
        <p className="leaderboard-status">
          No predictions yet. Be the first to participate!
        </p>
      ) : (
        <div className="leaderboard-table-wrapper">
          <table className="leaderboard-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Points</th>
                <th>Predictions</th>
                <th>Correct</th>
              </tr>
            </thead>

            <tbody>
              {players.map((player, index) => (
                <tr key={player.userId || player.id || index}>
                  <td>
                    {player.rank === 1 ? "🥇" :
                     player.rank === 2 ? "🥈" :
                     player.rank === 3 ? "🥉" :
                     `#${player.rank}`}
                  </td>
                  <td className="leaderboard-player">
                    {player.name}
                  </td>
                  <td className="leaderboard-points">
                    {player.points}
                  </td>
                  <td>{player.predictions}</td>
                  <td>{player.correctPredictions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default Leaderboard;
