// The code at the end of a link that somebody copies: spaintechevents.com/mcp?c=… It counts how many links are used and how
// many are used again another day (api/_installs.js), and says nothing of whoever copied it. A new one each time, made here and
// kept nowhere. api/_open.js also sends this function to the browser as its own source, so it uses nothing from outside.

/** Three characters say the day it is made, in Spain, and eight come out at random. None looks like another: no 0, 1, i, l, o. */
export function newCode(now = Date.now()) {
  const letters = "23456789abcdefghjkmnpqrstuvwxyz", today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(now);
  let day = Math.max(0, (Date.parse(today) - Date.UTC(2026, 11, 28)) / 86_400_000), code = "";
  for (let i = 0; i < 3; i++) { code = letters[day % 31] + code; day = Math.floor(day / 31); }
  while (code.length < 11) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < 248) code += letters[byte % 31]; // 248 is 31 times 8: each letter as likely as the rest
  }
  return code;
}

/** The address to copy. A browser that asks not to be tracked gets it with no code. */
export function ownAddress(address) {
  return navigator.globalPrivacyControl || navigator.doNotTrack === "1" ? address : `${address}?c=${newCode()}`;
}
