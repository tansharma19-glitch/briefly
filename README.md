# Briefly

A personal news reader: a photo, a headline and a short summary per card, one round of 5 to 8 stories a day. After that, only breaking news until tomorrow.

- `feeds.json`: the publishers and topics on offer. Add a line with any RSS feed to add a source.
- `scripts/fetch-news.mjs`: reads the feeds and writes `site/news.json`.
- `site/`: the app. `rank.js` chooses stories and learns from thumbs up and down; `days.js` works out streaks for the tracker. `account.js` handles Google sign-in and `merge.js` combines what two devices saved. Without an account, everything stays on the device.
- `site/config.js`: the Firebase details that switch sign-in on. `firestore.rules`: keeps each person's record private to them; paste it into Firestore > Rules.
- `.github/workflows/news.yml`: refreshes the news about every 30 minutes and publishes to GitHub Pages.

Run it locally: `npm ci && npm run news && npx serve site`

Set-up: in the repository's Settings > Pages, set Source to "GitHub Actions", then run the workflow once from the Actions tab.
