(function () {
  'use strict';

  const overlay = document.getElementById('dino-overlay');
  if (!overlay) return;

  const playBtn = document.getElementById('play-dino');
  const stage = document.getElementById('dino-stage');
  const canvas = document.getElementById('dino-canvas');
  if (!stage || !canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const menuBtn = document.getElementById('dino-menu');
  const controlsEl = document.getElementById('dino-controls');
  const pauseBtn = document.getElementById('dino-pause');
  const restartBtn = document.getElementById('dino-restart');
  const exitBtn = document.getElementById('dino-exit');
  const duckBtn = document.getElementById('dino-duck');
  const messageEl = document.getElementById('dino-message');
  const messageAction = document.getElementById('dino-action');
  const messageTitle = document.getElementById('dino-title');
  const messageSubtitle = document.getElementById('dino-subtitle');
  const scoreEl = document.getElementById('dino-score');
  const speedEl = document.getElementById('dino-speed');
  const bestEl = document.getElementById('dino-best');

  const BEST_KEY = 'quicknotes.dino.best.v1';
  const W = 900;
  const GRAVITY = 2200;
  const JUMP_VEL = -710;
  const START_SPEED = 380;
  const MAX_SPEED = 900;

  const G = {
    mode: 'idle',
    w: 0,
    h: 0,
    unit: 1,
    worldH: 0,
    groundY: 260,
    score: 0,
    speed: START_SPEED,
    elapsed: 0,
    dino: {
      x: 50,
      y: 213,
      w: 44,
      h: 47,
      vy: 0,
      jumping: false,
      ducking: false,
      runPhase: 0,
      blinkTimer: 2.5,
      blinkUntil: 0
    },
    obstacles: [],
    clouds: [],
    particles: [],
    groundOffset: 0,
    hillsOffset: 0,
    decoOffset: 0,
    spawnIn: 600,
    cloudTimer: 1,
    deathFlash: 0,
    dustTimer: 0,
    hiScore: 0,
    raf: 0,
    last: 0,
    jumpHeld: false,
    duckHeld: false
  };

  let controlsOpen = false;

  function readBest() {
    try {
      const n = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (err) {
      return 0;
    }
  }

  function writeBest(value) {
    try {
      localStorage.setItem(BEST_KEY, String(value));
    } catch (err) {
    }
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pad(n) { return String(Math.floor(n)).padStart(5, '0'); }

  function seeded(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function lerpColor(c1, c2, t) {
    const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
    const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
    const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  function clearMessages() {
    messageEl.classList.add('hidden');
  }

  function showMessage(title, subtitle, action) {
    messageTitle.textContent = title;
    messageSubtitle.textContent = subtitle;
    messageAction.textContent = action;
    messageEl.classList.remove('hidden');
  }

  function updateHud() {
    scoreEl.textContent = pad(G.score);
    speedEl.textContent = (G.speed / START_SPEED).toFixed(1) + 'x';
    bestEl.textContent = pad(G.hiScore);
    if (duckBtn) duckBtn.classList.toggle('hidden', G.mode !== 'playing');
  }

  function updateControls() {
    if (G.mode === 'paused') {
      pauseBtn.textContent = 'Resume';
      pauseBtn.disabled = false;
    } else if (G.mode === 'playing') {
      pauseBtn.textContent = 'Pause';
      pauseBtn.disabled = false;
    } else {
      pauseBtn.textContent = 'Pause';
      pauseBtn.disabled = true;
    }
  }

  function setControls(open) {
    controlsOpen = open;
    controlsEl.classList.toggle('hidden', !open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) updateControls();
  }

  function nightAmount() {
    return 0.5 - 0.5 * Math.cos((G.score / 600) * Math.PI);
  }

  function palette() {
    const t = nightAmount();
    return {
      bg: lerpColor('#f8f8f8', '#16162a', t),
      fg: lerpColor('#535353', '#e6e6e6', t),
      cloud: lerpColor('#ffffff', '#3a3a55', t),
      celestial: lerpColor('#f7d038', '#e8e8d8', t),
      accent: lerpColor('#535353', '#e6e6e6', t)
    };
  }

  function resize() {
    if (overlay.classList.contains('hidden')) return;
    const cssW = Math.round(stage.clientWidth);
    const cssH = Math.round(stage.clientHeight);
    if (cssW < 10 || cssH < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const oldGround = G.groundY;
    G.w = cssW;
    G.h = cssH;
    G.unit = cssW / W;
    G.worldH = cssH / G.unit;
    G.groundY = G.worldH - clamp(G.worldH * 0.14, 32, 90);
    ctx.setTransform(dpr * G.unit, 0, 0, dpr * G.unit, 0, 0);
    if (oldGround !== G.groundY) {
      if (G.dino.jumping) {
        G.dino.y = G.groundY - (oldGround - G.dino.y);
        if (G.dino.y >= G.groundY - G.dino.h) {
          G.dino.y = G.groundY - G.dino.h;
          G.dino.jumping = false;
          G.dino.vy = 0;
        }
      } else {
        G.dino.y = G.groundY - G.dino.h;
      }
      for (const ob of G.obstacles) {
        if (ob.type === 'ptero') ob.y = G.groundY - ob.dy;
        else ob.y = G.groundY - ob.h;
      }
    }
    for (const cloud of G.clouds) {
      if (cloud.y > G.groundY - 16) cloud.y = rand(18, 78);
    }
    draw();
  }

  function resetDino() {
    G.dino.x = 50;
    G.dino.y = G.groundY - 47;
    G.dino.w = 44;
    G.dino.h = 47;
    G.dino.vy = 0;
    G.dino.jumping = false;
    G.dino.ducking = false;
    G.dino.runPhase = 0;
    G.jumpHeld = false;
    G.duckHeld = false;
  }

  function reset() {
    resetDino();
    G.mode = 'ready';
    G.obstacles = [];
    G.particles = [];
    G.score = 0;
    G.speed = START_SPEED;
    G.spawnIn = 600;
    G.deathFlash = 0;
    G.dustTimer = 0;
    G.groundOffset = 0;
    G.hillsOffset = 0;
    G.decoOffset = 0;
    G.cloudTimer = 1;
    G.clouds = [];
    for (let i = 0; i < 5; i += 1) {
      G.clouds.push({ x: rand(0, W), y: rand(18, 78), s: rand(0.7, 1.3), v: rand(14, 30) });
    }
  }

  function startGame() {
    resize();
    reset();
    G.mode = 'playing';
    clearMessages();
    setControls(false);
    G.hiScore = readBest();
    updateHud();
    updateControls();
    startLoop();
  }

  function gameOver() {
    G.mode = 'over';
    G.deathFlash = 0.18;
    if (Math.floor(G.score) > G.hiScore) {
      G.hiScore = Math.floor(G.score);
      writeBest(G.hiScore);
    }
    updateHud();
    updateControls();
    showMessage('Game over', 'Score ' + Math.floor(G.score) + ' · Best ' + G.hiScore, 'Play again');
  }

  function doJump() {
    if (G.mode === 'ready' || G.mode === 'over') { startGame(); return; }
    if (G.mode !== 'playing' || G.dino.jumping) return;
    G.dino.jumping = true;
    G.dino.vy = JUMP_VEL;
    G.dino.ducking = false;
    G.dino.w = 44;
    G.dino.h = 47;
    G.dino.y = G.groundY - 47;
  }

  function setDuck(down) {
    if (G.mode !== 'playing' || G.dino.jumping) { if (!down) G.dino.ducking = false; return; }
    if (down !== G.dino.ducking) {
      G.dino.ducking = down;
      if (down) { G.dino.w = 64; G.dino.h = 28; }
      else { G.dino.w = 44; G.dino.h = 47; }
      G.dino.y = G.groundY - G.dino.h;
    }
  }

  function spawnObstacle() {
    const usePtero = G.score > 600 && Math.random() < 0.32;
    if (usePtero) {
      const dys = [95, 65, 40];
      const dy = dys[Math.floor(Math.random() * dys.length)];
      G.obstacles.push({ type: 'ptero', x: W + 30, w: 46, h: 22, y: G.groundY - dy, dy: dy, wingPhase: rand(0, 6) });
    } else {
      const count = 1 + Math.floor(Math.random() * 3);
      const h = rand(32, 58);
      const w = 20 + (count - 1) * 22;
      G.obstacles.push({ type: 'cactus', x: W + 30, w: w, h: h, y: G.groundY - h, count: count });
    }
    G.spawnIn = 280 + G.speed * 0.38 + rand(0, 260);
  }

  function spawnCloud() {
    G.clouds.push({ x: W + 40, y: rand(18, 78), s: rand(0.7, 1.3), v: rand(14, 30) });
    G.cloudTimer = rand(2, 4.5);
  }

  function spawnDust(x, y, n) {
    for (let i = 0; i < n; i += 1) {
      G.particles.push({
        x: x + rand(-3, 3), y: y - 1,
        vx: rand(-55, -15), vy: rand(-28, -8),
        life: rand(0.3, 0.55), max: 0.55, r: rand(1.5, 3)
      });
    }
  }

  function hits(a, b, insetA, insetB) {
    return a.x + insetA < b.x + b.w - insetB &&
           a.x + a.w - insetA > b.x + insetB &&
           a.y + insetA < b.y + b.h - insetB &&
           a.y + a.h - insetA > b.y + insetB;
  }

  function update(dt) {
    if (G.mode === 'paused') return;
    G.elapsed += dt;
    if (G.dino.blinkTimer > 0) G.dino.blinkTimer -= dt;
    if (G.dino.blinkTimer <= 0 && G.elapsed > G.dino.blinkUntil) {
      G.dino.blinkUntil = G.elapsed + 0.12;
      G.dino.blinkTimer = rand(2.2, 4.2);
    }
    if (G.deathFlash > 0) G.deathFlash -= dt;
    for (let i = G.particles.length - 1; i >= 0; i -= 1) {
      const p = G.particles[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 140 * dt;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.clouds.length - 1; i >= 0; i -= 1) {
      G.clouds[i].x -= G.clouds[i].v * dt;
      if (G.clouds[i].x < -90) G.clouds.splice(i, 1);
    }
    G.cloudTimer -= dt;
    if (G.cloudTimer <= 0) spawnCloud();
    if (G.mode !== 'playing') return;

    G.score += G.speed * dt * 0.04;
    G.speed = Math.min(MAX_SPEED, START_SPEED + G.score * 0.45);
    G.groundOffset += G.speed * dt;
    G.hillsOffset += G.speed * 0.18 * dt;
    G.decoOffset += G.speed * 0.45 * dt;

    if (!G.dino.jumping && !G.dino.ducking) {
      G.dino.runPhase += dt * 13;
      G.dustTimer -= dt;
      if (G.dustTimer <= 0) { spawnDust(G.dino.x + 6, G.groundY, 1); G.dustTimer = 0.16; }
    } else if (!G.dino.jumping && G.dino.ducking) {
      G.dino.runPhase += dt * 13;
    }

    if (G.dino.jumping) {
      G.dino.vy += GRAVITY * dt * (G.jumpHeld && G.dino.vy < 0 ? 0.55 : 1);
      G.dino.y += G.dino.vy * dt;
      if (G.dino.y >= G.groundY - G.dino.h) {
        G.dino.y = G.groundY - G.dino.h;
        G.dino.jumping = false;
        G.dino.vy = 0;
        spawnDust(G.dino.x + 8, G.groundY, 5);
      }
    }

    G.spawnIn -= G.speed * dt;
    if (G.spawnIn <= 0) spawnObstacle();
    for (let i = G.obstacles.length - 1; i >= 0; i -= 1) {
      const o = G.obstacles[i];
      o.x -= G.speed * dt;
      if (o.type === 'ptero') o.wingPhase += dt * 14;
      if (o.x + o.w < -20) G.obstacles.splice(i, 1);
      else if (hits(G.dino, o, 6, 4)) { gameOver(); return; }
    }
    updateHud();
  }

  function frame(now) {
    G.raf = window.requestAnimationFrame(frame);
    if (!G.last) G.last = now;
    let dt = (now - G.last) / 1000;
    G.last = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.033);
    if (G.mode !== 'idle') update(dt);
    draw();
  }

  function startLoop() {
    stopLoop();
    G.last = 0;
    G.raf = window.requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (G.raf) window.cancelAnimationFrame(G.raf);
    G.raf = 0;
    G.last = 0;
  }

  function pauseGame() {
    if (G.mode !== 'playing') return;
    G.mode = 'paused';
    setControls(false);
    updateControls();
    updateHud();
    showMessage('Paused', 'Tap anywhere to resume.', 'Resume');
  }

  function resumeGame() {
    if (G.mode !== 'paused') return;
    clearMessages();
    setControls(false);
    G.mode = 'playing';
    updateHud();
    updateControls();
    startLoop();
  }

  function drawCloud(c, pal) {
    ctx.save();
    ctx.globalAlpha = nightAmount() > 0.5 ? 0.45 : 0.85;
    ctx.fillStyle = pal.cloud;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 24 * c.s, 9 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x - 18 * c.s, c.y + 3 * c.s, 16 * c.s, 7 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 19 * c.s, c.y + 3 * c.s, 17 * c.s, 7 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHills(pal) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = pal.fg;
    const cell = 320;
    const base = Math.floor(G.hillsOffset / cell);
    for (let k = -1; k <= 3; k += 1) {
      const idx = base + k;
      const hx = idx * cell - G.hillsOffset;
      const r = 110 + seeded(idx * 3 + 1) * 60;
      const cx = hx + 90 + seeded(idx * 5 + 2) * 120;
      ctx.beginPath();
      ctx.ellipse(cx, G.groundY, r, r * 0.38, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDeco(pal) {
    ctx.save();
    ctx.fillStyle = pal.fg;
    const cell = 190;
    const base = Math.floor(G.decoOffset / cell);
    for (let k = -1; k <= 5; k += 1) {
      const idx = base + k;
      const dx = idx * cell - G.decoOffset + seeded(idx * 7 + 1) * 70;
      const kind = seeded(idx * 11 + 3);
      if (kind < 0.45) {
        const h = 10 + seeded(idx * 13 + 4) * 8;
        ctx.fillRect(dx, G.groundY - h, 4, h);
        ctx.fillRect(dx - 5, G.groundY - h + 3, 5, 3);
        ctx.fillRect(dx + 4, G.groundY - h + 2, 5, 3);
      } else if (kind < 0.8) {
        ctx.beginPath();
        ctx.ellipse(dx, G.groundY - 3, 7 + seeded(idx) * 4, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawCactus(o, pal) {
    ctx.fillStyle = pal.fg;
    for (let i = 0; i < o.count; i += 1) {
      const cx = o.x + i * 22 + 9;
      ctx.fillRect(cx - 8, o.y, 16, o.h);
      if (i === 0 && o.h > 34) {
        ctx.fillRect(cx - 16, o.y + 10, 8, 4);
        ctx.fillRect(cx - 16, o.y + 2, 4, 12);
        ctx.fillRect(cx - 16, o.y + 2, 12, 4);
      }
      if (i > 0) {
        ctx.fillRect(cx + 8, o.y + 14, 8, 4);
        ctx.fillRect(cx + 12, o.y + 6, 4, 12);
        ctx.fillRect(cx + 8, o.y + 6, 12, 4);
      }
    }
  }

  function drawPtero(o, pal) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.fillStyle = pal.fg;
    const flap = Math.sin(o.wingPhase) * 7;
    ctx.beginPath();
    ctx.moveTo(14, 8);
    ctx.lineTo(2, -6 - flap);
    ctx.lineTo(22, 4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(22, 12, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8, 12);
    ctx.lineTo(-5, 8);
    ctx.lineTo(8, 16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(37, 7, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(42, 6);
    ctx.lineTo(54, 10);
    ctx.lineTo(42, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(18, 19, 2, 4);
    ctx.fillRect(28, 19, 2, 4);
    ctx.restore();
  }

  function drawDino() {
    const pal = palette();
    ctx.save();
    ctx.translate(G.dino.x, G.dino.y);
    ctx.fillStyle = pal.fg;
    const blinking = G.elapsed < G.dino.blinkUntil;
    if (G.dino.ducking) {
      ctx.beginPath();
      ctx.moveTo(12, 12); ctx.lineTo(0, 5); ctx.lineTo(14, 21);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(8, 8, 38, 16);
      ctx.fillRect(40, 2, 20, 12);
      ctx.fillRect(56, 5, 8, 6);
      const legShift = G.dino.jumping ? 0 : Math.round(Math.sin(G.dino.runPhase) * 3);
      ctx.fillRect(14 + legShift, 24, 5, 4);
      ctx.fillRect(32 - legShift, 24, 5, 4);
      if (blinking) ctx.fillRect(50, 7, 5, 1);
      else { ctx.fillStyle = pal.bg; ctx.beginPath(); ctx.arc(52, 7, 2, 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.beginPath();
      ctx.moveTo(9, 24); ctx.lineTo(-4, 15); ctx.lineTo(11, 34);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(6, 18, 30, 22);
      ctx.fillRect(24, 14, 9, 10);
      ctx.fillRect(26, 4, 18, 14);
      ctx.fillRect(38, 8, 6, 7);
      ctx.fillRect(24, 26, 4, 8);
      if (G.dino.jumping) {
        ctx.fillRect(11, 40, 5, 7);
        ctx.fillRect(27, 39, 5, 6);
      } else {
        const s = Math.sin(G.dino.runPhase) * 4;
        ctx.fillRect(12 + s, 40, 5, 7);
        ctx.fillRect(26 - s, 40, 5, 7);
      }
      if (blinking) ctx.fillRect(34, 9, 5, 1);
      else { ctx.fillStyle = pal.bg; ctx.beginPath(); ctx.arc(36, 9, 2, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  function draw() {
    if (!G.w || !G.worldH) return;
    const pal = palette();
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, G.worldH);
    const t = nightAmount();
    ctx.fillStyle = pal.celestial;
    ctx.beginPath();
    ctx.arc(780, 42, 17, 0, Math.PI * 2);
    ctx.fill();
    if (t > 0.55) {
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(788, 38, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    drawHills(pal);
    G.clouds.forEach((c) => drawCloud(c, pal));
    ctx.strokeStyle = pal.fg;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, G.groundY);
    ctx.lineTo(W, G.groundY);
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = pal.fg;
    ctx.lineWidth = 2;
    for (let x = -(G.groundOffset % 18); x < W; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, G.groundY + 4);
      ctx.lineTo(x, G.groundY + 9);
      ctx.stroke();
    }
    ctx.restore();
    drawDeco(pal);
    G.obstacles.forEach((o) => (o.type === 'cactus' ? drawCactus(o, pal) : drawPtero(o, pal)));
    drawDino();
    G.particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.5;
      ctx.fillStyle = pal.fg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    if (G.deathFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(0, 0, W, G.worldH);
    }
  }

  function requestLandscape() {
    if (typeof overlay.requestFullscreen !== 'function') return;
    try {
      const pending = overlay.requestFullscreen();
      if (pending && typeof pending.then === 'function') {
        pending
          .then(function () {
            const orientation = window.screen && window.screen.orientation;
            if (orientation && typeof orientation.lock === 'function') {
              const locked = orientation.lock('landscape');
              if (locked && typeof locked.catch === 'function') locked.catch(function () {});
            }
          })
          .catch(function () {});
      }
    } catch (err) {
    }
  }

  function exitLandscape() {
    const orientation = window.screen && window.screen.orientation;
    if (orientation && typeof orientation.unlock === 'function') {
      try { orientation.unlock(); } catch (err) {}
    }
    if (document.fullscreenElement === overlay && typeof document.exitFullscreen === 'function') {
      try {
        const pending = document.exitFullscreen();
        if (pending && typeof pending.catch === 'function') pending.catch(function () {});
      } catch (err) {
      }
    }
  }

  function openPanel() {
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    resize();
    reset();
    G.hiScore = readBest();
    setControls(false);
    updateHud();
    showMessage('Dino Runner', 'Tap anywhere to jump. Hold Duck to duck. Rotate to landscape for best view.', 'Start');
    requestLandscape();
    startLoop();
  }

  function closePanel() {
    stopLoop();
    setControls(false);
    overlay.classList.add('hidden');
    document.body.classList.remove('game-open');
    G.mode = 'idle';
    if (duckBtn) duckBtn.classList.add('hidden');
    exitLandscape();
  }

  messageAction.addEventListener('click', function () {
    if (G.mode === 'paused') resumeGame();
    else if (G.mode === 'ready' || G.mode === 'over') startGame();
  });

  playBtn.addEventListener('click', openPanel);
  exitBtn.addEventListener('click', closePanel);
  restartBtn.addEventListener('click', startGame);

  pauseBtn.addEventListener('click', function () {
    if (G.mode === 'playing') pauseGame();
    else if (G.mode === 'paused') resumeGame();
  });

  menuBtn.addEventListener('click', function (ev) {
    ev.stopPropagation();
    if (controlsOpen) {
      setControls(false);
      return;
    }
    if (G.mode === 'playing') pauseGame();
    setControls(true);
  });

  function releasePress() {
    G.jumpHeld = false;
  }

  function endDuck() {
    G.duckHeld = false;
    if (G.mode === 'playing') setDuck(false);
  }

  if (duckBtn) {
    duckBtn.addEventListener(
      'pointerdown',
      function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (G.mode === 'playing') {
          G.duckHeld = true;
          setDuck(true);
        }
      },
      { passive: false }
    );
    duckBtn.addEventListener('pointerup', endDuck);
    duckBtn.addEventListener('pointercancel', endDuck);
    duckBtn.addEventListener('pointerleave', endDuck);
  }

  stage.addEventListener(
    'pointerdown',
    function (ev) {
      if (ev.target.closest('button')) return;
      if (controlsOpen) {
        setControls(false);
        return;
      }
      if (G.mode === 'playing') {
        ev.preventDefault();
        G.jumpHeld = true;
        doJump();
        return;
      }
      if (G.mode === 'paused') resumeGame();
      else if (G.mode === 'ready' || G.mode === 'over') startGame();
    },
    { passive: false }
  );

  stage.addEventListener('pointerup', releasePress);
  stage.addEventListener('pointercancel', releasePress);
  stage.addEventListener('pointerleave', releasePress);

  window.addEventListener('keydown', function (ev) {
    if (overlay.classList.contains('hidden')) return;

    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (controlsOpen) {
        setControls(false);
        return;
      }
      if (G.mode === 'paused') {
        resumeGame();
        return;
      }
      if (document.fullscreenElement === overlay) exitLandscape();
      else closePanel();
      return;
    }

    if (ev.key === 'p' || ev.key === 'P') {
      ev.preventDefault();
      if (G.mode === 'playing') pauseGame();
      else if (G.mode === 'paused') resumeGame();
      return;
    }

    if (ev.key === 'r' || ev.key === 'R') {
      ev.preventDefault();
      startGame();
      return;
    }

    if (ev.key === ' ' || ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W' || ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.repeat) return;
      G.jumpHeld = true;
      if (G.mode === 'playing') doJump();
      else if (G.mode === 'paused') resumeGame();
      else if (G.mode === 'ready' || G.mode === 'over') startGame();
      return;
    }

    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (ev.repeat) return;
      G.duckHeld = true;
      setDuck(true);
    }
  });

  window.addEventListener('keyup', function (ev) {
    if (ev.key === ' ' || ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W' || ev.key === 'Enter') {
      G.jumpHeld = false;
    }
    if (ev.key === 'ArrowDown') {
      G.duckHeld = false;
      setDuck(false);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && G.mode === 'playing') pauseGame();
  });

  document.addEventListener('fullscreenchange', function () {
    resize();
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(resize, 60);
    window.setTimeout(resize, 300);
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resize);
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(resize).observe(stage);
  }

  G.hiScore = readBest();
  updateHud();
})();
