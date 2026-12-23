// Public Telegram channels that announce events in Spain and are missing from
// the community directory telegram.mjs starts from. Same reading of the posts.
import { collect } from "../coverage.mjs";
import { polite } from "../polite.mjs";
import { channel } from "./posts.mjs";
import { messages, record } from "./telegram.mjs";

const CHANNELS = [
  ["murciatech", "Murcia Tech", "Murcia", "software development"],
  ["euskalhack", "EuskalHack", "San Sebastián", "cybersecurity"],
  ["librelabucm", "LibreLabUCM", "Madrid", "linux open source"],
  ["xopscon", "X-Ops Conference", "Madrid", "devops cybersecurity"],
  ["geekscat", "Geeks.CAT", "Girona", "software development"],
];

export async function crawl(http, now = new Date()) {
  const web = polite(http), today = now.toISOString().slice(0, 10);
  return collect("telegram extra", CHANNELS, async ([handle, name, location, topics], add) => {
    const found = messages(await web.text(`https://t.me/s/${handle}`), handle);
    if (!found.length) throw new Error(`Missing Telegram channel ${handle}`);
    add(found.map((message) => record(message, channel({ name, location, topics }, handle), today)).filter(Boolean));
  });
}
