import { useEffect, useState, useCallback } from "react";
import { API_BASE_URL, WS_BASE_URL } from "./config";

const API_URL = API_BASE_URL;

import { TeamFlag } from "./teamFlag";

function oversText(overs) {
  if (!overs) return "0.0";
  return String(overs);
}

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

export default function LiveHero({ match, innings, loading, error, onRetry }) {
  if (loading) {
    return (
      <section className="hero hero-loading">
        <div className="hero-loading-inner">
          <span className="live-dot"></span>
          <p>Loading live match…</p>
        </div>
      </section>
    );
  }

  if (error || !match) {
    return (
      <section className="hero hero-error">
        <div>
          <h2>Live match unavailable</h2>
          <p>{error || "No match data available right now."}</p>
          <button className="hero-retry" onClick={onRetry}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  const currentInnings =
    innings.find((item) => item.innings === match.currentInnings) ||
    innings[innings.length - 1];

  const teamAInnings = innings.find((item) => item.battingTeam === match.teamA);
  const teamBInnings = innings.find((item) => item.battingTeam === match.teamB);

  const isLive = match.status === "live";
  const isCompleted = match.status === "completed";

  const teamARuns = teamAInnings ? `${teamAInnings.runs}/${teamAInnings.wickets}` : "0/0";
  const teamBRuns = teamBInnings ? `${teamBInnings.runs}/${teamBInnings.wickets}` : "0/0";

  return (
    <section className="hero">
      <div className="hero-overlay" />

      <div className="hero-top">
        <span className={`hero-live ${isCompleted ? "is-completed" : ""}`}>
          <span className="live-dot" />
          {isCompleted ? "COMPLETED" : isLive ? "LIVE" : "SCHEDULED"}
        </span>
        <span className="hero-competition">
          {match.competition || match.format || "Cricket Match"}
        </span>
      </div>

      <div className="hero-teams">
        <div className="hero-team hero-team-left">
          <TeamFlag teamName={match.teamA} className="hero-flag" />
          <div className="hero-team-meta">
            <strong>{match.teamA}</strong>
            <span>Innings 1</span>
          </div>
          <div className="hero-score">
            <strong>{teamARuns}</strong>
            <span>{teamAInnings ? `${teamAInnings.overs} ov` : "yet to bat"}</span>
          </div>
        </div>

        <div className="hero-vs">VS</div>

        <div className="hero-team hero-team-right">
          <div className="hero-score">
            <strong>{teamBRuns}</strong>
            <span>{teamBInnings ? `${teamBInnings.overs} ov` : "yet to bat"}</span>
          </div>
          <div className="hero-team-meta">
            <strong>{match.teamB}</strong>
            <span>Innings 2</span>
          </div>
          <TeamFlag teamName={match.teamB} className="hero-flag" />
        </div>
      </div>

      <div className="hero-title-row">
        <h1 className="hero-title">
          {match.teamA} vs {match.teamB}
        </h1>
        <span className="hero-format">
          {match.format} · 1st Innings
        </span>
      </div>

      <div className="hero-meta">
        <span>{match.venue || "TBA Stadium"}</span>
        <span className="hero-dot">•</span>
        <span>{match.format}</span>
        {match.competition && (
          <>
            <span className="hero-dot">•</span>
            <span>{match.competition}</span>
          </>
        )}
      </div>

      <div className="hero-footer">
        <div className="hero-stat">
          <span>Current Run Rate</span>
          <strong>
            {currentInnings ? Number(currentInnings.runRate || 0).toFixed(2) : "0.00"}
          </strong>
        </div>
        <div className="hero-stat">
          <span>Overs</span>
          <strong>{oversText(currentInnings?.overs)}</strong>
        </div>
        <div className="hero-stat">
          <span>Wickets</span>
          <strong>{currentInnings?.wickets ?? 0}</strong>
        </div>
        {isCompleted && (
          <div className="hero-result">
            <strong className="hero-result-label">Match Complete</strong>
            <span className="hero-result-text">
              {match.winner ? `${match.winner} won` : "Match finished"}
              {match.result ? ` — ${match.result}` : ""}
            </span>
          </div>
        )}
      </div>

      <div className="hero-date">
        {formatDate(match.matchDate)}
        {match.startTime ? ` · ${match.startTime}` : ""}
      </div>
    </section>
  );
}