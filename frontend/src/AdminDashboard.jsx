import { API_BASE_URL } from "./config";
import { useEffect, useState, useCallback } from "react";
import {
  ShieldCheck,
  Play,
  Square,
  RefreshCw,
  Plus,
  Pencil,
  Eye,
  CheckCircle2,
  X,
  Loader2,
  Calendar,
  MapPin,
  Trophy,
  List,
  AlertCircle,
  CheckCircle,
  Activity,
} from "lucide-react";

const API_URL = API_BASE_URL;

const FORMATS = ["T20", "ODI", "Test"];
const STATUSES = ["scheduled", "live"];

const EMPTY_FORM = {
  teamA: "",
  teamB: "",
  venue: "",
  format: "T20",
  competition: "",
  matchDate: "",
  startTime: "",
  status: "scheduled",
};

const EMPTY_EDIT = {
  id: "",
  teamA: "",
  teamB: "",
  venue: "",
  format: "T20",
  competition: "",
  matchDate: "",
  startTime: "",
};

const toDateInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
};

const toTimeInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(
    date.getUTCMinutes()
  ).padStart(2, "0")}`;
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function statusLabel(status) {
  return status === "live"
    ? "Live"
    : status === "completed"
      ? "Completed"
      : "Scheduled";
}

function statusClass(status) {
  if (status === "live") return "status-live";
  if (status === "completed") return "status-completed";
  return "status-scheduled";
}

function AdminDashboard({ token }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState("create");
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [notice, setNotice] = useState("");
  const [actionId, setActionId] = useState(null);

  const [viewMatchId, setViewMatchId] = useState(null);
  const [viewData, setViewData] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewError, setViewError] = useState("");

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const fetchMatches = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/matches`, { headers });

      if (response.status === 401 || response.status === 403) {
        throw new Error(
          response.status === 403
            ? "Admin access required."
            : "Session expired. Please log in again."
        );
      }

      if (!response.ok) {
        throw new Error("Unable to fetch matches");
      }

      const data = await response.json();
      setMatches(data.matches || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchMatches();
    const interval = setInterval(fetchMatches, 20000);
    return () => clearInterval(interval);
  }, [fetchMatches]);

  function openCreate() {
    setFormMode("create");
    setForm(EMPTY_FORM);
    setFormError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEdit(match) {
    setFormMode("edit");
    setForm({
      id: match.id,
      teamA: match.teamA || "",
      teamB: match.teamB || "",
      venue: match.venue || "",
      format: match.format || "T20",
      competition: match.competition || "",
      matchDate: toDateInput(match.matchDate),
      startTime: toTimeInput(match.startTime),
    });
    setFormError("");
    setNotice("");
    setFormOpen(true);
  }

  function closeForm() {
    if (submitting) return;
    setFormOpen(false);
    setFormError("");
  }

  function updateField(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setFormError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!form.teamA.trim() || !form.teamB.trim()) {
      setFormError("Both team names are required.");
      return;
    }

    if (form.teamA.trim().toLowerCase() === form.teamB.trim().toLowerCase()) {
      setFormError("Team A and Team B must be different.");
      return;
    }

    if (!form.matchDate) {
      setFormError("Match date is required.");
      return;
    }

    if (!form.startTime) {
      setFormError("Start time is required.");
      return;
    }

    setSubmitting(true);

    try {
      const isEdit = formMode === "edit";

      const payload = {
        teamA: form.teamA.trim(),
        teamB: form.teamB.trim(),
        venue: form.venue.trim() || null,
        format: form.format,
        competition: form.competition.trim() || null,
        matchDate: form.matchDate,
        startTime: form.startTime,
        status: form.status,
      };

      const response = await fetch(
        isEdit ? `${API_URL}/matches/${form.id}` : `${API_URL}/matches`,
        {
          method: isEdit ? "PUT" : "POST",
          headers,
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to save match. Please try again."
        );
      }

      setNotice(
        isEdit
          ? "Match updated successfully."
          : "Match created successfully. It is now available in the match centre."
      );

      setFormOpen(false);
      setForm(EMPTY_FORM);
      setFormMode("create");

      await fetchMatches();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function fetchView(id) {
    setViewMatchId(id);
    setViewLoading(true);
    setViewError("");
    setViewData(null);

    try {
      const response = await fetch(`${API_URL}/matches/${id}`, {
        headers,
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Unable to load match.");
      }

      const [scoreResponse, ballsResponse] = await Promise.all([
        fetch(`${API_URL}/matches/${id}/score`, { headers }),
        fetch(`${API_URL}/matches/${id}/balls?since=0`, { headers }),
      ]);

      const scoreData = scoreResponse.ok ? await scoreResponse.json() : {};
      const ballsData = ballsResponse.ok ? await ballsResponse.json() : {};

      setViewData({
        match: data.match || data,
        innings: scoreData.innings || [],
        balls: (ballsData.balls || []).slice(0, 20),
      });
    } catch (err) {
      setViewError(err.message);
    } finally {
      setViewLoading(false);
    }
  }

  async function runAction(match, action) {
    setActionId(match.id);
    setNotice("");
    setError("");

    try {
      const response = await fetch(`${API_URL}/matches/${match.id}/${action}`, {
        method: "POST",
        headers,
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || `Unable to ${action} match.`
        );
      }

      setNotice(`Match ${match.id.slice(0, 8)} ${action} successful.`);
      await fetchMatches();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionId(null);
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-header">
        <div>
          <h2>
            <ShieldCheck size={24} /> Admin Dashboard
          </h2>
          <p>Create, edit, start and complete matches.</p>
        </div>
        <button className="admin-create-btn" onClick={openCreate}>
          <Plus size={18} /> + Create New Match
        </button>
      </header>

      {notice && (
        <div className="admin-notice success">
          <CheckCircle size={18} />
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      {error && (
        <div className="admin-notice error">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="admin-stats">
        <div className="admin-stat-card">
          <span>Total matches</span>
          <strong>{matches.length}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Live</span>
          <strong>{matches.filter((m) => m.status === "live").length}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Scheduled</span>
          <strong>
            {
              matches.filter((m) => m.status === "scheduled").length
            }
          </strong>
        </div>
        <div className="admin-stat-card">
          <span>Completed</span>
          <strong>
            {
              matches.filter((m) => m.status === "completed").length
            }
          </strong>
        </div>
      </div>

      <section className="admin-table-card">
        <header className="admin-table-header">
          <h3>
            <List size={19} /> All Matches
          </h3>
          <button className="admin-refresh" onClick={fetchMatches}>
            <RefreshCw size={15} /> Refresh
          </button>
        </header>

        {loading && <p className="card-status">Loading matches…</p>}

        {!loading && matches.length === 0 && (
          <div className="card-empty">
            <Trophy size={26} />
            <p>No matches yet. Create your first match to get started.</p>
          </div>
        )}

        {matches.length > 0 && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Match ID</th>
                  <th>Team A</th>
                  <th>Team B</th>
                  <th>Format</th>
                  <th>Venue</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((match) => (
                  <tr key={match.id}>
                    <td className="mono">
                      {match.id.slice(0, 8)}
                      <span className="id-full" title={match.id}>
                        {match.id}
                      </span>
                    </td>
                    <td>{match.teamA}</td>
                    <td>{match.teamB}</td>
                    <td>{match.format || "T20"}</td>
                    <td className="venue-cell">
                      <MapPin size={13} />
                      {match.venue || "—"}
                    </td>
                    <td>{formatDate(match.matchDate)}</td>
                    <td>
                      <span className={`badge ${statusClass(match.status)}`}>
                        {statusLabel(match.status)}
                      </span>
                    </td>
                    <td className="actions-cell">
                      <button
                        className="action-btn view"
                        onClick={() => fetchView(match.id)}
                        title="View match"
                      >
                        <Eye size={14} /> View
                      </button>
                      <button
                        className="action-btn edit"
                        onClick={() => openEdit(match)}
                        title="Edit match"
                      >
                        <Pencil size={14} /> Edit
                      </button>
                      <button
                        className="action-btn start"
                        disabled={actionId === match.id || match.status === "completed"}
                        onClick={() => runAction(match, "start")}
                        title="Start match"
                      >
                        <Play size={14} /> Start
                      </button>
                      <button
                        className="action-btn complete"
                        disabled={actionId === match.id || match.status === "completed"}
                        onClick={() => runAction(match, "complete")}
                        title="Complete match"
                      >
                        <CheckCircle2 size={14} /> Complete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {viewMatchId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <header className="modal-header">
              <div>
                <h3>Match View</h3>
                <p>
                  {viewData
                    ? `${viewData.match.teamA} vs ${viewData.match.teamB}`
                    : "Loading match..."}
                </p>
              </div>
              <button
                className="modal-close"
                onClick={() => setViewMatchId(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </header>

            <div className="modal-body">
              {viewLoading && (
                <p className="card-status">
                  <Loader2 size={16} className="spin" /> Loading match...
                </p>
              )}

              {viewError && <p className="card-error">{viewError}</p>}

              {viewData && !viewLoading && (
                <>
                  <div className="view-match-head">
                    <div>
                      <strong>{viewData.match.teamA}</strong>
                      <span>vs</span>
                      <strong>{viewData.match.teamB}</strong>
                    </div>
                    <span className={`badge ${statusClass(viewData.match.status)}`}>
                      {statusLabel(viewData.match.status)}
                    </span>
                  </div>

                  <ul className="detail-list">
                    <li>
                      <MapPin size={16} /> Venue
                      <strong>{viewData.match.venue || "—"}</strong>
                    </li>
                    <li>
                      <Trophy size={16} /> Format
                      <strong>{viewData.match.format || "T20"}</strong>
                    </li>
                    <li>
                      <Calendar size={16} /> Date
                      <strong>{formatDate(viewData.match.matchDate)}</strong>
                    </li>
                    <li>
                      <Activity size={16} /> Result
                      <strong>{viewData.match.result || "—"}</strong>
                    </li>
                  </ul>

                  <h4 className="view-section-title">Innings</h4>
                  <div className="view-innings">
                    {viewData.innings.length === 0 && (
                      <p className="card-subtitle">No innings data yet.</p>
                    )}
                    {viewData.innings.map((innings) => (
                      <div className="view-inning" key={innings.innings}>
                        <strong>Innings {innings.innings}</strong>
                        <span>
                          {innings.battingTeam} · {innings.runs}/{innings.wickets}
                        </span>
                        <span>{innings.overs} overs · RR {Number(innings.runRate || 0).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  <h4 className="view-section-title">Latest deliveries</h4>
                  <div className="view-balls">
                    {viewData.balls.length === 0 && (
                      <p className="card-subtitle">No deliveries yet.</p>
                    )}
                    {viewData.balls.map((ball) => (
                      <div className="view-ball" key={ball.seq}>
                        <span className="view-ball-over">
                          {ball.over}.{ball.ballInOver}
                        </span>
                        <span className="view-ball-text">
                          {ball.batter} — {ball.commentary}
                        </span>
                        <span className="view-ball-score">
                          {ball.totalRuns}
                          {ball.isWicket ? " W" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <footer className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setViewMatchId(null)}
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <header className="modal-header">
              <div>
                <h3>
                  {formMode === "create"
                    ? "Create New Match"
                    : "Edit Match"}
                </h3>
                <p>
                  {formMode === "create"
                    ? "Fill in the details to add a match to the centre."
                    : "Update the match details."}
                </p>
              </div>
              <button className="modal-close" onClick={closeForm} aria-label="Close">
                <X size={20} />
              </button>
            </header>

            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-grid">
                <label className="form-field">
                  <span>
                    Team A <em>*</em>
                  </span>
                  <input
                    type="text"
                    value={form.teamA}
                    onChange={(e) => updateField("teamA", e.target.value)}
                    placeholder="e.g. India"
                    required
                  />
                </label>

                <label className="form-field">
                  <span>
                    Team B <em>*</em>
                  </span>
                  <input
                    type="text"
                    value={form.teamB}
                    onChange={(e) => updateField("teamB", e.target.value)}
                    placeholder="e.g. Australia"
                    required
                  />
                </label>

                <label className="form-field">
                  <span>Venue</span>
                  <input
                    type="text"
                    value={form.venue}
                    onChange={(e) => updateField("venue", e.target.value)}
                    placeholder="e.g. Wankhede Stadium"
                  />
                </label>

                <label className="form-field">
                  <span>Competition</span>
                  <input
                    type="text"
                    value={form.competition}
                    onChange={(e) => updateField("competition", e.target.value)}
                    placeholder="e.g. IPL"
                  />
                </label>

                <label className="form-field">
                  <span>Match format</span>
                  <select
                    value={form.format}
                    onChange={(e) => updateField("format", e.target.value)}
                  >
                    {FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Initial status</span>
                  <select
                    value={form.status}
                    onChange={(e) => updateField("status", e.target.value)}
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status === "live" ? "Live" : "Scheduled"}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>
                    Match date <em>*</em>
                  </span>
                  <input
                    type="date"
                    value={form.matchDate}
                    onChange={(e) => updateField("matchDate", e.target.value)}
                    required
                  />
                </label>

                <label className="form-field">
                  <span>
                    Start time <em>*</em>
                  </span>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => updateField("startTime", e.target.value)}
                    required
                  />
                </label>
              </div>

              {formError && (
                <div className="admin-notice error">
                  <AlertCircle size={16} />
                  <span>{formError}</span>
                </div>
              )}

              <footer className="modal-actions">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={resetForm}
                  disabled={submitting}
                >
                  Reset Form
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={closeForm}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn primary" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="spin" /> Saving…
                    </>
                  ) : formMode === "create" ? (
                    "Create Match"
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminDashboard;