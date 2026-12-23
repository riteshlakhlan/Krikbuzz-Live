
const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const WS_BASE_URL =
  import.meta.env.VITE_WS_URL || "ws://localhost:5000/ws";

export { API_BASE_URL, WS_BASE_URL };
