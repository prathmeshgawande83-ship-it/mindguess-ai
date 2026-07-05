# MindGuess AI

**"Can You Read My Mind?"**

A premium, single-page number-guessing game with a dark cyberpunk / glassmorphism interface. The engine hides a number inside one of four "cores," and you close in on it using hot/cold feedback, a live proximity ring, and directional hints — while the app tracks your stats, scores, leaderboard, and achievements entirely on your own device.

---

## Features

- **Four difficulty cores** — Easy (1–50), Medium (1–100), Hard (1–500), Impossible (1–1000), each with its own score multiplier.
- **Neural proximity ring** — a glowing HUD ring that shifts from cold cyan to blazing magenta as your guess gets closer, paired with a hot/cold hint card.
- **Score system** — rewards fewer attempts, faster times, and harder cores.
- **7 achievements** — First Victory, Perfect Guess, Lucky Guess, Speed Runner, Mind Reader, Guess Master, and Legend, each with its own unlock condition and toast notification.
- **Statistics dashboard** — games played/won, win %, average attempts, fastest win, highest score, plus Chart.js bar and doughnut charts.
- **Local Top-20 leaderboard** — player name, core, attempts, time, score, and date.
- **Settings** — dark/light theme, four accent colors, sound effects toggle, ambient background music toggle, and one-click resets for stats and achievements.
- **Sound & music generated in-browser** — every click, wrong/correct tone, victory chime, and the ambient pad are synthesized live with the Web Audio API, so there are no audio files to load or license.
- **Confetti & particle field** — canvas-based ambient background particles and a confetti burst on every win.
- **Fully responsive** — desktop, tablet, and mobile, with no horizontal scrolling.
- **Accessible** — semantic HTML, visible focus states, skip-to-content link, `aria-live` announcements for game events, and full `prefers-reduced-motion` support.
- **No frameworks, no build step** — plain HTML5, CSS3, and ES6+ JavaScript, plus Chart.js loaded from a CDN for the statistics charts.

---

## Project Structure

```
mindguess-ai/
├── index.html          # All screens (splash, home, game, stats, achievements, settings, leaderboard, about)
├── style.css            # Full design system: tokens, layout, components, responsive rules
├── script.js             # Game logic, storage, sound engine, particles/confetti, routing
├── assets/
│   ├── images/           # Reserved for custom artwork (none required — visuals are inline SVG/CSS)
│   ├── icons/             # Reserved for custom icons (none required — icons are inline SVG/emoji)
│   ├── sounds/           # Reserved for custom audio (none required — sound is synthesized via Web Audio API)
│   └── animations/       # Reserved for Lottie/JSON animations if you want to add any later
├── pages/                # Reserved for splitting screens into separate pages if you outgrow the SPA structure
├── components/           # Reserved for extracting reusable markup/JS if the project grows
└── README.md
```

> The `assets/`, `pages/`, and `components/` folders are intentionally empty placeholders for future customization — the shipped game needs no external image, icon, or audio files to run.

---

## Installation

No dependencies to install and no build step. Just get the three core files (`index.html`, `style.css`, `script.js`) onto disk together.

```bash
git clone <your-repo-url>
cd mindguess-ai
```

Or simply download/copy the folder.

---

## How to Run

**Option 1 — Open directly**
Double-click `index.html`, or open it from your browser with `File → Open`.

**Option 2 — Local server (recommended)**
Some browsers restrict certain features (like `localStorage` in rare sandboxed setups) when opened via `file://`. A tiny local server avoids that entirely:

```bash
# Python 3
python3 -m http.server 8000

# Node (if you have npx)
npx serve .
```

Then visit `http://localhost:8000` in your browser.

---

## Deployment

**GitHub Pages**
1. Push the project to a GitHub repository.
2. In the repo, go to **Settings → Pages**.
3. Set the source branch to `main` (or `master`) and the folder to `/root`.
4. Your game will be live at `https://<username>.github.io/<repo-name>/`.

**Vercel**
1. Import the repository at [vercel.com/new](https://vercel.com/new).
2. Framework preset: **Other** (static site) — no build command needed.
3. Deploy.

**Netlify**
1. Drag and drop the `mindguess-ai` folder onto [app.netlify.com/drop](https://app.netlify.com/drop), or connect the repo.
2. Build command: none. Publish directory: `/`.
3. Deploy.

---

## Future Improvements

- Multiplayer or daily-challenge mode with a shared seed
- Cloud sync for stats/leaderboard (currently local-only via `localStorage`)
- Additional achievement tiers and cosmetic ring themes
- Optional numeric keypad UI for touch devices
- Localization (i18n) for hints and UI copy

---

## License

This project is provided as-is for personal or commercial use. Add your preferred license (MIT, Apache 2.0, etc.) here before distributing.
