// High-impact ("red folder") events for the major currencies.
// The Forex Factory feed only covers the current week, so each fetch is also saved
// to Supabase (when SUPABASE_SERVICE_KEY is set) to build up past weeks and months.
const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const DB = "https://ieukghjifozgyqxubhbe.supabase.co/rest/v1/news_events";
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD", "CNY"];

async function readFeed() {
  const r = await fetch(FEED, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("feed " + r.status);
  const all = (await r.json()).filter((e) => !Number.isNaN(Date.parse(e.date)));
  const events = all
    .filter((e) => e.impact === "High" && CURRENCIES.includes(e.country))
    .map((e) => ({ time: Date.parse(e.date), currency: e.country, title: e.title, forecast: e.forecast || "", previous: e.previous || "" }))
    .sort((a, b) => a.time - b.time);
  const times = all.map((e) => Date.parse(e.date));
  return { events, from: times.length ? Math.min(...times) : Date.now(), to: times.length ? Math.max(...times) : 0 };
}

async function db(query, options = {}) {
  const key = process.env.SUPABASE_SERVICE_KEY;
  const headers = { apikey: key, "Content-Type": "application/json", ...options.headers };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key; // older style keys
  const r = await fetch(DB + query, { ...options, headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("database " + r.status);
  return options.method ? null : r.json();
}

// Replace the saved copy of the week the feed covers, so moved events do not linger.
async function save({ events, from, to }) {
  if (!events.length) return;
  const iso = (t) => new Date(t).toISOString();
  await db(`?time=gte.${iso(from)}&time=lte.${iso(to)}`, { method: "DELETE" });
  const rows = new Map(events.map((e) => [e.time + e.currency + e.title, { ...e, time: iso(e.time) }]));
  await db("", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify([...rows.values()]) });
}

module.exports = async (req, res) => {
  const feed = await readFeed().catch(() => null);
  let saved = null;
  if (process.env.SUPABASE_SERVICE_KEY) {
    try {
      if (feed) await save(feed);
      const cutoff = new Date(Date.now() - 70 * 864e5).toISOString();
      const [rows, first] = await Promise.all([
        db(`?select=*&time=gte.${cutoff}&order=time.asc&limit=1000`),
        db("?select=time&order=time.asc&limit=1"),
      ]);
      if (first.length) saved = { events: rows.map((e) => ({ ...e, time: Date.parse(e.time) })), since: Date.parse(first[0].time), history: true };
    } catch (e) {
      console.error(e.message);
    }
  }
  const body = saved || (feed && { events: feed.events, since: feed.from, history: false });
  if (!body) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "News feed unavailable" });
  }
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).json(body);
};
