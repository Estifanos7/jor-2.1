// This week's high-impact ("red folder") events for the major currencies, from the
// Forex Factory weekly feed. Fetched here because browsers cannot read the feed
// directly, and cached so the feed is asked at most about once an hour.
const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD", "CNY"];

module.exports = async (req, res) => {
  try {
    const r = await fetch(FEED, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("feed " + r.status);
    const events = (await r.json())
      .filter((e) => e.impact === "High" && CURRENCIES.includes(e.country) && !Number.isNaN(Date.parse(e.date)))
      .map((e) => ({ time: Date.parse(e.date), currency: e.country, title: e.title, forecast: e.forecast || "", previous: e.previous || "" }))
      .sort((a, b) => a.time - b.time);
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({ events });
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "News feed unavailable" });
  }
};
