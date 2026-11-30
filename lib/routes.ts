// Single place that decides which routes need no login and which get rate limits.
const PUBLIC_PAGES = ["/", "/user"];
const PUBLIC_PREFIXES = ["/user/", "/api/kiosk/"];
const PUBLIC_API_EXACT = ["/api/equipment", "/api/student", "/api/subjects"];
// Staff sign-in happens before there is a session, so these two POST endpoints must be reachable. They rate-limit themselves.
const SIGN_IN_API = ["/api/auth/staff-qr", "/api/auth/staff-pin"];

export const isPublicPath = (path: string) =>
  PUBLIC_PAGES.includes(path) || PUBLIC_PREFIXES.some(prefix => path.startsWith(prefix)) || PUBLIC_API_EXACT.includes(path) || SIGN_IN_API.includes(path);

export const isRateLimitedPublicRequest = (path: string, method: string) =>
  path.startsWith("/api/kiosk/") || (PUBLIC_API_EXACT.includes(path) && method === "GET");
