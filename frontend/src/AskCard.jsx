import { API_BASE_URL } from "./config";
import { useState, useRef } from "react";
import { BrainCircuit, Send, Loader2, Mic, MicOff } from "lucide-react";

const API_URL = API_BASE_URL;

function getSpeechRecognition() {
  if (typeof window === "undefined") return null;
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  return Ctor || null;
}

const SUGGESTIONS = [
  "What is the current run rate?",
  "Who is the current batter?",
  "What is the score?",
];

export default function AskCard({ matchId = "demo" }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  function startListening() {
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setError("Voice input is not supported in this browser.");
      return;
    }

    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
      setError("");
    };

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setQuestion((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };

    recognition.onerror = (event) => {
      setError(event.error === "not-allowed" ? "Microphone access was denied." : `Voice input error: ${event.error}`);
      setListening(false);
    };

    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  }

  function stopListening() {
    if (recognitionRef.current) recognitionRef.current.stop();
  }

  async function ask(value) {
    const text = (value ?? question).trim();
    if (!text || loading) return;

    setLoading(true);
    setError("");
    setAnswer("");

    try {
      const response = await fetch(`${API_URL}/matches/${matchId}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });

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
  }

  return (
    <section className="card ask-card">
      <header className="card-header compact">
        <h2>
          <BrainCircuit size={20} /> Ask the Match
        </h2>
        <span className="live-pill">AI</span>
      </header>

      <p className="card-subtitle" style={{ marginBottom: 14 }}>
        Ask questions about the live match.
      </p>

      <form
        className="ask-body"
        onSubmit={(event) => {
          event.preventDefault();
          ask();
        }}
      >
        <div className="ask-input-row">
          <textarea
            className="ask-input"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about the current match... or use the mic"
            maxLength={500}
            rows={2}
            disabled={loading}
          />
          <button
            type="button"
            className={`ask-mic ${listening ? "listening" : ""}`}
            onClick={listening ? stopListening : startListening}
            title={listening ? "Stop listening" : "Ask by voice"}
            aria-label="Ask by voice"
          >
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        </div>

        {listening && (
          <p className="ask-listening">
            <span className="live-dot" /> Listening... speak your question
          </p>
        )}

        <div className="ask-suggestions">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="ask-suggestion"
              onClick={() => {
                setQuestion(suggestion);
                ask(suggestion);
              }}
              disabled={loading}
            >
              {suggestion}
            </button>
          ))}
        </div>

        <button type="submit" className="btn primary" disabled={loading || !question.trim()}>
          {loading ? (
            <>
              <Loader2 size={16} className="spin" /> Asking...
            </>
          ) : (
            <>
              <Send size={16} /> Ask
            </>
          )}
        </button>
      </form>

      {error && <p className="ask-error" style={{ marginTop: 12 }}>{error}</p>}

      {answer && (
        <div className="ask-answer" style={{ marginTop: 14 }}>
          <strong>Match Assistant</strong>
          <p>{answer}</p>
        </div>
      )}
    </section>
  );
}