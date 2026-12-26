import { useState } from "react";

const COUNTRY_CODES = {
  india: "in",
  australia: "au",
  england: "eng",
  pakistan: "pak",
  southafrica: "rsa",
  "south africa": "rsa",
  newzealand: "nz",
  "new zealand": "nz",
  srilanka: "lk",
  "srilanka": "lk",
  "sri lanka": "lk",
  bangladesh: "bd",
  "west indies": "tt",
  england: "eng",
  nz: "nz",
  pak: "pak",
  india: "in",
  afganistan: "af",
  "afghanistan": "af",
  scotland: "scot",
  ireland: "irl",
  "new zealand": "nz",
};

const FALLBACK_COLORS = [
  "#5871ac",
  "#38bdf8",
  "#8b93b8",
  "#34d399",
  "#f8fafc",
  "#cbd5e1",
];

export function countryCodeFor(teamName = "") {
  const key = teamName.toLowerCase().replace(/\s+/g, "");
  return COUNTRY_CODES[key] || null;
}

export function flagUrlFor(teamName = "", size = 80) {
  const code = countryCodeFor(teamName);
  return code ? `https://flagcdn.com/w${size}/${code}.png` : null;
}

export function initialsFor(teamName = "") {
  const parts = teamName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function accentFor(teamName = "") {
  let hash = 0;
  const name = teamName.toLowerCase();
  for (let i = 0; i < name.length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

export function TeamFlag({ teamName, size = 46, className = "" }) {
  const url = flagUrlFor(teamName);
  const [failed, setFailed] = useState(false);

  if (url && !failed) {
    return (
      <img
        className={className}
        src={url}
        alt={teamName}
        width={size}
        height={Math.round((size * 5) / 8)}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className={`team-flag-fallback ${className}`}
      style={{ "--flag-accent": accentFor(teamName) }}
      aria-label={teamName}
    >
      {initialsFor(teamName)}
    </span>
  );
}