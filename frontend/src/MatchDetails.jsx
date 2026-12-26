import { Shield, MapPin, CalendarClock, Trophy } from "lucide-react";
import { TeamFlag } from "./teamFlag";

const INDIAN_FLAG = "https://flagcdn.com/w80/in.png";
const AUSTRALIA_FLAG = "https://flagcdn.com/w80/au.png";

export default function MatchDetails({ match, innings }) {
  if (!match) return null;

  const current =
    innings.find((item) => item.innings === match.currentInnings) ||
    innings[innings.length - 1];

  return (
    <section className="card details-card">
      <header className="card-header">
        <h2>
          <Trophy size={20} /> Match Details
        </h2>
        <span className="live-pill">
          <span className="live-dot" /> LIVE
        </span>
      </header>

      <div className="detail-teams">
        <div className="detail-team">
          <TeamFlag teamName={match.teamA} className="detail-flag" />
          <strong>{match.teamA}</strong>
          <span>
            {innings.find((i) => i.battingTeam === match.teamA)
              ? `${innings.find((i) => i.battingTeam === match.teamA).runs}/${innings.find((i) => i.battingTeam === match.teamA).wickets}`
              : "0/0"}
          </span>
        </div>

        <div className="detail-vs">VS</div>

        <div className="detail-team">
          <strong>{match.teamB}</strong>
          <span>
            {innings.find((i) => i.battingTeam === match.teamB)
              ? `${innings.find((i) => i.battingTeam === match.teamB).runs}/${innings.find((i) => i.battingTeam === match.teamB).wickets}`
              : "0/0"}
          </span>
          <TeamFlag teamName={match.teamB} className="detail-flag" />
        </div>
      </div>

      <ul className="detail-list">
        <li>
          <MapPin size={16} />
          <span>Venue</span>
          <strong>{match.venue || "TBA Stadium"}</strong>
        </li>
        <li>
          <CalendarClock size={16} />
          <span>Competition</span>
          <strong>{match.competition || match.format || "Cricket Match"}</strong>
        </li>
        <li>
          <Shield size={16} />
          <span>Format</span>
          <strong>{match.format || "T20"}</strong>
        </li>
        <li>
          <CalendarClock size={16} />
          <span>Date &amp; Time</span>
          <strong>
            {match.matchDate
              ? new Date(match.matchDate).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "—"}
            {match.startTime ? ` · ${match.startTime}` : ""}
          </strong>
        </li>
      </ul>

      <div className="detail-current">
        <span>Current innings</span>
        <strong>
          {current ? `${current.battingTeam} · ${current.overs} overs` : "—"}
        </strong>
      </div>
    </section>
  );
}