// Sources added since December 2026 say what they are instead of using the
// browser user agent of lib/http.mjs. A site that refuses it is left out.
export const AGENT = "events-index-bot/1.0";

export const polite = (http) => ({
  text: (url, headers, body) => http.text(url, { ...headers, "user-agent": AGENT }, body),
  json: (url, headers, body) => http.json(url, { ...headers, "user-agent": AGENT }, body),
});
