/* =========================================================================
   MindGuess AI — script.js
   Vanilla ES6+. No build step, no external game engine.
   Sections:
     1. Constants & storage helpers
     2. Sound engine (Web Audio API — no audio files needed)
     3. Background particle field & confetti (canvas)
     4. Navigation / screen router
     5. Splash screen boot sequence
     6. Difficulty select → game bootstrap
     7. Core gameplay (guessing, hints, proximity ring, timer)
     8. Win flow: scoring, stats, leaderboard, achievements
     9. Achievements definitions + rendering
     10. Statistics rendering (Chart.js)
     11. Settings (theme, accent, sound, music, resets)
     12. Leaderboard rendering
     13. Init
   ========================================================================= */

(() => {
  'use strict';

  /* ======================= 1. Constants & storage ======================= */

  const STORAGE_KEYS = {
    settings: 'mindguess_settings_v1',
    stats: 'mindguess_stats_v1',
    achievements: 'mindguess_achievements_v1',
    leaderboard: 'mindguess_leaderboard_v1',
  };

  const DIFFICULTIES = {
    easy:       { label: 'Easy',       min: 1, max: 50,   multiplier: 1.0 },
    medium:     { label: 'Medium',     min: 1, max: 100,  multiplier: 1.5 },
    hard:       { label: 'Hard',       min: 1, max: 500,  multiplier: 2.0 },
    impossible: { label: 'Impossible', min: 1, max: 1000, multiplier: 3.0 },
  };

  const ACHIEVEMENTS = [
    { id: 'first_victory', name: 'First Victory', icon: '🥇', desc: 'Win your first game.' },
    { id: 'perfect_guess', name: 'Perfect Guess', icon: '🎯', desc: 'Win in a single attempt.' },
    { id: 'lucky_guess',   name: 'Lucky Guess',   icon: '🍀', desc: 'Win Hard or Impossible in 3 attempts or fewer.' },
    { id: 'speed_runner',  name: 'Speed Runner',  icon: '⚡', desc: 'Win in under 10 seconds.' },
    { id: 'mind_reader',   name: 'Mind Reader',   icon: '🧠', desc: 'Win 5 games in total.' },
    { id: 'guess_master',  name: 'Guess Master',  icon: '👑', desc: 'Win at least one game on every core.' },
    { id: 'legend',        name: 'Legend',        icon: '🏆', desc: 'Win Impossible in 5 attempts or fewer.' },
  ];

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredCloneSafe(fallback);
      return { ...structuredCloneSafe(fallback), ...JSON.parse(raw) };
    } catch (e) {
      return structuredCloneSafe(fallback);
    }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable — fail silently */ }
  }
  function structuredCloneSafe(obj) { return JSON.parse(JSON.stringify(obj)); }

  const DEFAULT_SETTINGS = { theme: 'dark', accent: 'purple', sound: true, music: false };
  const DEFAULT_STATS = {
    gamesPlayed: 0, gamesWon: 0, totalAttempts: 0,
    fastestWinSeconds: null, highestScore: 0,
    byDifficulty: {
      easy: { played: 0, won: 0 }, medium: { played: 0, won: 0 },
      hard: { played: 0, won: 0 }, impossible: { played: 0, won: 0 },
    },
  };

  let settings = loadJSON(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
  let stats = loadJSON(STORAGE_KEYS.stats, DEFAULT_STATS);
  let unlockedAchievements = loadJSON(STORAGE_KEYS.achievements, {});
  let leaderboard = loadJSON(STORAGE_KEYS.leaderboard, { entries: [] }).entries || [];

  function announce(msg) {
    const region = document.getElementById('live-region');
    if (region) region.textContent = msg;
  }

  /* ======================= 2. Sound engine (Web Audio) ======================= */

  const SoundEngine = (() => {
    let ctx = null;
    let masterGain = null;
    let ambientNodes = null;

    function ensureContext() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.5;
        masterGain.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function tone(freq, startOffset, duration, type = 'sine', peakGain = 0.16) {
      if (!settings.sound) return;
      const c = ensureContext();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      const t0 = c.currentTime + startOffset;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain).connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    function click() { tone(720, 0, 0.07, 'square', 0.08); }
    function wrong() { tone(320, 0, 0.14, 'sawtooth', 0.1); tone(220, 0.12, 0.18, 'sawtooth', 0.1); }
    function correct() { tone(520, 0, 0.1, 'triangle', 0.12); tone(780, 0.09, 0.14, 'triangle', 0.12); }
    function victory() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.12, 0.28, 'triangle', 0.14));
    }

    function startAmbient() {
      if (!settings.music || ambientNodes) return;
      const c = ensureContext();
      const padGain = c.createGain();
      padGain.gain.value = 0.05;
      padGain.connect(masterGain);

      const oscA = c.createOscillator();
      oscA.type = 'sine'; oscA.frequency.value = 110;
      const oscB = c.createOscillator();
      oscB.type = 'sine'; oscB.frequency.value = 164.81; // perfect fifth-ish, ambient pad

      const lfo = c.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.08;
      const lfoGain = c.createGain();
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain).connect(padGain.gain);

      oscA.connect(padGain);
      oscB.connect(padGain);
      oscA.start(); oscB.start(); lfo.start();

      ambientNodes = { oscA, oscB, lfo, padGain };
    }

    function stopAmbient() {
      if (!ambientNodes) return;
      const { oscA, oscB, lfo, padGain } = ambientNodes;
      const c = ctx;
      const t = c.currentTime;
      padGain.gain.linearRampToValueAtTime(0.0001, t + 0.6);
      setTimeout(() => { try { oscA.stop(); oscB.stop(); lfo.stop(); } catch (e) {} }, 700);
      ambientNodes = null;
    }

    function unlock() { ensureContext(); }

    return { click, wrong, correct, victory, startAmbient, stopAmbient, unlock };
  })();

  // Resume/create the audio context on first user gesture (autoplay policy).
  ['pointerdown', 'keydown'].forEach(evt => {
    window.addEventListener(evt, () => {
      SoundEngine.unlock();
      if (settings.music) SoundEngine.startAmbient();
    }, { once: true });
  });

  /* ======================= 3. Particle field & confetti ======================= */

  const ParticleField = (() => {
    const canvas = document.getElementById('bg-particles');
    const ctx = canvas.getContext('2d');
    let particles = [];
    let width = 0, height = 0;
    let rafId = null;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function resize() {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }

    function init(count = 70) {
      resize();
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() * 1.6 + 0.6,
      }));
    }

    function accentColor() {
      const styles = getComputedStyle(document.body);
      return styles.getPropertyValue('--accent-2-rgb').trim() || '34, 211, 238';
    }

    function step() {
      ctx.clearRect(0, 0, width, height);
      const rgb = accentColor();
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, 0.55)`;
        ctx.fill();
      }
      // faint constellation lines between nearby particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 120) {
            ctx.strokeStyle = `rgba(${rgb}, ${0.12 * (1 - dist / 120)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.stroke();
          }
        }
      }
      rafId = requestAnimationFrame(step);
    }

    function start() {
      if (reduceMotion) { resize(); return; } // draw nothing further, respect reduced motion
      init();
      if (!rafId) step();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { cancelAnimationFrame(rafId); rafId = null; }
        else if (!rafId) step();
      });
      window.addEventListener('resize', debounce(() => { resize(); }, 200));
    }

    return { start };
  })();

  const Confetti = (() => {
    const canvas = document.getElementById('fx-confetti');
    const ctx = canvas.getContext('2d');
    let particles = [];
    let rafId = null;

    function colors() {
      const s = getComputedStyle(document.body);
      return [
        `rgb(${s.getPropertyValue('--accent-rgb').trim()})`,
        `rgb(${s.getPropertyValue('--accent-2-rgb').trim()})`,
        `rgb(${s.getPropertyValue('--mint-rgb').trim()})`,
        '#ffffff',
      ];
    }

    function burst() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const palette = colors();
      particles = Array.from({ length: 140 }, () => ({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.4,
        vx: (Math.random() - 0.5) * 3,
        vy: Math.random() * 2 + 2,
        rot: Math.random() * 360,
        vrot: (Math.random() - 0.5) * 10,
        size: Math.random() * 7 + 4,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 0,
      }));
      if (!rafId) animate();
      setTimeout(() => { particles = []; }, 3600);
    }

    function animate() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (particles.length === 0) { rafId = null; return; }
      for (const p of particles) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.rot += p.vrot; p.life++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      rafId = requestAnimationFrame(animate);
    }

    return { burst };
  })();

  function debounce(fn, wait) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
  }

  /* ======================= 4. Navigation / screen router ======================= */

  const screens = document.querySelectorAll('[data-screen]');
  const headerNavBtns = document.querySelectorAll('.header-nav-btn');

  function switchScreen(name) {
    screens.forEach(s => { s.hidden = s.id !== `screen-${name}`; });
    headerNavBtns.forEach(b => b.classList.toggle('is-active', b.dataset.nav === name));
    document.getElementById('main-content').scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (name === 'statistics') renderStatistics();
    if (name === 'achievements') renderAchievements();
    if (name === 'leaderboard') renderLeaderboard();
    if (name === 'settings') renderSettings();
  }

  document.addEventListener('click', (e) => {
    const navTarget = e.target.closest('[data-nav]');
    if (navTarget) {
      SoundEngine.click();
      switchScreen(navTarget.dataset.nav);
    }
    // simple ripple origin for primary/ghost buttons
    const btn = e.target.closest('.btn');
    if (btn) {
      const rect = btn.getBoundingClientRect();
      btn.style.setProperty('--rx', `${((e.clientX - rect.left) / rect.width) * 100}%`);
      btn.style.setProperty('--ry', `${((e.clientY - rect.top) / rect.height) * 100}%`);
      btn.classList.add('is-rippling');
      setTimeout(() => btn.classList.remove('is-rippling'), 350);
    }
  });

  /* ======================= 5. Splash screen boot sequence ======================= */

  function bootSplash() {
    const fill = document.getElementById('splash-loadbar-fill');
    const statusEl = document.getElementById('splash-status');
    const messages = ['Calibrating neural core…', 'Loading number engine…', 'Warming up hint circuits…', 'Almost there…'];
    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 18 + 8;
      if (progress >= 100) {
        progress = 100;
        clearInterval(interval);
        setTimeout(finishBoot, 350);
      }
      fill.style.width = `${progress}%`;
      statusEl.textContent = messages[Math.min(messages.length - 1, Math.floor((progress / 100) * messages.length))];
    }, 260);
  }

  function finishBoot() {
    const splash = document.getElementById('screen-splash');
    const shell = document.getElementById('app-shell');
    splash.classList.add('is-hidden');
    shell.hidden = false;
    setTimeout(() => splash.remove(), 700);
    switchScreen('home');
  }

  /* ======================= 6. Difficulty select → game bootstrap ======================= */

  let game = null; // active game state

  document.addEventListener('click', (e) => {
    const diffCard = e.target.closest('.diff-card');
    if (diffCard) startGame(diffCard.dataset.difficulty);
  });

  function startGame(difficultyKey) {
    const cfg = DIFFICULTIES[difficultyKey];
    const secret = Math.floor(Math.random() * (cfg.max - cfg.min + 1)) + cfg.min;
    game = {
      difficulty: difficultyKey,
      min: cfg.min, max: cfg.max, multiplier: cfg.multiplier,
      secret, attempts: 0, guesses: [], startTime: null, timerId: null, elapsedSeconds: 0,
    };

    document.getElementById('game-difficulty-label').textContent = cfg.label;
    document.getElementById('game-attempts').textContent = '0';
    document.getElementById('game-timer').textContent = '00:00';
    document.getElementById('range-label').textContent = `${cfg.min}–${cfg.max}`;
    document.getElementById('prev-guesses-list').innerHTML = '';
    document.getElementById('hint-text').textContent = "I'm holding a number in my mind. Enter a guess to begin the scan.";
    document.getElementById('proximity-status').textContent = 'Awaiting Input';
    document.getElementById('proximity-emoji').textContent = '🧊';
    document.getElementById('guess-input').value = '';
    document.getElementById('guess-input').min = cfg.min;
    document.getElementById('guess-input').max = cfg.max;

    setRingProgress(0, 'cold');
    switchScreen('game');

    const board = document.getElementById('game-board');
    const thinking = document.getElementById('game-thinking');
    board.hidden = true; thinking.hidden = false;

    setTimeout(() => {
      thinking.hidden = true;
      board.hidden = false;
      document.getElementById('guess-input').focus();
      game.startTime = Date.now();
      game.timerId = setInterval(updateTimer, 1000);
    }, 1100);
  }

  document.getElementById('quit-game-btn').addEventListener('click', () => {
    stopGameTimer();
    switchScreen('home');
  });

  function stopGameTimer() {
    if (game && game.timerId) { clearInterval(game.timerId); game.timerId = null; }
  }

  function updateTimer() {
    if (!game || !game.startTime) return;
    game.elapsedSeconds = Math.floor((Date.now() - game.startTime) / 1000);
    document.getElementById('game-timer').textContent = formatTime(game.elapsedSeconds);
  }

  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const s = (totalSeconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  /* ======================= 7. Core gameplay ======================= */

  const guessForm = document.getElementById('guess-form');
  guessForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!game) return;
    const input = document.getElementById('guess-input');
    const value = parseInt(input.value, 10);
    if (Number.isNaN(value) || value < game.min || value > game.max) {
      input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
      SoundEngine.wrong();
      return;
    }
    submitGuess(value);
    input.value = '';
    input.focus();
  });

  function submitGuess(value) {
    game.attempts += 1;
    game.guesses.push(value);
    document.getElementById('game-attempts').textContent = String(game.attempts);

    const distance = Math.abs(value - game.secret);
    const rangeSize = game.max - game.min;

    if (distance === 0) {
      handleWin();
      return;
    }

    const percent = distance / rangeSize; // 0 = exact, 1 = max possible distance
    const closeness = Math.max(0, 1 - percent);
    const band = temperatureBand(percent);
    updateProximityUI(closeness, band, value < game.secret);
    const hint = buildHint(value, game.secret, percent);
    document.getElementById('hint-text').textContent = hint;
    announce(hint);
    addGuessChip(value, value < game.secret ? 'low' : 'high');
    SoundEngine.wrong();
  }

  function temperatureBand(percent) {
    if (percent < 0.02) return { key: 'blazing', label: 'Blazing hot', emoji: '🌋' };
    if (percent < 0.06) return { key: 'hot', label: 'Very hot', emoji: '🔥' };
    if (percent < 0.15) return { key: 'warm', label: 'Getting warmer', emoji: '😅' };
    if (percent < 0.3) return { key: 'mild', label: 'Warm-ish', emoji: '🙂' };
    if (percent < 0.5) return { key: 'cool', label: 'Cold', emoji: '🥶' };
    return { key: 'cold', label: 'Freezing', emoji: '🧊' };
  }

  function buildHint(guess, secret, percent) {
    const lower = guess < secret;
    let directionPhrase;
    if (percent < 0.015) directionPhrase = lower ? 'Only a little higher.' : 'Only a little lower.';
    else if (percent > 0.55) directionPhrase = lower ? 'Way too low.' : 'Way too high.';
    else directionPhrase = lower ? 'The secret number is greater.' : 'The secret number is smaller.';

    let tempPhrase;
    if (percent < 0.02) tempPhrase = 'Very close!';
    else if (percent < 0.06) tempPhrase = "You're getting warmer.";
    else if (percent < 0.15) tempPhrase = 'Warming up.';
    else if (percent < 0.3) tempPhrase = 'Still lukewarm.';
    else if (percent < 0.5) tempPhrase = 'The trail is going cold.';
    else tempPhrase = "You're ice cold.";

    return `${tempPhrase} ${directionPhrase}`;
  }

  // Proximity ring geometry (must mirror the r=96 circle in style.css)
  const RING_RADIUS = 96;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const ringProgressEl = document.getElementById('ring-progress');
  ringProgressEl.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  ringProgressEl.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;

  function setRingProgress(closeness, colorKey) {
    const offset = RING_CIRCUMFERENCE * (1 - closeness);
    ringProgressEl.style.strokeDashoffset = `${offset}`;
    ringProgressEl.style.stroke = ringColorFor(colorKey, closeness);
  }

  function ringColorFor(colorKey, closeness) {
    // Interpolate from electric cyan (cold) to magenta (hot) based on closeness.
    const s = getComputedStyle(document.body);
    const cold = s.getPropertyValue('--electric-cyan-rgb').trim().split(',').map(Number);
    const hot = s.getPropertyValue('--magenta-rgb').trim().split(',').map(Number);
    const t = colorKey === 'correct' ? 1 : closeness;
    const mixed = cold.map((c, i) => Math.round(c + (hot[i] - c) * t));
    return `rgb(${mixed.join(',')})`;
  }

  function updateProximityUI(closeness, band, isLower) {
    setRingProgress(closeness, band.key);
    document.getElementById('proximity-status').textContent = band.label;
    document.getElementById('proximity-emoji').textContent = band.emoji;
  }

  function addGuessChip(value, kind) {
    const li = document.createElement('li');
    li.className = `prev-guess-chip chip-${kind}`;
    li.textContent = kind === 'correct' ? `${value} ✓` : (kind === 'low' ? `${value} ↑` : `${value} ↓`);
    const list = document.getElementById('prev-guesses-list');
    list.appendChild(li);
    list.scrollTop = list.scrollHeight;
  }

  /* ======================= 8. Win flow ======================= */

  function handleWin() {
    stopGameTimer();
    updateTimer();
    addGuessChip(game.secret, 'correct');
    setRingProgress(1, 'correct');
    document.getElementById('proximity-status').textContent = 'Mind Read!';
    document.getElementById('proximity-emoji').textContent = '🎯';
    SoundEngine.correct();
    setTimeout(() => SoundEngine.victory(), 150);
    Confetti.burst();
    announce(`Correct! The number was ${game.secret}.`);

    const cfg = DIFFICULTIES[game.difficulty];
    const score = computeScore(cfg.multiplier, game.attempts, game.elapsedSeconds);

    // ----- update stats -----
    stats.gamesPlayed += 1;
    stats.gamesWon += 1;
    stats.totalAttempts += game.attempts;
    stats.highestScore = Math.max(stats.highestScore, score);
    if (stats.fastestWinSeconds === null || game.elapsedSeconds < stats.fastestWinSeconds) {
      stats.fastestWinSeconds = game.elapsedSeconds;
    }
    stats.byDifficulty[game.difficulty].played += 1;
    stats.byDifficulty[game.difficulty].won += 1;
    saveJSON(STORAGE_KEYS.stats, stats);

    // ----- leaderboard candidate ----- (name collected in modal, entry added on confirm)
    pendingLeaderboardEntry = {
      difficulty: cfg.label, attempts: game.attempts,
      time: formatTime(game.elapsedSeconds), score, date: new Date().toLocaleDateString(),
    };

    // ----- achievements -----
    const newlyUnlocked = checkAchievements({
      difficulty: game.difficulty, attempts: game.attempts,
      elapsedSeconds: game.elapsedSeconds, score,
    });

    showWinModal(score, newlyUnlocked);
  }

  function computeScore(multiplier, attempts, elapsedSeconds) {
    const base = 1000 * multiplier;
    const penalty = attempts * 15 + elapsedSeconds * 3;
    return Math.round(Math.max(50, base - penalty));
  }

  let pendingLeaderboardEntry = null;

  function showWinModal(score, newlyUnlocked) {
    document.getElementById('win-number').textContent = game.secret;
    document.getElementById('win-attempts').textContent = game.attempts;
    document.getElementById('win-time').textContent = formatTime(game.elapsedSeconds);
    document.getElementById('win-score').textContent = score;
    document.getElementById('win-player-name').value = settings.lastPlayerName || '';

    const banner = document.getElementById('win-achievement-banner');
    if (newlyUnlocked.length > 0) {
      const first = ACHIEVEMENTS.find(a => a.id === newlyUnlocked[0]);
      document.getElementById('win-achievement-text').textContent = `${first.icon} ${first.name} unlocked!`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    document.getElementById('win-modal').hidden = false;
    document.getElementById('win-player-name').focus();

    // Queue toast(s) for any additional achievements beyond the one shown in the banner.
    newlyUnlocked.slice(1).forEach((id, i) => setTimeout(() => showAchievementToast(id), (i + 1) * 1600));
  }

  function commitLeaderboardEntry() {
    if (!pendingLeaderboardEntry) return;
    const nameInput = document.getElementById('win-player-name');
    const name = (nameInput.value || 'Player').trim().slice(0, 16) || 'Player';
    settings.lastPlayerName = name;
    saveJSON(STORAGE_KEYS.settings, settings);

    leaderboard.push({ name, ...pendingLeaderboardEntry });
    leaderboard.sort((a, b) => b.score - a.score);
    leaderboard = leaderboard.slice(0, 20);
    saveJSON(STORAGE_KEYS.leaderboard, { entries: leaderboard });
    pendingLeaderboardEntry = null;
  }

  document.getElementById('win-play-again-btn').addEventListener('click', () => {
    commitLeaderboardEntry();
    document.getElementById('win-modal').hidden = true;
    switchScreen('difficulty');
  });
  document.getElementById('win-leaderboard-btn').addEventListener('click', () => {
    commitLeaderboardEntry();
    document.getElementById('win-modal').hidden = true;
    switchScreen('leaderboard');
  });
  document.getElementById('win-home-btn').addEventListener('click', () => {
    commitLeaderboardEntry();
    document.getElementById('win-modal').hidden = true;
    switchScreen('home');
  });

  /* ======================= 9. Achievements ======================= */

  function checkAchievements(ctx) {
    const newly = [];
    const has = id => !!unlockedAchievements[id];
    const unlock = id => { unlockedAchievements[id] = new Date().toISOString(); newly.push(id); };

    if (!has('first_victory')) unlock('first_victory');
    if (ctx.attempts === 1 && !has('perfect_guess')) unlock('perfect_guess');
    if ((ctx.difficulty === 'hard' || ctx.difficulty === 'impossible') && ctx.attempts <= 3 && !has('lucky_guess')) unlock('lucky_guess');
    if (ctx.elapsedSeconds <= 10 && !has('speed_runner')) unlock('speed_runner');
    if (stats.gamesWon >= 5 && !has('mind_reader')) unlock('mind_reader');
    if (!has('guess_master')) {
      const allWon = Object.values(stats.byDifficulty).every(d => d.won > 0);
      if (allWon) unlock('guess_master');
    }
    if (ctx.difficulty === 'impossible' && ctx.attempts <= 5 && !has('legend')) unlock('legend');

    if (newly.length > 0) {
      saveJSON(STORAGE_KEYS.achievements, unlockedAchievements);
      if (document.getElementById('win-modal').hidden === false) {
        // handled by showWinModal / queued toasts
      }
    }
    return newly;
  }

  function showAchievementToast(id) {
    const ach = ACHIEVEMENTS.find(a => a.id === id);
    if (!ach) return;
    const toast = document.getElementById('achievement-toast');
    document.getElementById('toast-ach-name').textContent = `${ach.icon} ${ach.name}`;
    toast.hidden = false;
    toast.classList.remove('is-leaving');
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => { toast.hidden = true; }, 400);
    }, 3200);
  }

  function renderAchievements() {
    const grid = document.getElementById('achievements-grid');
    grid.innerHTML = '';
    ACHIEVEMENTS.forEach(a => {
      const unlocked = !!unlockedAchievements[a.id];
      const card = document.createElement('div');
      card.className = `badge-card ${unlocked ? 'is-unlocked' : 'is-locked'}`;
      card.innerHTML = `
        <span class="badge-icon">${unlocked ? a.icon : '🔒'}</span>
        <span class="badge-name">${a.name}</span>
        <span class="badge-desc">${a.desc}</span>
        ${unlocked ? `<span class="badge-date">${new Date(unlockedAchievements[a.id]).toLocaleDateString()}</span>` : ''}
      `;
      grid.appendChild(card);
    });
  }

  /* ======================= 10. Statistics (Chart.js) ======================= */

  let chartByDifficulty = null;
  let chartWinLoss = null;

  function renderStatistics() {
    document.getElementById('stat-games-played').textContent = stats.gamesPlayed;
    document.getElementById('stat-games-won').textContent = stats.gamesWon;
    const winPct = stats.gamesPlayed > 0 ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100) : 0;
    document.getElementById('stat-win-pct').textContent = `${winPct}%`;
    const avgAttempts = stats.gamesWon > 0 ? (stats.totalAttempts / stats.gamesWon).toFixed(1) : '0';
    document.getElementById('stat-avg-attempts').textContent = avgAttempts;
    document.getElementById('stat-fastest-win').textContent = stats.fastestWinSeconds === null ? '—' : formatTime(stats.fastestWinSeconds);
    document.getElementById('stat-highest-score').textContent = stats.highestScore;

    if (typeof Chart === 'undefined') return; // Chart.js still loading or blocked — numeric cards above remain accurate

    const s = getComputedStyle(document.body);
    const accent = `rgb(${s.getPropertyValue('--accent-rgb').trim()})`;
    const accent2 = `rgb(${s.getPropertyValue('--accent-2-rgb').trim()})`;
    const mint = `rgb(${s.getPropertyValue('--mint-rgb').trim()})`;
    const textMuted = s.getPropertyValue('--text-muted').trim();
    const gridColor = 'rgba(150,150,180,0.12)';

    const diffLabels = Object.keys(DIFFICULTIES).map(k => DIFFICULTIES[k].label);
    const diffPlayed = Object.keys(DIFFICULTIES).map(k => stats.byDifficulty[k].played);

    if (chartByDifficulty) chartByDifficulty.destroy();
    chartByDifficulty = new Chart(document.getElementById('chart-by-difficulty'), {
      type: 'bar',
      data: { labels: diffLabels, datasets: [{ label: 'Games Played', data: diffPlayed, backgroundColor: [mint, accent2, '#fbbf24', accent], borderRadius: 6 }] },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: textMuted }, grid: { display: false } },
          y: { ticks: { color: textMuted, stepSize: 1 }, grid: { color: gridColor }, beginAtZero: true },
        },
      },
    });

    if (chartWinLoss) chartWinLoss.destroy();
    const losses = Math.max(0, stats.gamesPlayed - stats.gamesWon);
    chartWinLoss = new Chart(document.getElementById('chart-win-loss'), {
      type: 'doughnut',
      data: { labels: ['Won', 'Not Finished'], datasets: [{ data: [stats.gamesWon, losses], backgroundColor: [mint, 'rgba(150,150,180,0.25)'], borderWidth: 0 }] },
      options: { responsive: true, plugins: { legend: { position: 'bottom', labels: { color: textMuted } } } },
    });
  }

  /* ======================= 11. Settings ======================= */

  function applyTheme() {
    document.body.dataset.theme = settings.theme;
    document.body.dataset.accent = settings.accent;
  }

  function renderSettings() {
    document.querySelectorAll('[data-theme-choice]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.themeChoice === settings.theme);
    });
    document.querySelectorAll('[data-accent-choice]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.accentChoice === settings.accent);
    });
    setToggleState('toggle-sound', settings.sound);
    setToggleState('toggle-music', settings.music);
  }

  function setToggleState(id, on) {
    const el = document.getElementById(id);
    el.setAttribute('aria-checked', String(on));
  }

  document.addEventListener('click', (e) => {
    const themeBtn = e.target.closest('[data-theme-choice]');
    if (themeBtn) {
      settings.theme = themeBtn.dataset.themeChoice;
      saveJSON(STORAGE_KEYS.settings, settings);
      applyTheme(); renderSettings();
    }
    const accentBtn = e.target.closest('[data-accent-choice]');
    if (accentBtn) {
      settings.accent = accentBtn.dataset.accentChoice;
      saveJSON(STORAGE_KEYS.settings, settings);
      applyTheme(); renderSettings();
    }
  });

  document.getElementById('toggle-sound').addEventListener('click', () => {
    settings.sound = !settings.sound;
    saveJSON(STORAGE_KEYS.settings, settings);
    renderSettings();
    syncQuickSoundToggle();
    if (settings.sound) SoundEngine.click();
  });
  document.getElementById('toggle-music').addEventListener('click', () => {
    settings.music = !settings.music;
    saveJSON(STORAGE_KEYS.settings, settings);
    renderSettings();
    if (settings.music) SoundEngine.startAmbient(); else SoundEngine.stopAmbient();
  });

  function syncQuickSoundToggle() {
    document.getElementById('sound-toggle-quick').setAttribute('aria-pressed', String(settings.sound));
  }
  document.getElementById('sound-toggle-quick').addEventListener('click', () => {
    settings.sound = !settings.sound;
    saveJSON(STORAGE_KEYS.settings, settings);
    syncQuickSoundToggle();
    if (settings.sound) SoundEngine.click();
  });

  document.getElementById('reset-stats-btn').addEventListener('click', () => {
    if (!confirm('Reset all statistics and the leaderboard? This cannot be undone.')) return;
    stats = structuredCloneSafe(DEFAULT_STATS);
    leaderboard = [];
    saveJSON(STORAGE_KEYS.stats, stats);
    saveJSON(STORAGE_KEYS.leaderboard, { entries: leaderboard });
    renderStatistics();
    renderLeaderboard();
  });
  document.getElementById('reset-achievements-btn').addEventListener('click', () => {
    if (!confirm('Lock all achievements again? Your stats will not be affected.')) return;
    unlockedAchievements = {};
    saveJSON(STORAGE_KEYS.achievements, unlockedAchievements);
    renderAchievements();
  });

  /* ======================= 12. Leaderboard ======================= */

  function renderLeaderboard() {
    const body = document.getElementById('leaderboard-body');
    const empty = document.getElementById('leaderboard-empty');
    body.innerHTML = '';
    if (leaderboard.length === 0) { empty.hidden = false; return; }
    empty.hidden = true;
    leaderboard.forEach((entry, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="rank-cell mono">#${i + 1}</td>
        <td>${escapeHTML(entry.name)}</td>
        <td>${escapeHTML(entry.difficulty)}</td>
        <td class="mono">${entry.attempts}</td>
        <td class="mono">${entry.time}</td>
        <td class="mono">${entry.score}</td>
        <td class="mono">${entry.date}</td>
      `;
      body.appendChild(tr);
    });
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ======================= 13. Init ======================= */

  function init() {
    applyTheme();
    syncQuickSoundToggle();
    ParticleField.start();
    bootSplash();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
