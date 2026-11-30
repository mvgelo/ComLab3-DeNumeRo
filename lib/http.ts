/**
 * `fetch` with a JSON body. Resolves to the raw Response, so each caller keeps its own
 * error handling; `init` carries extras such as an AbortSignal.
 */
export const sendJson = (url: string, method: string, body: unknown, init: RequestInit = {}) =>
  fetch(url, { ...init, method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
