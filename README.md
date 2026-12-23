# Briefly

A personal news reader: a photo, a headline and a short summary per card, 5 to 8 cards per round.

- `feeds.json`: the publishers and topics on offer. Add a line with any RSS feed to add a source.
- `scripts/fetch-news.mjs`: reads the feeds and writes `site/news.json`.
- `site/`: the app. `rank.js` chooses the top stories. Your choices are saved on each device.
- `.github/workflows/news.yml`: refreshes the news about every 30 minutes and publishes to GitHub Pages.

Run it locally: `npm ci && npm run news && npx serve site`

Set-up: in the repository's Settings > Pages, set Source to "GitHub Actions", then run the workflow once from the Actions tab.
