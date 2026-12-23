import { API_BASE_URL, WS_BASE_URL } from "./config";
import { useEffect, useRef, useState } from "react";

const API_URL = API_BASE_URL;
const WS_URL = WS_BASE_URL;

function Chat({ token, user, matchId = "demo" }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const socketRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    let socket;
    let reconnectTimer;
    let active = true;

    async function loadMessages() {
      try {
        const response = await fetch(
          `${API_URL}/matches/${matchId}/chat`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Could not load chat.");
        }

        if (active) {
          setMessages(data.messages || []);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    function connectWebSocket() {
      if (!active) return;

      socket = new WebSocket(
        `${WS_URL}?matchId=${encodeURIComponent(matchId)}&since=0`
      );

      socketRef.current = socket;

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === "chat" && data.message) {
            setMessages((previous) => {
              const exists = previous.some(
                (message) => message.id === data.message.id
              );

              if (exists) return previous;

              return [...previous, data.message].slice(-100);
            });
          }
        } catch (err) {
          console.error("Chat message error:", err);
        }
      };

      socket.onclose = () => {
        if (active) {
          reconnectTimer = setTimeout(connectWebSocket, 2000);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    loadMessages();
    connectWebSocket();

    return () => {
      active = false;
      clearTimeout(reconnectTimer);

      if (socket) {
        socket.onclose = null;
        socket.close();
      }

      socketRef.current = null;
    };
  }, [matchId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage(event) {
    event.preventDefault();

    const messageText = text.trim();

    if (!messageText) return;

    if (!token) {
      setError("Please login to send messages.");
      return;
    }

    setSending(true);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/matches/${matchId}/chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: messageText }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Message could not be sent.");
      }

      if (data.message) {
        setMessages((previous) => {
          if (previous.some((message) => message.id === data.message.id)) {
            return previous;
          }

          return [...previous, data.message].slice(-100);
        });
      }

      setText("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="chat-section">
      <div className="chat-heading">
        <div>
          <h2>💬 Fan Community</h2>
          <p>Discuss every moment of the match.</p>
        </div>
        <span className="chat-live">LIVE CHAT</span>
      </div>

      <div className="chat-messages">
        {loading ? (
          <p className="chat-empty">Loading messages...</p>
        ) : messages.length === 0 ? (
          <p className="chat-empty">
            No messages yet. Start the conversation!
          </p>
        ) : (
          messages.map((message) => (
            <div className="chat-message" key={message.id}>
              <div className="chat-avatar">
                {(message.user?.name || "F").charAt(0).toUpperCase()}
              </div>

              <div className="chat-message-content">
                <div className="chat-message-meta">
                  <strong>{message.user?.name || "Fan"}</strong>
                  <span>
                    {message.createdAt
                      ? new Date(message.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
                <p>{message.text}</p>
              </div>
            </div>
          ))
        )}

        <div ref={bottomRef} />
      </div>

      {error && <p className="chat-error">{error}</p>}

      <form className="chat-form" onSubmit={sendMessage}>
        <input
          type="text"
          placeholder={
            token ? "Write your message..." : "Login to join the discussion"
          }
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={500}
          disabled={!token || sending}
        />

        <button
          type="submit"
          disabled={!token || sending || !text.trim()}
        >
          {sending ? "Sending..." : "Send"}
        </button>
      </form>

      <p className="chat-user">
        {user ? `Logged in as ${user.name}` : "Login required to send messages"}
      </p>
    </section>
  );
}

export default Chat;
