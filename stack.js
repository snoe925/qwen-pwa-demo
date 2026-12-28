(function () {
  'use strict';

  const overlay = document.getElementById('stack-overlay');
  if (!overlay) return;

  const STORE_KEY = 'quicknotes.stack.v1';
  const OPS = ['DUP', 'POP', 'SWAP', 'COPY2', 'ROT'];
  const ALL_OPS = OPS.slice();
  const COLORS = {
    A: '#c45c4a',
    B: '#2f7d6d',
    C: '#c4922a',
    D: '#5b6bb5',
    E: '#7a4e9a',
    F: '#3d7ea6'
  };

  const LEVELS = [
    { title: 'Duplicate', blurb: 'DUP copies the top block.', start: ['A'], goal: ['A', 'A'], ops: ['DUP'] },
    { title: 'Discard', blurb: 'POP removes the top block.', start: ['A', 'B'], goal: ['A'], ops: ['POP'] },
    { title: 'Exchange', blurb: 'SWAP trades the top two blocks.', start: ['A', 'B'], goal: ['B', 'A'], ops: ['SWAP'] },
    { title: 'Copy under', blurb: 'COPY2 copies the second block onto the top.', start: ['A', 'B'], goal: ['A', 'B', 'A'], ops: ['COPY2'] },
    { title: 'Rotate', blurb: 'ROT cycles the top three. The third block rises.', start: ['A', 'B', 'C'], goal: ['B', 'C', 'A'], ops: ['ROT'] },
    { title: 'Keep the top', blurb: 'Swap, then pop, to keep only the old top.', start: ['A', 'B'], goal: ['B'], ops: ['POP', 'SWAP'] },
    { title: 'Copy a pair', blurb: 'Two identical instructions can duplicate a pair.', start: ['A', 'B'], goal: ['A', 'B', 'A', 'B'], ops: ALL_OPS },
    { title: 'Reverse three', blurb: 'Turn a three-block stack around.', start: ['A', 'B', 'C'], goal: ['C', 'B', 'A'], ops: ALL_OPS },
    { title: 'Copy beneath', blurb: 'Leave a copy of the bottom block under the top.', start: ['A', 'B'], goal: ['A', 'A', 'B'], ops: ALL_OPS },
    { title: 'Pop the middle', blurb: 'Remove the buried block and keep the ends.', start: ['A', 'B', 'C'], goal: ['A', 'C'], ops: ALL_OPS },
    { title: 'The other way', blurb: 'ROT twice cycles the stack the other direction.', start: ['A', 'B', 'C'], goal: ['C', 'A', 'B'], ops: ALL_OPS },
    { title: 'Tuck a copy', blurb: 'Put a copy of the top under the other block.', start: ['A', 'B'], goal: ['B', 'A', 'B'], ops: ALL_OPS },
    { title: 'Swap the crest', blurb: 'On three blocks, bring the middle to the top.', start: ['A', 'B', 'C'], goal: ['B', 'A', 'C'], ops: ALL_OPS },
    { title: 'Peel and swap', blurb: 'Pop the lid, then swap what remains.', start: ['A', 'B', 'C'], goal: ['B', 'A'], ops: ALL_OPS },
    { title: 'Save the ends', blurb: 'Keep the bottom and the top, lose the middle.', start: ['A', 'B', 'C'], goal: ['C', 'A'], ops: ALL_OPS },
    { title: 'Only the top moves', blurb: 'SWAP and ROT touch the top three. The bottom stays put.', start: ['A', 'B', 'C', 'D'], goal: ['A', 'D', 'C', 'B'], ops: ALL_OPS },
    { title: 'Peel the lid', blurb: 'Pop the top, then rotate what is left.', start: ['A', 'B', 'C', 'D'], goal: ['B', 'C', 'A'], ops: ALL_OPS },
    { title: 'Pair on a tower', blurb: 'COPY2 COPY2 still copies a pair, even on a taller stack.', start: ['A', 'B', 'C'], goal: ['A', 'B', 'C', 'B', 'C'], ops: ALL_OPS },
    { title: 'Mirror a pair', blurb: 'Copy the pair, then swap the new top.', start: ['A', 'B'], goal: ['A', 'B', 'B', 'A'], ops: ALL_OPS },
    { title: 'Dig to C', blurb: 'Clear down to the block you need.', start: ['A', 'B', 'C'], goal: ['C'], ops: ALL_OPS },
    { title: 'Twin crests', blurb: 'Isolate C, then duplicate it.', start: ['A', 'B', 'C'], goal: ['C', 'C'], ops: ALL_OPS },
    { title: 'Keep the middle', blurb: 'Find B and leave two copies.', start: ['A', 'B', 'C'], goal: ['B', 'B'], ops: ALL_OPS },
    { title: 'Palindrome', blurb: 'Pop first, then mirror the remaining pair.', start: ['A', 'B', 'C'], goal: ['A', 'B', 'B', 'A'], ops: ALL_OPS },
    { title: 'Lift D', blurb: 'Bring the buried top block down to a shorter stack.', start: ['A', 'B', 'C', 'D'], goal: ['D', 'A', 'B'], ops: ALL_OPS },
    { title: 'Reverse under the lid', blurb: 'Pop D, then reverse the three below.', start: ['A', 'B', 'C', 'D'], goal: ['C', 'B', 'A'], ops: ALL_OPS },
    { title: 'Buried pair', blurb: 'Clear B, then copy the pair that remains.', start: ['A', 'B', 'C'], goal: ['A', 'C', 'A', 'C'], ops: ALL_OPS },
    { title: 'Pair of pairs', blurb: 'ROT can lift a copy into place for a second pair.', start: ['A', 'B'], goal: ['B', 'A', 'A', 'B'], ops: ALL_OPS },
    { title: 'Twin palindrome', blurb: 'A longer copy-and-swap puzzle.', start: ['A', 'B', 'C'], goal: ['C', 'A', 'C', 'A'], ops: ALL_OPS },
    { title: 'Three from four', blurb: 'Pop and rotate until D sits under the rest.', start: ['A', 'B', 'C', 'D'], goal: ['D', 'B', 'A'], ops: ALL_OPS },
    { title: 'Hold the crest', blurb: 'A six-instruction finish. Copy the pair after you isolate it.', start: ['A', 'B', 'C'], goal: ['C', 'B', 'B', 'C'], ops: ALL_OPS }
  ];

  const els = {
    status: document.getElementById('stack-status'),
    place: document.getElementById('stack-place'),
    blurb: document.getElementById('stack-blurb'),
    current: document.getElementById('stack-current'),
    target: document.getElementById('stack-target'),
    targetCol: document.getElementById('stack-target-col'),
    program: document.getElementById('stack-program'),
    count: document.getElementById('stack-count'),
    marks: document.getElementById('stack-marks'),
    keys: document.getElementById('stack-keys'),
    edit: document.getElementById('stack-edit'),
    hint: document.getElementById('stack-hint'),
    menu: document.getElementById('stack-menu'),
    menuBody: document.getElementById('stack-menu-body'),
    win: document.getElementById('stack-win'),
    winSummary: document.getElementById('stack-win-summary'),
    winMarks: document.getElementById('stack-win-marks'),
    next: document.getElementById('stack-win-next'),
    confetti: document.getElementById('stack-confetti'),
    menuBtn: document.getElementById('stack-menu-btn'),
    reset: document.getElementById('stack-reset'),
    back: document.getElementById('stack-back'),
    fwd: document.getElementById('stack-fwd'),
    run: document.getElementById('stack-run'),
    hintBtn: document.getElementById('stack-hint-btn')
  };

  const G = {
    mode: 'menu',
    play: 'campaign',
    levelIndex: 0,
    start: ['A'],
    goal: null,
    ops: ALL_OPS,
    program: [],
    cursor: 0,
    selected: -1,
    playhead: 0,
    stack: [],
    peak: 0,
    error: '',
    animating: false,
    locked: false,
    confettiRaf: 0,
    challenge: null,
    proven: {},
    progress: loadProgress()
  };

  function loadProgress() {
    const empty = { unlocked: 1, levels: {}, challengeBest: null, lastLevel: 0 };
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return empty;
      const data = JSON.parse(raw);
      return {
        unlocked: Math.max(1, Math.min(LEVELS.length, Number(data.unlocked) || 1)),
        levels: data.levels && typeof data.levels === 'object' ? data.levels : {},
        challengeBest: data.challengeBest || null,
        lastLevel: Math.max(0, Math.min(LEVELS.length - 1, Number(data.lastLevel) || 0))
      };
    } catch (err) {
      return empty;
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(G.progress));
    } catch (err) {
      /* storage unavailable */
    }
  }

  function clone(stack) {
    return stack.slice();
  }

  function same(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function keyOf(stack) {
    return stack.join(',');
  }

  function applyOp(stack, op) {
    const s = clone(stack);
    const n = s.length;
    if (op === 'DUP') {
      if (n < 1) return { ok: false, error: 'STACK UNDERFLOW' };
      s.push(s[n - 1]);
      return { ok: true, stack: s };
    }
    if (op === 'POP') {
      if (n < 1) return { ok: false, error: 'STACK UNDERFLOW' };
      s.pop();
      return { ok: true, stack: s };
    }
    if (op === 'SWAP') {
      if (n < 2) return { ok: false, error: 'STACK UNDERFLOW' };
      const t = s[n - 1];
      s[n - 1] = s[n - 2];
      s[n - 2] = t;
      return { ok: true, stack: s };
    }
    if (op === 'COPY2') {
      if (n < 2) return { ok: false, error: 'STACK UNDERFLOW' };
      s.push(s[n - 2]);
      return { ok: true, stack: s };
    }
    if (op === 'ROT') {
      if (n < 3) return { ok: false, error: 'STACK UNDERFLOW' };
      const a = s[n - 3];
      const b = s[n - 2];
      const c = s[n - 1];
      s[n - 3] = b;
      s[n - 2] = c;
      s[n - 1] = a;
      return { ok: true, stack: s };
    }
    return { ok: false, error: 'UNKNOWN OP' };
  }

  function maxHeight(start, goal) {
    const a = start ? start.length : 1;
    const b = goal ? goal.length : a;
    return Math.max(a, b) + 4;
  }

  function bfs(start, goal, allowed, cap) {
    if (!goal) return null;
    const cacheKey = keyOf(start) + '>' + keyOf(goal) + '>' + allowed.join('') + '>' + cap;
    if (G.proven[cacheKey]) return G.proven[cacheKey];
    if (same(start, goal)) {
      const hit = { len: 0, path: [], peak: start.length, next: null };
      G.proven[cacheKey] = hit;
      return hit;
    }
    const q = [{ stack: start, path: [], peak: start.length }];
    const seen = new Map();
    seen.set(keyOf(start), { dist: 0, peak: start.length });
    let found = null;
    while (q.length) {
      const cur = q.shift();
      if (found && cur.path.length >= found.len) break;
      for (let i = 0; i < allowed.length; i++) {
        const op = allowed[i];
        const res = applyOp(cur.stack, op);
        if (!res.ok) continue;
        if (res.stack.length > cap) continue;
        const dist = cur.path.length + 1;
        const peak = Math.max(cur.peak, res.stack.length);
        const k = keyOf(res.stack);
        const prev = seen.get(k);
        if (prev && (prev.dist < dist || (prev.dist === dist && prev.peak <= peak))) continue;
        seen.set(k, {
          dist: dist,
          peak: prev && prev.dist === dist ? Math.min(prev.peak, peak) : peak
        });
        const path = cur.path.concat(op);
        if (same(res.stack, goal)) {
          if (!found || peak < found.peak) {
            found = { len: dist, path: path, peak: peak, next: path[0] || null };
          }
          continue;
        }
        q.push({ stack: res.stack, path: path, peak: peak });
      }
    }
    G.proven[cacheKey] = found;
    return found;
  }

  function proveLevel(level) {
    return bfs(level.start, level.goal, level.ops, maxHeight(level.start, level.goal));
  }

  function runProgram(program, start, upto) {
    let stack = clone(start);
    let peak = stack.length;
    const limit = upto == null ? program.length : upto;
    for (let i = 0; i < limit; i++) {
      const res = applyOp(stack, program[i]);
      if (!res.ok) {
        return { ok: false, stack: stack, peak: peak, error: res.error, at: i };
      }
      stack = res.stack;
      peak = Math.max(peak, stack.length);
    }
    return { ok: true, stack: stack, peak: peak, error: '', at: limit };
  }

  function syncFromProgram() {
    const ran = runProgram(G.program, G.start, G.playhead);
    G.stack = ran.stack;
    G.peak = ran.peak;
    G.error = ran.ok ? '' : ran.error;
    return ran;
  }

  function letterColor(ch) {
    return COLORS[ch] || '#444';
  }

  function renderStack(el, stack, opts) {
    el.innerHTML = '';
    const showTop = opts && opts.top;
    if (!stack.length) {
      const empty = document.createElement('div');
      empty.className = 'stack-empty';
      empty.textContent = 'empty';
      el.appendChild(empty);
      return;
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      const block = document.createElement('div');
      block.className = 'stack-block';
      if (showTop && i === stack.length - 1) block.classList.add('is-top');
      block.style.setProperty('--block', letterColor(stack[i]));
      block.textContent = stack[i];
      if (showTop && i === stack.length - 1) {
        const tag = document.createElement('span');
        tag.className = 'stack-top-tag';
        tag.textContent = 'top';
        block.appendChild(tag);
      }
      el.appendChild(block);
    }
  }

  function renderProgram() {
    els.program.innerHTML = '';
    for (let i = 0; i <= G.program.length; i++) {
      if (i === G.cursor) {
        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'stack-slot is-cursor';
        caret.setAttribute('aria-label', 'Insert here');
        caret.textContent = '[   ]';
        caret.disabled = G.locked;
        caret.addEventListener('click', function () {
          if (G.locked) return;
          G.cursor = i;
          G.selected = -1;
          G.playhead = i;
          syncFromProgram();
          render();
        });
        els.program.appendChild(caret);
      }
      if (i < G.program.length) {
        const tok = document.createElement('button');
        tok.type = 'button';
        tok.className = 'stack-slot';
        if (i < G.playhead) tok.classList.add('is-ran');
        if (G.selected === i) tok.classList.add('is-selected');
        tok.textContent = '[ ' + G.program[i] + ' ]';
        tok.disabled = G.locked;
        tok.addEventListener('click', function () {
          if (G.locked) return;
          G.selected = i;
          G.cursor = i + 1;
          G.playhead = i + 1;
          syncFromProgram();
          render();
        });
        els.program.appendChild(tok);
      }
    }
    const n = G.program.length;
    els.count.textContent = n + (n === 1 ? ' instruction' : ' instructions');
  }

  function levelRecord(i) {
    return G.progress.levels[String(i + 1)] || {};
  }

  function currentTargets() {
    if (G.play === 'sandbox' || !G.goal) return null;
    if (G.play === 'campaign') return proveLevel(LEVELS[G.levelIndex]);
    return bfs(G.challenge.start, G.challenge.goal, ALL_OPS, maxHeight(G.challenge.start, G.challenge.goal));
  }

  function renderMarks() {
    const rec = G.play === 'campaign' ? levelRecord(G.levelIndex) : {};
    const bits = [];
    if (G.play === 'sandbox') {
      els.marks.textContent = 'No goal · experiment freely';
      return;
    }
    const targets = currentTargets();
    if (targets) bits.push('Optimal ' + targets.len);
    if (targets) bits.push('Peak ' + targets.peak);
    if (rec.solved) bits.push(rec.elegant ? 'Best Elegant' : 'Best Solved');
    if (rec.efficient) bits.push('Best Efficient');
    els.marks.textContent = bits.join(' · ');
  }

  function renderKeys() {
    const buttons = els.keys.querySelectorAll('[data-op]');
    for (let i = 0; i < buttons.length; i++) {
      const op = buttons[i].getAttribute('data-op');
      if (G.locked) {
        buttons[i].disabled = true;
        continue;
      }
      if (op === 'UNDO') {
        buttons[i].disabled = G.program.length === 0 || G.animating;
        continue;
      }
      buttons[i].disabled = G.ops.indexOf(op) === -1 || G.animating;
    }
  }

  function render() {
    const solvedNow = G.goal && same(G.stack, G.goal) && G.playhead === G.program.length && !G.error;
    if (G.error) els.status.textContent = G.error;
    else if (solvedNow) els.status.textContent = 'SOLVED';
    else if (G.play === 'sandbox') els.status.textContent = 'SANDBOX';
    else els.status.textContent = 'READY';

    if (G.play === 'campaign') {
      const n = String(G.levelIndex + 1).padStart(2, '0');
      els.place.textContent = '01 • Level ' + n;
      els.blurb.textContent = LEVELS[G.levelIndex].blurb;
    } else if (G.play === 'challenge') {
      els.place.textContent = '01 • Challenge';
      els.blurb.textContent = G.challenge
        ? 'Random puzzle. Optimal length ' + G.challenge.optimal + '.'
        : 'A generated puzzle with a proven shortest solution.';
    } else {
      els.place.textContent = '01 • Sandbox';
      els.blurb.textContent = 'Same machine, no target. The rightmost block is the top.';
    }

    renderStack(els.current, G.stack, { top: true });
    if (G.goal) {
      els.targetCol.classList.remove('hidden');
      renderStack(els.target, G.goal, { top: true });
    } else {
      els.targetCol.classList.add('hidden');
      els.target.innerHTML = '';
    }
    renderProgram();
    renderMarks();
    renderKeys();
    els.edit.classList.toggle('hidden', G.selected < 0 || G.locked);
    els.hint.textContent = G.hintText || '';
    if (els.hintBtn) {
      els.hintBtn.classList.toggle('hidden', G.play === 'sandbox');
      els.hintBtn.disabled = G.locked;
    }
    if (els.menuBtn) els.menuBtn.disabled = G.locked;
    if (els.back) els.back.disabled = G.locked;
    if (els.fwd) els.fwd.disabled = G.locked;
    if (els.run) els.run.disabled = G.locked;
    overlay.classList.toggle('stack-locked', G.locked);
  }

  function flashError(msg) {
    G.error = msg;
    els.status.textContent = msg;
    overlay.classList.add('stack-shake');
    window.setTimeout(function () {
      overlay.classList.remove('stack-shake');
    }, 280);
  }

  function animateThen(fn) {
    G.animating = true;
    renderKeys();
    els.current.classList.add('is-animating');
    window.setTimeout(function () {
      els.current.classList.remove('is-animating');
      G.animating = false;
      fn();
    }, 180);
  }

  function maybeSolve() {
    if (!G.goal || G.playhead !== G.program.length) return;
    if (!same(G.stack, G.goal)) return;
    const targets = currentTargets();
    const len = G.program.length;
    const peak = G.peak;
    const elegant = targets && len <= targets.len;
    const efficient = targets && peak <= targets.peak;
    if (G.play === 'campaign') {
      const id = String(G.levelIndex + 1);
      const prev = G.progress.levels[id] || {};
      const rec = {
        solved: true,
        elegant: !!(prev.elegant || elegant),
        efficient: !!(prev.efficient || efficient),
        bestLen: prev.bestLen ? Math.min(prev.bestLen, len) : len,
        bestPeak: prev.bestPeak ? Math.min(prev.bestPeak, peak) : peak
      };
      G.progress.levels[id] = rec;
      if (G.levelIndex + 1 >= G.progress.unlocked && G.levelIndex + 1 < LEVELS.length) {
        G.progress.unlocked = G.levelIndex + 2;
      }
      if (G.levelIndex + 1 === LEVELS.length) G.progress.unlocked = LEVELS.length;
      G.progress.lastLevel = G.levelIndex;
      saveProgress();
    }
    celebrateWin(len, peak, targets, elegant, efficient);
  }

  function celebrateWin(len, peak, targets, elegant, efficient) {
    const opt = targets ? targets.len : '?';
    const peakT = targets ? targets.peak : '?';
    els.winSummary.textContent = 'Your program: ' + len + ' · Optimal: ' + opt + ' · Peak ' + peak + ' / ' + peakT;
    els.winMarks.innerHTML =
      '<span class="on">Solved</span>' +
      '<span class="' + (elegant ? 'on' : '') + '">Elegant</span>' +
      '<span class="' + (efficient ? 'on' : '') + '">Efficient</span>';
    G.locked = true;
    G.selected = -1;
    els.win.classList.remove('hidden');
    els.next.classList.remove('hidden');
    burstConfetti();
    render();
  }

  function hideResult() {
    G.locked = false;
    overlay.classList.remove('stack-locked');
    els.win.classList.add('hidden');
    if (els.next) els.next.classList.add('hidden');
    stopConfetti();
  }

  function stopConfetti() {
    if (G.confettiRaf) {
      window.cancelAnimationFrame(G.confettiRaf);
      G.confettiRaf = 0;
    }
    if (els.confetti) {
      const ctx = els.confetti.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, els.confetti.width, els.confetti.height);
    }
  }

  function burstConfetti() {
    const canvas = els.confetti;
    if (!canvas) return;
    stopConfetti();
    const rect = overlay.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#c45c4a', '#2f7d6d', '#c4922a', '#5b6bb5', '#1f6b4a', '#e8c65a'];
    const bits = [];
    const cx = rect.width / 2;
    const cy = rect.height * 0.38;
    for (let i = 0; i < 70; i++) {
      const angle = (Math.PI * 2 * i) / 70 + Math.random() * 0.3;
      const speed = 2.2 + Math.random() * 5.4;
      bits.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.4,
        g: 0.08 + Math.random() * 0.06,
        r: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: colors[i % colors.length],
        star: i % 3 === 0,
        life: 1
      });
    }
    const start = performance.now();
    function frame(now) {
      const t = (now - start) / 1400;
      ctx.clearRect(0, 0, rect.width, rect.height);
      for (let i = 0; i < bits.length; i++) {
        const p = bits[i];
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.life = Math.max(0, 1 - t);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        if (p.star) {
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (Math.PI * 2 * k) / 5 - Math.PI / 2;
            const b = a + Math.PI / 5;
            ctx.lineTo(Math.cos(a) * p.r * 1.6, Math.sin(a) * p.r * 1.6);
            ctx.lineTo(Math.cos(b) * p.r * 0.7, Math.sin(b) * p.r * 0.7);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
        }
        ctx.restore();
      }
      if (t < 1) G.confettiRaf = window.requestAnimationFrame(frame);
      else stopConfetti();
    }
    G.confettiRaf = window.requestAnimationFrame(frame);
  }

  function insertOp(op) {
    if (G.locked || G.animating) return;
    if (G.ops.indexOf(op) === -1) return;
    hideResult();
    G.hintText = '';
    const preview = applyOp(G.stack, op);
    if (!preview.ok) {
      flashError(preview.error);
      render();
      return;
    }
    G.program.splice(G.cursor, 0, op);
    G.cursor += 1;
    G.playhead = G.cursor;
    G.selected = -1;
    animateThen(function () {
      syncFromProgram();
      render();
      maybeSolve();
    });
    G.stack = preview.stack;
    G.peak = Math.max(G.peak, G.stack.length);
    G.error = '';
    render();
  }

  function undo() {
    if (G.locked || G.animating || !G.program.length) return;
    hideResult();
    const idx = G.selected >= 0 ? G.selected : Math.max(0, G.cursor - 1);
    G.program.splice(idx, 1);
    G.cursor = Math.min(idx, G.program.length);
    G.playhead = G.cursor;
    G.selected = -1;
    G.hintText = '';
    syncFromProgram();
    render();
  }

  function resetBoard() {
    hideResult();
    G.program = [];
    G.cursor = 0;
    G.playhead = 0;
    G.selected = -1;
    G.hintText = '';
    G.stack = clone(G.start);
    G.peak = G.stack.length;
    G.error = '';
    render();
  }

  function stepBy(delta) {
    if (G.locked || G.animating) return;
    hideResult();
    const next = Math.max(0, Math.min(G.program.length, G.playhead + delta));
    G.playhead = next;
    G.cursor = next;
    G.selected = -1;
    const ran = syncFromProgram();
    if (!ran.ok) flashError(ran.error);
    render();
    if (delta > 0) maybeSolve();
  }

  function runAll() {
    if (G.locked || G.animating) return;
    hideResult();
    G.playhead = 0;
    G.cursor = 0;
    syncFromProgram();
    render();
    function tick() {
      if (G.playhead >= G.program.length) {
        maybeSolve();
        return;
      }
      const op = G.program[G.playhead];
      const preview = applyOp(G.stack, op);
      if (!preview.ok) {
        flashError(preview.error);
        render();
        return;
      }
      G.animating = true;
      els.current.classList.add('is-animating');
      window.setTimeout(function () {
        els.current.classList.remove('is-animating');
        G.playhead += 1;
        G.cursor = G.playhead;
        G.animating = false;
        syncFromProgram();
        render();
        tick();
      }, 220);
    }
    tick();
  }

  function moveSelected(delta) {
    if (G.locked || G.selected < 0) return;
    const j = G.selected + delta;
    if (j < 0 || j >= G.program.length) return;
    const tmp = G.program[G.selected];
    G.program[G.selected] = G.program[j];
    G.program[j] = tmp;
    G.selected = j;
    G.cursor = j + 1;
    G.playhead = G.program.length;
    const ran = syncFromProgram();
    if (!ran.ok) flashError(ran.error);
    render();
    maybeSolve();
  }

  function deleteSelected() {
    if (G.locked || G.selected < 0) return;
    G.program.splice(G.selected, 1);
    G.cursor = Math.min(G.selected, G.program.length);
    G.selected = -1;
    G.playhead = G.program.length;
    const ran = syncFromProgram();
    if (!ran.ok) flashError(ran.error);
    render();
    maybeSolve();
  }

  function giveHint() {
    if (G.locked) return;
    if (!G.goal) {
      G.hintText = 'Sandbox has no goal.';
      render();
      return;
    }
    const targets = bfs(G.stack, G.goal, G.ops, maxHeight(G.start, G.goal));
    if (!targets) {
      G.hintText = 'No solution from this stack. Undo or reset.';
    } else if (!targets.next) {
      G.hintText = 'This stack already matches the target.';
    } else {
      G.hintText = 'Try ' + targets.next + '.';
    }
    render();
  }

  function startLevel(index) {
    const level = LEVELS[index];
    G.mode = 'play';
    G.play = 'campaign';
    G.levelIndex = index;
    G.start = clone(level.start);
    G.goal = clone(level.goal);
    G.ops = level.ops.slice();
    G.challenge = null;
    G.progress.lastLevel = index;
    saveProgress();
    els.menu.classList.add('hidden');
    resetBoard();
  }

  function randomLetter() {
    const letters = ['A', 'B', 'C', 'D'];
    return letters[Math.floor(Math.random() * letters.length)];
  }

  function generateChallenge() {
    for (let attempt = 0; attempt < 80; attempt++) {
      const len = 2 + Math.floor(Math.random() * 3);
      const start = [];
      for (let i = 0; i < len; i++) start.push(randomLetter());
      let stack = clone(start);
      const steps = 3 + Math.floor(Math.random() * 5);
      let ok = true;
      for (let s = 0; s < steps; s++) {
        const choices = [];
        for (let i = 0; i < ALL_OPS.length; i++) {
          const res = applyOp(stack, ALL_OPS[i]);
          if (res.ok && res.stack.length <= 6) choices.push(res.stack);
        }
        if (!choices.length) {
          ok = false;
          break;
        }
        stack = choices[Math.floor(Math.random() * choices.length)];
      }
      if (!ok || same(start, stack)) continue;
      const proved = bfs(start, stack, ALL_OPS, maxHeight(start, stack));
      if (!proved || proved.len < 2 || proved.len > 8) continue;
      return { start: start, goal: stack, optimal: proved.len, peak: proved.peak };
    }
    return { start: ['A', 'B'], goal: ['A', 'B', 'A', 'B'], optimal: 2, peak: 4 };
  }

  function startChallenge() {
    const ch = generateChallenge();
    G.mode = 'play';
    G.play = 'challenge';
    G.challenge = ch;
    G.start = clone(ch.start);
    G.goal = clone(ch.goal);
    G.ops = ALL_OPS.slice();
    els.menu.classList.add('hidden');
    resetBoard();
  }

  function startSandbox() {
    G.mode = 'play';
    G.play = 'sandbox';
    G.challenge = null;
    G.start = ['A', 'B', 'C'];
    G.goal = null;
    G.ops = ALL_OPS.slice();
    els.menu.classList.add('hidden');
    resetBoard();
  }

  function renderMenu() {
    const unlocked = G.progress.unlocked;
    let html = '<p class="stack-menu-lead">World 1 · stack manipulation. The rightmost block is the top.</p>';
    html += '<div class="stack-menu-modes">';
    html += '<button type="button" class="stack-menu-btn" data-act="continue">Continue campaign</button>';
    html += '<button type="button" class="stack-menu-btn" data-act="challenge">Generated challenge</button>';
    html += '<button type="button" class="stack-menu-btn" data-act="sandbox">Sandbox</button>';
    html += '</div><ol class="stack-level-list">';
    for (let i = 0; i < LEVELS.length; i++) {
      const rec = levelRecord(i);
      const locked = i + 1 > unlocked;
      const marks = [];
      if (rec.solved) marks.push('Solved');
      if (rec.elegant) marks.push('Elegant');
      if (rec.efficient) marks.push('Efficient');
      html +=
        '<li><button type="button" class="stack-level-btn" data-level="' +
        i +
        '"' +
        (locked ? ' disabled' : '') +
        '><span>' +
        String(i + 1).padStart(2, '0') +
        ' · ' +
        LEVELS[i].title +
        '</span><span class="stack-level-marks">' +
        (locked ? 'Locked' : marks.join(' ') || 'Open') +
        '</span></button></li>';
    }
    html += '</ol>';
    els.menuBody.innerHTML = html;
  }

  function openMenu() {
    if (G.locked) return;
    hideResult();
    renderMenu();
    els.menu.classList.remove('hidden');
    G.mode = 'menu';
  }

  function openPanel() {
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    LEVELS.forEach(proveLevel);
    openMenu();
    const last = Math.min(G.progress.lastLevel, G.progress.unlocked - 1);
    startLevel(Math.max(0, last));
    openMenu();
  }

  function closePanel() {
    hideResult();
    els.menu.classList.add('hidden');
    overlay.classList.add('hidden');
    document.body.classList.remove('game-open');
    G.mode = 'idle';
    G.animating = false;
  }

  document.getElementById('open-stack').addEventListener('click', openPanel);
  document.getElementById('stack-exit').addEventListener('click', closePanel);
  document.getElementById('stack-menu-btn').addEventListener('click', openMenu);
  document.getElementById('stack-menu-close').addEventListener('click', function () {
    els.menu.classList.add('hidden');
    G.mode = 'play';
  });
  document.getElementById('stack-reset').addEventListener('click', resetBoard);
  document.getElementById('stack-back').addEventListener('click', function () {
    stepBy(-1);
  });
  document.getElementById('stack-fwd').addEventListener('click', function () {
    stepBy(1);
  });
  document.getElementById('stack-run').addEventListener('click', runAll);
  document.getElementById('stack-hint-btn').addEventListener('click', giveHint);
  document.getElementById('stack-move-left').addEventListener('click', function () {
    moveSelected(-1);
  });
  document.getElementById('stack-move-right').addEventListener('click', function () {
    moveSelected(1);
  });
  document.getElementById('stack-delete').addEventListener('click', deleteSelected);
  document.getElementById('stack-win-next').addEventListener('click', function () {
    hideResult();
    if (G.play === 'campaign' && G.levelIndex < LEVELS.length - 1 && G.levelIndex + 1 < G.progress.unlocked) {
      startLevel(G.levelIndex + 1);
    } else if (G.play === 'challenge') {
      startChallenge();
    } else {
      openMenu();
    }
  });

  els.keys.addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-op]');
    if (!btn || btn.disabled) return;
    const op = btn.getAttribute('data-op');
    if (op === 'UNDO') undo();
    else insertOp(op);
  });

  els.menuBody.addEventListener('click', function (ev) {
    const modeBtn = ev.target.closest('[data-act]');
    if (modeBtn) {
      const act = modeBtn.getAttribute('data-act');
      if (act === 'continue') startLevel(Math.min(G.progress.lastLevel, G.progress.unlocked - 1));
      if (act === 'challenge') startChallenge();
      if (act === 'sandbox') startSandbox();
      return;
    }
    const lv = ev.target.closest('[data-level]');
    if (lv && !lv.disabled) startLevel(Number(lv.getAttribute('data-level')));
  });

  window.addEventListener('keydown', function (ev) {
    if (overlay.classList.contains('hidden')) return;
    if (ev.key === 'Escape') {
      if (!els.menu.classList.contains('hidden') && G.mode === 'play') {
        els.menu.classList.add('hidden');
      } else closePanel();
      return;
    }
    if (G.mode !== 'play' || G.animating || G.locked) return;
    const map = { d: 'DUP', x: 'POP', s: 'SWAP', o: 'COPY2', r: 'ROT' };
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (map[k] && G.ops.indexOf(map[k]) !== -1) {
      ev.preventDefault();
      insertOp(map[k]);
    } else if (ev.key === 'Backspace' || ev.key === 'z') {
      ev.preventDefault();
      undo();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      stepBy(-1);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      stepBy(1);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      runAll();
    }
  });
})();
