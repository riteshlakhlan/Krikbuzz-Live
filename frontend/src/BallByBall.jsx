import { useEffect, useState, useCallback } from "react";
import { API_BASE_URL } from "./config";
import { Activity, ShieldX, ChevronDown, ChevronUp, Trophy } from "lucide-react";

const API_URL = API_BASE_URL;

const PREVIEW_COUNT = 10;

function deliveryLabel(ball) {
  if (!ball) return "—";
  if (!Number.isFinite(ball.over) || !Number.isFinite(ball.ballInOver)) return "—";
  return `${ball.over}.${ball.ballInOver}`;
}

function ballKind(ball) {
  if (!ball) return "dot";
  if (ball.isWicket) return "wicket";
  if (ball.runsBatter === 6) return "six";
  if (ball.runsBatter === 4) return "four";
  if (ball.totalRuns > 0) return "runs";
  return "dot";
}

function inningsLabel(ball) {
  return ball.innings === 1 ? "1st Innings" : "2nd Innings";
}

function ScoreSummary({ innings, currentInnings, match }) {
  const current =
    innings?.find((item) => item.innings === currentInnings) ||
    innings?.[innings.length - 1];

  return (
    <div className="commentary-score-summary">
      <div className="score-summary-teams">
        <div className="score-summary-team">
          <strong>{match?.teamA}</strong>
          <span>
            {innings?.find((i) => i.battingTeam === match?.teamA)
              ? `${innings.find((i) => i.battingTeam === match?.teamA).runs}/${innings.find((i) => i.battingTeam === match?.teamA).wickets}`
              : "0/0"}
          </span>
        </div>
        <span className="score-summary-vs">VS</span>
        <div className="score-summary-team score-summary-team-right">
          <strong>{match?.teamB}</strong>
          <span>
            {innings?.find((i) => i.battingTeam === match?.teamB)
              ? `${innings.find((i) => i.battingTeam === match?.teamB).runs}/${innings.find((i) => i.battingTeam === match?.teamB).wickets}`
              : "0/0"}
          </span>
        </div>
      </div>
      {current && (
        <div className="score-summary-current">
          <span>
            Current · {current.battingTeam}
          </span>
          <strong>
            {current.runs}/{current.wickets} · {current.overs} overs · RR{" "}
            {Number(current.runRate || 0).toFixed(2)}
          </strong>
        </div>
      )}
    </div>
  );
}

export default function BallByBall({ matchId = "demo" }) {
  const [balls, setBalls] = useState([]);
  const [innings, setInnings] = useState([]);
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [ballsRes, scoreRes] = await Promise.all([
        fetch(`${API_URL}/matches/${matchId}/balls?since=0`),
        fetch(`${API_URL}/matches/${matchId}/score`),
      ]);

      const ballsData = ballsRes.ok ? await ballsRes.json() : {};
      const scoreData = scoreRes.ok ? await scoreRes.json() : {};

      const list = Array.isArray(ballsData.balls) ? ballsData.balls : [];

      // Keep all deliveries, newest first (latest ball on top).
  const sorted = [...list].sort((a, b) => b.seq - a.seq);

  setBalls(sorted);
      setInnings(scoreData.innings || []);
      setMatch(scoreData.match || null);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, [loadData]);

  // balls is already newest-first; preview shows the latest 10 on top.
  const visibleBalls = showAll ? balls : balls.slice(0, PREVIEW_COUNT);

  // The latest delivery is bowled to the current striker, so mark its batter.
  const latestSeq = balls.length > 0 ? balls[0].seq : null;

  const toggleShowAll = () => setShowAll((prev) => !prev);

  return (
    <section className="card commentary-card">
      <header className="card-header">
        <div>
          <h2>
            <Activity size={20} /> Ball-by-Ball Commentary
          </h2>
          <p className="card-subtitle">
            {showAll
              ? `All ${balls.length} deliveries`
              : `Latest ${Math.min(PREVIEW_COUNT, balls.length)} of ${balls.length} deliveries`}{" "}
            <span className="striker-legend">
              <span className="striker-badge">*</span> current striker
            </span>
          </p>
        </div>
        <span className="live-pill">
          <span className="live-dot" /> LIVE
        </span>
      </header>

      {loading && balls.length === 0 && (
        <p className="card-status">Loading commentary…</p>
      )}

      {error && <p className="card-error">{error}</p>}

      {!loading && !error && balls.length === 0 && (
        <div className="card-empty">
          <ShieldX size={28} />
          <p>No deliveries yet. The ball-by-ball feed will appear here.</p>
        </div>
      )}

      {balls.length > 0 && (
        <ScoreSummary
          innings={innings}
          currentInnings={match?.currentInnings}
          match={match}
        />
      )}

      <div className="balls-list">
        {visibleBalls.map((ball) => {
          const kind = ballKind(ball);
          return (
            <article className={`ball-row ${kind}`} key={ball.seq}>
              <div className="ball-over">
                <strong>{deliveryLabel(ball)}</strong>
                <span>{inningsLabel(ball)}</span>
              </div>

              <div className="ball-main">
                <div className="ball-batter">
                  <span className="ball-batter-name">{ball.batter}</span>
                  {ball.seq === latestSeq && (
                    <span className="striker-badge" title="Current striker">
                      *
                    </span>
                  )}
                  <span className="ball-bowler">vs {ball.bowler}</span>
                </div>
                <p className="ball-commentary">{ball.commentary}</p>
                <div className="ball-tags">
                  {ball.isWicket && (
                    <span className="tag tag-wicket">
                      <ShieldX size={13} /> Wicket · {ball.wicketType || "Dismissal"}
                    </span>
                  )}
                  {!ball.isWicket && ball.runsBatter === 6 && (
                    <span className="tag tag-six">SIX</span>
                  )}
                  {!ball.isWicket && ball.runsBatter === 4 && (
                    <span className="tag tag-four">FOUR</span>
                  )}
                  {!ball.isWicket && ball.totalRuns > 0 && (
                    <span className="tag tag-runs">{ball.totalRuns} run(s)</span>
                  )}
                  {ball.isLegal === false && (
                    <span className="tag tag-extra">
                      {ball.extraType || "Illegal delivery"}
                    </span>
                  )}
                </div>
              </div>

              <div className="ball-score">
                <strong className={ball.totalRuns > 0 ? "runs" : "dot"}>
                  {ball.totalRuns}
                </strong>
                <span>runs</span>
              </div>
            </article>
          );
        })}
      </div>

      {balls.length > PREVIEW_COUNT && (
        <button
          className="card-link"
          type="button"
          onClick={toggleShowAll}
          aria-expanded={showAll}
        >
          {showAll ? (
            <>
              Show less <ChevronUp size={15} />
            </>
          ) : (
            <>
              View all commentary ({balls.length} balls) <ChevronDown size={15} />
            </>
          )}
        </button>
      )}
    </section>
  );
}