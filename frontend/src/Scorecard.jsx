import { API_BASE_URL } from "./config";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const API_URL = API_BASE_URL;

const cacheKey = (id) => `scorecard-cache-${id}`;

function loadCached(id) {
  try {
    const raw = localStorage.getItem(cacheKey(id));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function saveCache(id, data) {
  try {
    localStorage.setItem(cacheKey(id), JSON.stringify(data));
  } catch (e) {
    // ignore quota/storage errors
  }
}

function Scorecard({ matchId = "demo" }) {
  const [innings, setInnings] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [selectedInnings, setSelectedInnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);

  async function fetchScorecard() {
    try {
      const response = await fetch(
        `${API_URL}/matches/${matchId}/score`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load scorecard");
      }

      setInnings(data.innings || []);
      setSummaries(data.summaries || []);
      saveCache(matchId, data);
      setOffline(false);

      // Set default innings only when no selection exists.
      setSelectedInnings((previous) => {
        if (previous !== null) {
          return previous;
        }

        return data.match.currentInnings;
      });

      setError("");
    } catch (err) {
      // Offline or network error: fall back to the last cached scorecard.
      const cached = loadCached(matchId);
      if (cached) {
        setInnings(cached.innings || []);
        setSummaries(cached.summaries || []);
        setSelectedInnings((previous) => {
          if (previous !== null) return previous;
          return cached.match?.currentInnings ?? cached.innings?.[0]?.innings ?? null;
        });
        setOffline(true);
        setError("");
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchScorecard();

    const interval = setInterval(fetchScorecard, 5000);

    return () => clearInterval(interval);
  }, [matchId]);

  const current = innings.find(
    item => item.innings === selectedInnings
  );

  if (loading) return <p>Loading scorecard...</p>;

  if (error) return <p className="scorecard-error">{error}</p>;

  if (!current) return <p>No scorecard available.</p>;

  return (
    <section className="scorecard-section">
      {offline && (
        <p className="scorecard-offline">
          You're offline — showing the last saved scorecard. Reconnect to update.
        </p>
      )}

      <h2>Match Scorecard</h2>

      <div className="scorecard-tabs">
        <label htmlFor="innings-select">Select innings:</label>

        <select
            id="innings-select"
            value={selectedInnings || ""}
            onChange={(e) => setSelectedInnings(Number(e.target.value))}
        >
            {innings.map((item) => (
            <option key={item.innings} value={item.innings}>
                {item.battingTeam} - Innings {item.innings}
            </option>
            ))}
        </select>
        </div>
      <div className="scorecard-summary">
        <h3>{current.battingTeam}</h3>
        <h2>
          {current.runs}/{current.wickets}
        </h2>
        <p>
          Overs: {current.overs} | Run Rate: {current.runRate}
        </p>
      </div>

      <h3>Batting</h3>

      <div className="scorecard-table">
        <table>
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {current.batting.map((player, index) => (
              <tr key={index}>
                <td>{player.batter}</td>
                <td>{player.runs}</td>
                <td>{player.balls}</td>
                <td>{player.fours}</td>
                <td>{player.sixes}</td>
                <td>{player.strikeRate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Bowling</h3>

      <div className="scorecard-table">
        <table>
          <thead>
            <tr>
              <th>Bowler</th>
              <th>O</th>
              <th>R</th>
              <th>W</th>
              <th>Eco</th>
            </tr>
          </thead>
          <tbody>
            {current.bowling.map((player, index) => (
              <tr key={index}>
                <td>{player.bowler}</td>
                <td>{player.overs}</td>
                <td>{player.runs}</td>
                <td>{player.wickets}</td>
                <td>{player.economy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Extras</h3>

      <p>
        Total: {current.extras.total} |
        Wides: {current.extras.wides} |
        No-balls: {current.extras.noBalls} |
        Byes: {current.extras.byes} |
        Leg-byes: {current.extras.legByes}
      </p>

      <h3>Fall of Wickets</h3>

      {current.fallOfWickets.length === 0 ? (
        <p>No wickets have fallen.</p>
      ) : (
        <div className="fall-of-wickets">
          {current.fallOfWickets.map((wicket, index) => (
            <p key={index}>
              {wicket.wicket}. {wicket.batter} -
              {wicket.score} ({wicket.over})
            </p>
          ))}
        </div>
      )}

      {summaries.length > 0 && (
        <div className="innings-summaries">
          <h3>
            <Sparkles size={18} /> AI Innings Summaries
          </h3>

          {summaries.map((summary) => (
            <div className="innings-summary" key={summary.innings}>
              <h4>Innings {summary.innings}</h4>
              {summary.summary && <p className="innings-summary-text">{summary.summary}</p>}
              <ul>
                {Array.isArray(summary.highlights) &&
                  summary.highlights.map((highlight, index) => (
                    <li key={index}>{highlight}</li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default Scorecard;
