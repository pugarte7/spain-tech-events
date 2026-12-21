const repo = "https://api.github.com/repos/pugarte7/spain-tech-events";

// Public data only. The site build and the cacheable route share the same fallback.
export async function githubStars(request = fetch) {
  try {
    const response = await request(repo, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "spain-tech-events" },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const stars = (await response.json()).stargazers_count;
    return Number.isSafeInteger(stars) && stars >= 0 ? stars : null;
  } catch {
    return null;
  }
}

export default {
  async fetch() {
    const stars = await githubStars();
    const cache = stars === null ? "s-maxage=60" : "s-maxage=120, stale-while-revalidate=3600";
    return Response.json({ stars }, { headers: { "Cache-Control": "public, max-age=30, " + cache } });
  },
};
