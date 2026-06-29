# HIIT Timer

A personal interval timer app for HIIT workouts, hosted on GitHub Pages. Workouts are defined as JSON files — no build step, no dependencies.

## Usage

Open the app in a browser. To load a specific workout, append a `?workout=` query param:

```
index.html              → loads workouts/day1.json (default)
index.html?workout=day2 → loads workouts/day2.json
```

Bookmark each URL for one-tap access during a workout.

## File structure

```
├── index.html          # Markup shell — rarely needs editing
├── style.css           # All styles
├── app.js              # Rendering, timer logic, wake lock
└── workouts/
    ├── index.json      # Manifest of available workouts
    ├── day1.json       # Workout definitions (add more here)
    └── day2.json       # ...
```

## Adding a workout

1. Copy an existing file in `workouts/` and rename it (e.g. `upper-body.json`).
2. Edit the JSON — see the schema below.
3. Add an entry to `workouts/index.json`.
4. Access it via `index.html?workout=upper-body`.

### Workout JSON schema

```json
{
  "title":  "25 MIN HIIT",
  "eyebrow": "Home · Beginner · Full Body",

  "config": {
    "workDuration":      30,
    "restDuration":      20,
    "roundRestDuration": 60,
    "rounds":             3
  },

  "warmup": [
    { "label": "Jumping Jacks", "duration": 60, "cue": "Keep it easy." }
  ],

  "circuit": [
    { "label": "Push-Up", "cue": "Plank body, elbows 45°." }
  ],

  "cooldown": [
    { "label": "Child's Pose", "duration": 60, "cue": "Breathe into your back." }
  ]
}
```

| Field | Required | Notes |
|---|---|---|
| `title` | yes | Last word gets accent color. "25 MIN **HIIT**" |
| `eyebrow` | yes | Small label above the title |
| `config.workDuration` | yes | Seconds per circuit exercise |
| `config.restDuration` | yes | Seconds between circuit exercises |
| `config.roundRestDuration` | yes | Seconds between rounds |
| `config.rounds` | yes | Number of times to repeat the circuit |
| `warmup[].duration` | yes | Each warmup exercise has its own duration |
| `circuit[].label/cue` | yes | Duration comes from `config.workDuration` |
| `cooldown` | no | Omit the array to skip the cool-down section |

## Changing the default workout

Edit the top of `app.js`:

```js
const DEFAULT_WORKOUT = 'day1'; // change to any filename in workouts/
```

## Deploying to GitHub Pages

1. Initialize the repo and push to GitHub:
   ```sh
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
2. In the repo settings → **Pages** → set source to **Deploy from branch**, branch `main`, folder `/` (root).
3. Your app will be live at `https://<you>.github.io/<repo>/`.

## Architecture notes

- **No build step.** Plain HTML/CSS/JS served as static files.
- **Workout data is fetched at runtime** via `fetch('workouts/<name>.json')`. This works on GitHub Pages (HTTP) but not when opening `index.html` directly from the filesystem due to browser CORS restrictions on `file://`. Use a local server for development (`python -m http.server 3000`).
- **Timer drift prevention.** `setInterval` accumulates jitter. The timer polls every 250ms but derives `remaining` from `Date.now()` against a wall-clock anchor set at the start of each interval. Drift is eliminated.
- **Wake Lock.** `navigator.wakeLock.request('screen')` is requested when the timer starts and released on pause, reset, or completion. The lock is automatically re-acquired if the tab returns from background. Silently no-ops on browsers that don't support it.
- **Workout switching** is handled entirely via URL query params — no UI needed. The `workouts/index.json` manifest exists to support a future workout picker page without changing the data structure.
