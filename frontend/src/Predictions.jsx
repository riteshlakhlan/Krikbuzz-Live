import { API_BASE_URL } from "./config";
import { useState } from "react";

const API_URL = API_BASE_URL;

function Predictions({
  token,
  matchId = "demo",
  currentInnings,
  matchStatus,
}) {
  const [innings, setInnings] = useState(currentInnings || 1);
  const [over, setOver] = useState(0);
  const [bucket, setBucket] = useState("6-10");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const isCompleted = matchStatus === "completed";

  async function submitPrediction(event) {
    event.preventDefault();
    setMessage("");

    if (isCompleted) {
      setMessage("Match completed. Predictions are closed.");
      return;
    }

    if (!token) {
      setMessage("Please login before submitting a prediction.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/matches/${matchId}/predictions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ innings, over, bucket }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Prediction failed.");
      }

      setMessage("Prediction submitted successfully!");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="prediction-section">
      <div className="prediction-heading">
        <h2>🏏 Over Prediction</h2>
        <p>Predict the total runs in the next over.</p>
      </div>

      {isCompleted && (
        <p className="prediction-message">
          Match completed. Predictions are closed.
        </p>
      )}

      <form onSubmit={submitPrediction}>
        <fieldset disabled={isCompleted || loading}>
          <label>
            Innings
            <input
              type="number"
              min="1"
              value={innings}
              onChange={(e) => setInnings(Number(e.target.value))}
              required
            />
          </label>

          <label>
            Over number (0-based)
            <input
              type="number"
              min="0"
              value={over}
              onChange={(e) => setOver(Number(e.target.value))}
              required
            />
          </label>

          <label>
            Predicted runs
            <select
              value={bucket}
              onChange={(e) => setBucket(e.target.value)}
            >
              <option value="0-5">0–5 runs</option>
              <option value="6-10">6–10 runs</option>
              <option value="11+">11+ runs</option>
            </select>
          </label>

          <button type="submit">
            {loading ? "Submitting..." : "Submit Prediction"}
          </button>
        </fieldset>
      </form>

      {message && (
        <p className="prediction-message">{message}</p>
      )}
    </section>
  );
}

export default Predictions;
