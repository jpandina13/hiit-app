// ── Active workout ─────────────────────────────────────────────────────────
// To switch workouts, append ?workout=<filename> to the URL (without .json),
// e.g. index.html?workout=day2
// Falls back to DEFAULT_WORKOUT when no query param is present.

const DEFAULT_WORKOUT = 'day1';

// ── Bootstrap ──────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(location.search);
  const activeWorkout = params.get('workout') ?? DEFAULT_WORKOUT;

  let workout;
  try {
    const res = await fetch(`workouts/${activeWorkout}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    workout = await res.json();
  } catch (err) {
    document.body.innerHTML = `<p style="color:red;padding:24px">Failed to load workout "${activeWorkout}.json": ${err.message}</p>`;
    return;
  }

  renderHeader(workout);
  renderCards(workout);
  initTimer(workout);
});

// ── Header ─────────────────────────────────────────────────────────────────

function renderHeader(workout) {
  const { config: cfg, title, eyebrow, circuit } = workout;
  const splitIndex = title.lastIndexOf(' ');
  const titleHtml = title.slice(0, splitIndex) + '<br><span>' + title.slice(splitIndex + 1) + '</span>';

  document.getElementById('appHeader').innerHTML = `
    <p class="eyebrow">${eyebrow}</p>
    <h1>${titleHtml}</h1>
    <div class="meta-row">
      <span class="meta">Work <b>${cfg.workDuration}s</b></span>
      <span class="meta">Rest <b>${cfg.restDuration}s</b></span>
      <span class="meta">Rounds <b>${cfg.rounds}</b></span>
      <span class="meta">Exercises <b>${circuit.length}</b></span>
    </div>
  `;
}

// ── Exercise cards ─────────────────────────────────────────────────────────

function renderCards(workout) {
  const { config: cfg, warmup, circuit, cooldown } = workout;
  let html = '';

  const warmupMins = Math.round(warmup.reduce((s, w) => s + w.duration, 0) / 60);
  html += `<div class="section-label">Warm-Up · ${warmupMins} min</div>`;
  warmup.forEach((w, i) => {
    html += card(`warmup-${i + 1}`, `W${i + 1}`, w.label, w.cue, 'badge-warm', `${w.duration}s`);
  });

  html += `<div class="section-label">Main Circuit · ${cfg.rounds} Rounds × ${circuit.length} Exercises</div>`;
  html += `<p class="circuit-desc">${cfg.workDuration}s work / ${cfg.restDuration}s rest per exercise. ${cfg.roundRestDuration}s rest between rounds.</p>`;
  circuit.forEach((ex, i) => {
    html += card(`ex-${i + 1}`, `${i + 1}`, ex.label, ex.cue, 'badge-work', `${cfg.workDuration}s work`);
  });

  if (cooldown?.length) {
    const cooldownMins = Math.round(cooldown.reduce((s, c) => s + c.duration, 0) / 60);
    html += `<div class="section-label">Cool-Down · ${cooldownMins} min</div>`;
    cooldown.forEach((c, i) => {
      html += card(null, `C${i + 1}`, c.label, c.cue, 'badge-warm', `${c.duration}s`);
    });
  }

  document.getElementById('workoutContent').innerHTML = html;
}

function card(id, num, name, cue, badgeClass, badgeText) {
  return `
    <div class="exercise-card"${id ? ` id="${id}"` : ''}>
      <div class="card-num">${num}</div>
      <div class="card-body">
        <div class="card-name">${name}</div>
        <div class="card-cue">${cue}</div>
      </div>
      <div class="card-badge ${badgeClass}">${badgeText}</div>
    </div>`;
}

// ── Timer ──────────────────────────────────────────────────────────────────

function initTimer(workout) {
  const sequence = buildSequence(workout);

  let currentIndex = 0;
  let remaining = sequence[0].duration;
  let tickInterval = null;
  let running = false;
  let activeCardId = null;

  // Wall-clock anchors — used to prevent setInterval drift
  let anchorTime = null;
  let anchorRemaining = null;

  // Wake Lock handle — keeps the screen on during the workout
  let wakeLock = null;

  const els = {
    display:  document.getElementById('timerDisplay'),
    phase:    document.getElementById('timerPhase'),
    exercise: document.getElementById('timerExercise'),
    next:     document.getElementById('timerNext'),
    fill:     document.getElementById('progressFill'),
    startBtn: document.getElementById('startBtn'),
    skipBtn:  document.getElementById('skipBtn'),
    resetBtn: document.getElementById('resetBtn'),
    complete: document.getElementById('completeMsg'),
  };

  // ── Wake Lock ────────────────────────────────────────────────────────────

  async function acquireWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Not critical — silently ignore (denied by OS, low battery, etc.)
    }
  }

  function releaseWakeLock() {
    wakeLock?.release();
    wakeLock = null;
  }

  // Re-acquire after the tab returns from background (browser auto-releases on hide)
  document.addEventListener('visibilitychange', () => {
    if (running && document.visibilityState === 'visible') acquireWakeLock();
  });

  // ── Display ──────────────────────────────────────────────────────────────

  function formatTime(s) {
    return `0:${s.toString().padStart(2, '0')}`;
  }

  function updateDisplay() {
    const cur = sequence[currentIndex];
    els.display.textContent = formatTime(remaining);
    els.display.className = 'timer-display ' + cur.type;
    els.phase.textContent = cur.phase;
    els.exercise.textContent = cur.label;
    els.fill.className = 'progress-fill' + (cur.type === 'rest' ? ' rest' : '');
    els.fill.style.width = (remaining / cur.duration) * 100 + '%';

    const next = sequence[currentIndex + 1];
    els.next.textContent = next ? `Next: ${next.label}` : 'Last interval!';

    if (activeCardId) document.getElementById(activeCardId)?.classList.remove('active');
    activeCardId = cur.cardId ?? null;
    if (activeCardId) document.getElementById(activeCardId)?.classList.add('active');
  }

  // ── Sequence advancement ─────────────────────────────────────────────────

  function markWorkoutComplete() {
    clearInterval(tickInterval);
    running = false;
    releaseWakeLock();
    els.display.textContent = '0:00';
    els.display.className = 'timer-display done';
    els.phase.textContent = 'Completed';
    els.exercise.textContent = 'Nice work!';
    els.next.textContent = '';
    els.fill.style.width = '0%';
    els.startBtn.disabled = true;
    els.skipBtn.disabled = true;
    els.complete.classList.add('show');
  }

  function advance() {
    const cur = sequence[currentIndex];
    if (cur.cardId) {
      document.getElementById(cur.cardId)?.classList.remove('active');
      document.getElementById(cur.cardId)?.classList.add('completed');
    }
    currentIndex++;
    if (currentIndex >= sequence.length) {
      markWorkoutComplete();
      return;
    }
    remaining = sequence[currentIndex].duration;
    reanchor();
    updateDisplay();
  }

  // ── Wall-clock tick ──────────────────────────────────────────────────────

  function reanchor() {
    anchorTime = Date.now();
    anchorRemaining = remaining;
  }

  function makeTick() {
    reanchor();
    // Poll at 250ms so the display stays responsive, but derive remaining
    // from wall-clock elapsed time to prevent setInterval drift.
    return setInterval(() => {
      const elapsed = Math.round((Date.now() - anchorTime) / 1000);
      remaining = Math.max(0, anchorRemaining - elapsed);
      remaining === 0 ? advance() : updateDisplay();
    }, 250);
  }

  // ── Controls ─────────────────────────────────────────────────────────────

  function startTimer() {
    if (running) {
      clearInterval(tickInterval);
      running = false;
      releaseWakeLock();
      els.startBtn.textContent = 'Resume';
      return;
    }
    if (currentIndex >= sequence.length) return;
    if (remaining === 0) remaining = sequence[currentIndex].duration;
    running = true;
    els.startBtn.textContent = 'Pause';
    acquireWakeLock();
    updateDisplay();
    tickInterval = makeTick();
  }

  function skipInterval() {
    if (currentIndex >= sequence.length) return;
    if (running) {
      clearInterval(tickInterval);
      advance();
      if (currentIndex < sequence.length) tickInterval = makeTick();
    } else {
      advance();
    }
  }

  function resetTimer() {
    clearInterval(tickInterval);
    running = false;
    releaseWakeLock();
    currentIndex = 0;
    remaining = sequence[0].duration;
    activeCardId = null;
    els.startBtn.textContent = 'Start';
    els.startBtn.disabled = false;
    els.skipBtn.disabled = false;
    els.display.className = 'timer-display';
    els.display.textContent = formatTime(sequence[0].duration);
    els.phase.textContent = '—';
    els.exercise.textContent = 'Press Start';
    els.next.textContent = '';
    els.fill.style.width = '100%';
    els.fill.className = 'progress-fill';
    els.complete.classList.remove('show');
    document.querySelectorAll('.exercise-card').forEach(c => c.classList.remove('active', 'completed'));
  }

  els.startBtn.addEventListener('click', startTimer);
  els.skipBtn.addEventListener('click', skipInterval);
  els.resetBtn.addEventListener('click', resetTimer);
}

// ── Sequence builder ───────────────────────────────────────────────────────

function buildSequence(workout) {
  const { config: cfg, warmup, circuit } = workout;
  const seq = [];

  warmup.forEach((w, i) => {
    seq.push({ label: w.label, duration: w.duration, phase: 'Warm-Up', cardId: `warmup-${i + 1}`, type: 'work' });
  });

  for (let r = 1; r <= cfg.rounds; r++) {
    circuit.forEach((ex, i) => {
      seq.push({ label: ex.label, duration: cfg.workDuration, phase: `Round ${r} · Work`, cardId: `ex-${i + 1}`, type: 'work' });

      const lastExerciseOfLastRound = r === cfg.rounds && i === circuit.length - 1;
      if (!lastExerciseOfLastRound) {
        const endOfRound = i === circuit.length - 1;
        if (endOfRound) {
          seq.push({ label: `Rest · Round ${r + 1} up next`, duration: cfg.roundRestDuration, phase: 'Round Rest', cardId: null, type: 'rest' });
        } else {
          seq.push({ label: 'Rest', duration: cfg.restDuration, phase: 'Rest', cardId: null, type: 'rest' });
        }
      }
    });
  }

  return seq;
}
