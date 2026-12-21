import { blocked } from "./coverage.mjs";

// Sequential directories with numbered pages. If the site denies a later
// page, keep what we have and tell the builder this was a partial read.
export async function pages(name, read, limit = 12) {
  const records = [];
  const seen = new Set();
  for (let page = 1; page <= limit; page++) {
    try {
      const { events, more } = await read(page);
      const before = seen.size;
      for (const event of events) {
        const key = event.source_id ?? event.url;
        if (seen.has(key)) continue;
        seen.add(key);
        records.push(event);
      }
      if (!more) return records;
      if (events.length && before === seen.size)
        return { records, warning: `${name}: repeated page ${page}` };
    } catch (error) {
      if (page === 1) throw error;
      return { records, warning: `${name}: page ${page} failed (${error.message})` };
    }
  }
  return { records, warning: `${name}: page limit reached` };
}

// A listing can stand alone if its optional detail page fails. Never drop
// the remaining listings or keep requesting a host that has denied access.
export async function enrich(result, read) {
  if (result.warning) return result;
  let failures = 0, consecutive = 0, attempted = 0;
  for (const event of result.slice(0, 100)) {
    attempted++;
    try {
      await read(event);
      consecutive = 0;
    } catch (error) {
      failures++;
      if (blocked(error) || ++consecutive === 3) break;
    }
  }
  const skipped = result.length - attempted;
  if (!failures && !skipped) return result;
  return { records: result, warning: `${failures} detail pages failed, ${skipped} skipped` };
}
