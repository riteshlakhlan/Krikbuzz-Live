
import { useEffect, useState } from "react";
import { API_BASE_URL } from "./config";

function CricketSimulation({ matchId = "demo" }) {
  const [latestBall, setLatestBall] = useState(null);
  const [animation, setAnimation] = useState("waiting");

  useEffect(() => {
    let lastSeq = 0;
    let active = true;
    let timer;

    async function fetchLatestBall() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/matches/${matchId}/balls/latest`
        );

        if (!response.ok) return;

        const data = await response.json();
        const ball = data.ball;

        if (!active || !ball || ball.seq <= lastSeq) return;

        lastSeq = ball.seq;

        let type = "dot";

        if (ball.isWicket) {
          type = "wicket";
        } else if (ball.runsBatter === 6) {
          type = "six";
        } else if (ball.runsBatter === 4) {
          type = "four";
        } else if (ball.totalRuns > 0) {
          type = "runs";
        }

        setLatestBall(ball);
        setAnimation(type);
      } catch (error) {
        console.error("Cricket simulation error:", error);
      }
    }

    fetchLatestBall();
    timer = setInterval(fetchLatestBall, 3000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [matchId]);

  const deliveryNumber =
    latestBall &&
    Number.isFinite(latestBall.over) &&
    Number.isFinite(latestBall.ballInOver)
      ? `${latestBall.over + 1}.${latestBall.ballInOver}`
      : "";

  function getResult() {
    if (!latestBall) return "Waiting for next delivery...";

    if (animation === "wicket") return "WICKET!";
    if (animation === "six") return "SIX!";
    if (animation === "four") return "FOUR!";
    if (animation === "dot") return "DOT BALL";

    return `${latestBall.totalRuns} RUN${
      latestBall.totalRuns === 1 ? "" : "S"
    }`;
  }

  return (
    <section className={`cricket-simulation ${animation}`}>
      <div className="simulation-heading">
        <div>
          <h2>Live Cricket Simulation</h2>
          <p>Watch every delivery in action</p>
        </div>

        <span className="simulation-live">
          <span className="live-dot"></span>
          LIVE
        </span>
      </div>

      <div
        className="cricket-ground"
        key={latestBall?.seq ?? "waiting"}
      >
        <div className="ground-boundary"></div>

        <div className="cricket-pitch">
          <div className="pitch-stumps">▥</div>

          <div className="pitch-batter">🏏</div>

          <div className="pitch-ball">🔴</div>

          <div className="pitch-bowler">🏃</div>

          <div className="pitch-stumps second">▥</div>
        </div>

        <div className="fielder fielder-one">🧍</div>
        <div className="fielder fielder-two">🧍</div>
        <div className="fielder fielder-three">🧍</div>
        <div className="fielder fielder-four">🧍</div>

        <div className="simulation-result">
          {getResult()}
        </div>
      </div>

      {latestBall && (
        <div className="simulation-details">
          <div>
            <span>BATTER</span>
            <strong>{latestBall.batter || "Unknown"}</strong>
          </div>

          <div>
            <span>BOWLER</span>
            <strong>{latestBall.bowler || "Unknown"}</strong>
          </div>

          <div>
            <span>DELIVERY</span>
            <strong>{deliveryNumber || "—"}</strong>
          </div>
        </div>
      )}
    </section>
  );
}

export default CricketSimulation;
