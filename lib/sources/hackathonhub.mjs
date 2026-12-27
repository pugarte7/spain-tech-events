// Hackathon Hub publishes its upcoming events for machines at /llms-full.txt:
// one "## Title" block each, with "- **Field:** value" lines.
import { enrich } from "../pages.mjs";
import { publicUrl } from "../socials.mjs";

export function parse(text) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n## /).slice(1);
  if (!blocks.some((b) => b.includes("**Location:**"))) throw new Error("hackathonhub: no listings");
  return blocks.flatMap((block) => {
    const field = (name) => block.match(new RegExp(`^- \\*\\*${name}:\\*\\* (.*)$`, "m"))?.[1]?.trim() ?? null;
    const location = field("Location"), url = field("URL"), [start, end] = (field("Date") ?? "").split(" — ");
    if (!/^https:\/\/hackathonhub\.eu\/events\/[\w-]+$/.test(url) || !start || !/, ES$/.test(location ?? "")) return [];
    // The list of fields is a paragraph too: the prose comes after it.
    const description = block.split(/\n\n/).slice(1).filter((part) => !/^\s*- \*\*/.test(part)).join(" ")
      .replace(/\s*Curated on Hackathon Hub[^.]*\./g, "").trim();
    return [{
      source: "hackathonhub", source_id: url, title: block.split("\n")[0].trim(), url, start, end: end ?? null,
      city: location.split(",")[0].trim(), venue: null, online: field("Format") === "online",
      organizer: null, description, tags: field("Tags"),
      free: null, registration: null, fallback_type: "hackathon", trusted: true,
    }];
  });
}
// The Markdown front matter gives the direct organiser/registration URL.
// Check the canonical URL before associating the two pages.
export async function crawl(http) {
  const events = parse(await http.text("https://hackathonhub.eu/llms-full.txt"));
  return enrich(events, async (event) => {
    const markdown = await http.text(event.url + ".md");
    const header = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
    const url = publicUrl(header.match(/^url: "([^"]+)"/m)?.[1]);
    if (!url || header.match(/^canonical: "([^"]+)"/m)?.[1] !== event.url)
      throw new Error("hackathonhub: missing original link");
    event.register_url = url;
  });
}
