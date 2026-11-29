// Single place that decides which routes need no login and which get rate limits.
const PUBLIC_PAGES = ["/", "/user"];
const PUBLIC_PREFIXES = ["/user", "/api/kiosk/"];
const PUBLIC_API_EXACT = ["/api/equipment", "/api/student", "/api/subjects", "/api/auth/staff-qr"];
const PUBLIC_READ_ONLY_API = ["/api/student", "/api/equipment", "/api/subjects"];

export const isPublicPath = (path: string) =>
  PUBLIC_PAGES.includes(path) || PUBLIC_PREFIXES.some(prefix => path.startsWith(prefix)) || PUBLIC_API_EXACT.includes(path);

export const isRateLimitedPublicRequest = (path: string, method: string) =>
  path.startsWith("/api/kiosk/") || path === "/api/auth/staff-qr" || (PUBLIC_READ_ONLY_API.includes(path) && method === "GET");
