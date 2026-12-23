import { API_BASE_URL } from "./config";
import { useState } from "react";
import { BrainCircuit, Send, Loader2 } from "lucide-react";

const API_URL = API_BASE_URL;

function AskMatch({ matchId = "demo" }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleAsk = async (e) => {
    e.preventDefault();

    if (!question.trim() || loading) return;

    setLoading(true);
    setError("");
    setAnswer("");

    try {
      const response = await fetch(
        `${API_URL}/matches/${matchId}/ask`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            question: question.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to get an answer.");
      }

      setAnswer(data.answer);
      setQuestion("");
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="ask-match-section">
      <div className="ask-match-header">
        <BrainCircuit size={25} />
        <div>
          <h2>Ask the Match</h2>
          <p>Ask questions about the live cricket match.</p>
        </div>
      </div>

      <div className="ask-match-content">
        <form onSubmit={handleAsk} className="ask-match-form">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Example: What is the current score?"
            maxLength={500}
            disabled={loading}
          />

          <button
            type="submit"
            disabled={loading || !question.trim()}
          >
            {loading ? (
              <Loader2 className="spin" size={18} />
            ) : (
              <Send size={18} />
            )}
            {loading ? "Asking..." : "Ask"}
          </button>
        </form>

        {answer && (
          <div className="ask-match-answer">
            <strong>Match Assistant</strong>
            <p>{answer}</p>
          </div>
        )}

        {error && (
          <p className="ask-match-error">{error}</p>
        )}
      </div>
    </section>
  );
}

export default AskMatch;
