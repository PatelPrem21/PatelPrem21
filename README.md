<div align="center">

<img src="assets/banner.svg" alt="Isleforge: your GitHub year, forged into a floating archipelago" width="100%">

### Your last 52 weeks on GitHub, forged into a floating archipelago you can fly around.

[![Tests](https://github.com/PatelPrem21/PatelPrem21/actions/workflows/test.yml/badge.svg)](https://github.com/PatelPrem21/PatelPrem21/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f7a52.svg)](LICENSE)
[![Node 18+](https://img.shields.io/badge/node-%E2%89%A518-3383c4.svg)](package.json)
[![npm dependencies: 0](https://img.shields.io/badge/npm%20dependencies-0-d08a16.svg)](package.json)
[![Animation: CSS only](https://img.shields.io/badge/README%20SVG-CSS%20only-9a7fe0.svg)](#-the-readme-svg)

[**Live 3D world**](https://patelprem21.github.io/PatelPrem21/) · [How it's mapped](#-how-the-world-is-mapped) · [Quick start](#-quick-start) · [Add it to your profile](#-embed-it-in-your-profile-readme) · [Honest limits](#-honest-limits)

</div>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/isleforge-nightfall.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/isleforge-dawn.svg">
    <img src="assets/isleforge.svg" alt="Isleforge archipelago generated from SAMPLE data: 52 floating islands, one per week, with hex tiles that rise on busy days" width="100%">
  </picture>
  <br>
  <sub><b>The preview above uses SAMPLE data</b> (a made-up year, not a real person) until the daily rebuild runs on this repository.</sub>
</p>

## ✨ What it is

Isleforge turns a GitHub contribution year into a world, in two forms:

| | Interactive 3D page | README SVG |
|---|---|---|
| Where | GitHub Pages (`web/`) | Your profile README (`assets/*.svg`) |
| Tech | Three.js 0.187.0, **vendored and pinned** in `web/vendor/` | Plain SVG + CSS animation, **no JavaScript** |
| You can | orbit, zoom, hover any day, scrub a time-lapse, switch day/night | look at it and read its `aria-label` |
| Rebuilt | whenever the data changes | daily, by a GitHub Action |

## 🗺 How the world is mapped

Each **week is an island**. Its seven days are hexagonal tiles in a little flower:
**Sunday in the centre**, Monday to Saturday clockwise from the back. The 52 islands
wind across the sky in four rows. Follow the dotted path from the oldest week (back left) to this
week (front row).

| Your activity | In the world | Rule |
|---|---|---|
| Contributions on a day | **Height** of the hex tile, and its **shade** from pale to deep green | Log scale, measured against *your own* 95th-percentile day, so one huge day can't flatten the rest. Five levels: water + 4. |
| A quiet day (0) | **Still water** in a calm blue tile | Rest is part of the landscape, not a hole or a ruin. |
| Busy days (top two levels) | A small glowing **crystal** on the tile | Crystals are unlit in 3D, so they glow at night. |
| Your biggest days | A tall **crystal spire with a beacon** | Top 3 days, plus any day ≥ 2.5× your 95th-percentile day (max 7). |
| Current streak | **Lanterns** hanging over each day of the streak | An empty *today* doesn't break it: the day isn't over yet. |
| Longest streak | An **aurora** ribbon drifting over those islands | Ties go to the most recent run. |
| Activity mix | **Crystal colours** | Each crystal's colour is drawn in proportion to your year's commits / PRs / issues / reviews (see [Honest limits](#-honest-limits)). |

**Colour legend** (the `dawn` theme, light):

| Swatch | Meaning |
|---|---|
| ![](https://img.shields.io/badge/-%20%20%20-9cc7d6?style=flat-square) | Quiet day (still water) |
| ![](https://img.shields.io/badge/-%20%20%20-a7cf8a?style=flat-square) ![](https://img.shields.io/badge/-%20%20%20-77b46a?style=flat-square) ![](https://img.shields.io/badge/-%20%20%20-4f9a5c?style=flat-square) ![](https://img.shields.io/badge/-%20%20%20-2f7a52?style=flat-square) | Activity levels 1 → 4 |
| ![](https://img.shields.io/badge/-%20%20%20-3f8f4f?style=flat-square) | Commits crystal |
| ![](https://img.shields.io/badge/-%20%20%20-c98416?style=flat-square) | Pull request crystal |
| ![](https://img.shields.io/badge/-%20%20%20-cf5a48?style=flat-square) | Issue crystal |
| ![](https://img.shields.io/badge/-%20%20%20-2f7fb8?style=flat-square) | Review crystal |
| ![](https://img.shields.io/badge/-%20%20%20-e8a317?style=flat-square) | Lanterns (current streak) |

### Themes

| Theme | Use it for |
|---|---|
| `tidewater` (default) | READMEs. Transparent background, outlined shapes, and text on solid chips, so it reads on **both GitHub light and dark**. |
| `dawn` | Light pages. Warm sky. |
| `nightfall` | Dark pages. The crystals and lanterns glow. |

All text in every theme is on a chip with **≥ 4.5:1 contrast** (checked in the tests).

## 🚀 Quick start

Requires **Node 18+**. There's nothing to install.

```bash
git clone https://github.com/PatelPrem21/PatelPrem21.git
```

```bash
cd PatelPrem21
```

Make a world from **sample data** (no network, no token, the same result every run):

```bash
npm run sample
```

Make one from **your real public activity** (needs a token in the environment; see below):

```bash
GITHUB_TOKEN=your_token_here node bin/isleforge.js --user PatelPrem21 --theme all --out assets/isleforge.svg --json data/world.json
```

Look at it locally (a tiny dependency-free static server on <http://localhost:4173>):

```bash
npm run serve
```

Then open `/web/` for the 3D world, `/web/?sample` to force sample data, or
`/web/svg-preview.html` to see every theme on light and dark backgrounds.

Run the tests:

```bash
npm test
```

### CLI

```text
isleforge (--user <login> | --sample) [options]
  --user <login>     GitHub username (needs GITHUB_TOKEN in the environment)
  --sample           Use deterministic SAMPLE data, no network
  --seed <text>      Seed for --sample (default "isleforge")
  --today <date>     Treat YYYY-MM-DD as today
  --theme <name>     dawn | nightfall | tidewater | all  (default tidewater)
  --out <file.svg>   SVG output path
  --json <file>      Also write the normalised data used by the web page
```

## 🪪 Embed it in your profile README

This repository **is** my profile README (`PatelPrem21/PatelPrem21`), so the world above is what
shows on my GitHub profile. To get your own:

1. Fork or copy this repository and rename it to **your exact username** (`<you>/<you>`), which
   makes GitHub show its README on your profile.
2. Follow the daily rebuild steps below. The workflow draws the repository owner by default.

To show the world from a different repository instead, embed the raw SVG:

```html
<p align="center">
  <a href="https://patelprem21.github.io/PatelPrem21/">
    <img src="https://raw.githubusercontent.com/PatelPrem21/PatelPrem21/main/assets/isleforge.svg"
         alt="My GitHub year as an Isleforge world" width="100%">
  </a>
</p>
```

## 🔁 Daily rebuild setup

1. **Use this repo**: fork it, or copy it into a repository named after your username.
2. **Who to draw**: by default the repository owner. To draw someone else, add a repository
   *variable* `ISLEFORGE_USER` (Settings → Secrets and variables → Actions → Variables).
3. **Enable Actions** and run **Rebuild Isleforge** once from the Actions tab (`workflow_dispatch`).
   After that it runs every day at 03:17 UTC, regenerates `assets/*.svg` and `data/world.json`, and
   **commits only if something changed**.
4. **Enable Pages**: Settings → Pages → Source: **GitHub Actions**. The **Deploy interactive page**
   workflow publishes `web/` after every push and after every rebuild.
5. **If the rebuild can't read your calendar** with the built-in `GITHUB_TOKEN` (see Honest limits),
   create a fine-grained personal access token with **no extra permissions** (public data only)
   and save it as the repository secret `ISLEFORGE_TOKEN`. The workflow uses it automatically.

> [!WARNING]
> **Tokens and private contributions.** The token is read only from the `GITHUB_TOKEN`
> environment variable. It is never logged, printed or written to disk, and error messages are
> redacted. Isleforge **never requests** `restrictedContributionsCount`. However, if you use a
> **personal** token and your profile is set to show private contributions, the calendar
> GitHub returns may include those counts, and **the generated SVG and `data/world.json`
> publish them**. If that's not OK, don't use a personal token, or turn that profile setting off.

## 🧭 Honest limits

What the data **can** show:

- The **same daily numbers** as your public contribution graph: one count per day, for 52
  Sunday-aligned weeks ending today. The current week is usually partial.
- **Year totals** of commits, pull requests, issues and reviews.

What it **cannot** show, and how Isleforge handles that:

- **No per-day type breakdown.** GitHub's calendar gives one number per day. The activity mix comes
  from year totals only, so a crystal's colour is a proportional sample of your year, **not** a
  claim that that particular day was a PR. A real per-day mix is on the roadmap and unverified.
- **Not effort, quality or impact.** A typo fix and a week-long refactor can both count as 1.
  Contributions that GitHub doesn't count (for example commits outside a default branch, or to forks)
  don't appear.
- **Day boundaries.** Isleforge uses the `date` strings GitHub returns and treats "today" as
  the current UTC date. **I haven't verified** which timezone GitHub uses to bucket days in this API, so a
  late-night commit may land on a neighbouring day.
- **Built-in Actions token: unverified.** I couldn't test whether the repository's
  `GITHUB_TOKEN` can read `contributionsCollection` for a user. If the rebuild fails with an API
  error, use the `ISLEFORGE_TOKEN` fallback above.
- **Private contributions.** See the warning above. I haven't tested exactly when GitHub folds
  private counts into the calendar for different token types.
- **Image caching.** GitHub serves README images through its image proxy, so a fresh SVG can take
  a while to appear.
- **Sample data is fiction.** It's generated from a seeded random number generator and is labelled
  **SAMPLE DATA** in the SVG, the page title, the page header and the `aria-label`.

## ♿ Accessibility & performance

- Every control is a real button, slider or link, with a visible focus ring. The 3D world is keyboard-operable:
  arrow keys move between days (and announce them in a live region), <kbd>Q</kbd>/<kbd>E</kbd> rotate,
  <kbd>+</kbd>/<kbd>−</kbd> zoom.
- `prefers-reduced-motion` turns off the SVG animation, the 3D camera intro, island bobbing
  and grow-in, and the page then renders only when something changes.
- The SVG has `role="img"`, a `<title>` and an `aria-label` with the stats. Every day tile has
  its own `<title>` (date + count).
- The 3D scene uses **instanced meshes** (about 13 draw calls and 22k triangles for a full year). The frame loop writes
  straight into preallocated matrix buffers (no allocation per frame), pixel ratio is capped at 2, and the loop
  **stops when the tab is hidden**. Measured locally: about 0.2 ms CPU per frame on a laptop. I haven't
  measured it on a phone.
- If WebGL is missing, the page shows the SVG instead.

## 🧱 Project layout

```text
bin/isleforge.js       CLI
bin/serve.js           local static preview server
src/data/github.js     GraphQL fetch (token from env only, redacted errors)
src/data/sample.js     deterministic SAMPLE data
src/stats.js           totals, streaks, best day
src/mapping.js         activity → world (shared by the SVG and the 3D page)
src/themes.js          dawn · nightfall · tidewater
src/svg/render.js      the README SVG
web/                   the interactive page (+ vendored three.js 0.187.0, MIT)
test/                  node --test suites
```

## 🛣 Roadmap

- [x] GraphQL data layer + deterministic sample mode
- [x] Original mapping: hex-flower islands, water, crystals, spires, lanterns, aurora
- [x] Animated, README-safe SVG with three themes (one safe for light *and* dark)
- [x] Interactive 3D page: orbit, hover, keyboard cursor, day/night, time-lapse, stats
- [x] Daily rebuild + Pages deploy workflows
- [ ] Verify built-in `GITHUB_TOKEN` access and document the result
- [ ] Per-day activity mix (if the paged contributions API proves reliable)
- [ ] Multi-year mode: one archipelago per year
- [ ] PNG export for social cards
- [ ] A table view of the data in the 3D page, for screen-reader users

## 🤝 Contributing

Issues and pull requests are welcome.

1. Keep it dependency-free (Node built-ins only; three.js stays vendored and pinned).
2. Add or update tests in `test/`, and make sure `npm test` passes.
3. Escape every string that isn't a literal in this codebase (`src/escape.js`), and never use
   `innerHTML` in `web/`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …).

## 📄 License

[MIT](LICENSE) © 2026 Prem Patel. three.js is © the three.js authors, MIT
(see [`web/vendor/`](web/vendor/)).

---

<p align="center">Built by <a href="https://github.com/PatelPrem21"><b>Prem Patel</b></a> 🏝️</p>
