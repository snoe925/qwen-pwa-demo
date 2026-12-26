/* ==========================================================================
   CRYPTBLADE — top-down dungeon battler (single file, canvas 2D, no deps)
   --------------------------------------------------------------------------
   READ THIS FIRST, FUTURE MODEL / HUMAN:

   1) THE CANVAS IS THE WHOLE SCREEN.
      #cryptblade-overlay is fixed inset:0 and #cryptblade-canvas fills it.
      There is deliberately NO padded .game-shell around it (that was the old
      "junk landscape rendering" bug: a 960px column + HUD row shrank the canvas
      in landscape and forced zoom < 1, which blurs on Retina). If you add UI,
      overlay it with DOM (see .cryptblade-top) or draw in screen space; never
      shrink or letterbox the canvas.

   2) TWO COORDINATE SPACES.
      - World space: 1 tile = TILE (32) px. Rooms, enemies, player live here.
        Room R covers [(R.x*T, R.y*T) .. ((R.x+R.w)*T, (R.y+R.h)*T)]; the outer
        ring of tiles is wall, the interior is (R.w-2)x(R.h-2) tiles.
      - Screen/CSS space: 0..view.w, 0..view.h (canvas CSS px; the backing store
        is multiplied by view.dpr so nothing is blurry on phones).
      Projection:  screen = (world - cam) * view.zoom + (view.cx, view.cy)
      The camera is CENTERED ON THE CURRENT ROOM (not on the player) so the
      room never jitters and controls in the corners stay off the action.
      view.zoom is fitted to the usable rectangle (below the HUD, above the
      thumb band in portrait) — see resize(). The room always fits in it, so
      zoom lands around 1.2–2.0 on phones and the art stays crisp.

   3) CONTROLS (mobile-first, NO tank turning).
      - Left half of the screen = floating virtual joystick (touch anywhere on
        the left; analog speed). The player moves freely in any direction.
      - Right half = attack. Tap or hold anywhere to slash; the slash auto-aims
        at the nearest enemy in reach (see aimForSlash). The glowing ring is
        only a visual hint; the whole right half is the hit target.
      - DASH circle (right, inner) triggers a dash with i-frames. Dash direction
        = move direction if pushing the stick, else facing.
      - Keyboard: WASD/arrows move, Space/J slash, Shift/K dash, P pause,
        M mute, Esc pause/close. Mouse: move to aim, hold left button to slash.
      Touch UI is drawn in screen space in drawTouchControls(); input handling
      is in the pointer/keyboard listeners near the bottom of this file.

   4) GAME FLOW.
      title -> playing -> (room cleared -> relic modal -> playing) ... ->
      stairs room: walk onto the portal -> next floor; boss floor (every 3rd
      floor): kill boss -> relic modal -> next floor (or Victory after floor 9).
      HP <= 0 -> end screen. mode is one of: idle|title|playing|relic|paused|end.
      Only mode === 'playing' runs update(); draw() always runs while open.

   5) PITFALLS FOR THE NEXT MODEL (learned the hard way):
      - Never let input stick: every pointerup/cancel, blur, pause, relic and
        close must call resetInputState().
      - Walls, doors, corridor sides and pillars all live in `solids` (world
        rects, rebuilt by rebuildGeometry() whenever a door locks/unlocks).
        collideCircle() pushes entities out of every rect in `solids`, so that
        single array is the only collision source of truth. Add new blockers
        inside rebuildGeometry(), never ad hoc in movement code.
      - Enemy positions are clamped to the room interior each frame and pushed
        out of `solids` via collideCircle.
      - updateHUD() is diffed (hudCache) so we do not touch the DOM every frame.
      - Every element lookup happens once at init — IDs must match index.html.
   ========================================================================== */
(function () {
  'use strict';

  var TILE = 32;
  var TOTAL_FLOORS = 9;
  var DASH_SPEED = 660;
  var SLASH_VISUAL = 0.2;
  var ENGAGE_MARGIN = 30;
  var BEST_KEY = 'quicknotes.cryptblade.best.v1';
  var MUTE_KEY = 'quicknotes.cryptblade.muted.v1';
  var PI2 = Math.PI * 2;

  // ---------------------------------------------------------------------------
  // Audio: tiny WebAudio synth. Created lazily inside a user gesture (iOS
  // requires that). Master gain 0.35; mute is persisted to localStorage.
  // ---------------------------------------------------------------------------
  var AudioSys = {
    ctx: null,
    master: null,
    muted: false,
    ensure: function () {
      if (this.ctx) return this.ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.35;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        this.ctx = null;
      }
      return this.ctx;
    },
    unlock: function () {
      var ctx = this.ensure();
      if (ctx && ctx.state === 'suspended') {
        try { ctx.resume(); } catch (err) {}
      }
    },
    toggleMute: function () {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.35;
      try { localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch (err) {}
      return this.muted;
    },
    tone: function (freq, dur, type, vol, slideTo) {
      if (this.muted) return;
      var ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (err) {} }
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol || 0.3, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    },
    noise: function (dur, vol, filterFreq) {
      if (this.muted) return;
      var ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (err) {} }
      var now = ctx.currentTime;
      var bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq || 1200;
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(vol || 0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now);
    },
    slash: function () { this.noise(0.12, 0.25, 3000); this.tone(700, 0.08, 'sawtooth', 0.12, 200); },
    hit: function () { this.tone(180, 0.12, 'square', 0.3, 60); this.noise(0.08, 0.2, 800); },
    dash: function () { this.noise(0.18, 0.2, 2500); this.tone(300, 0.15, 'sine', 0.15, 900); },
    unlock: function () {
      this.tone(440, 0.1, 'triangle', 0.25);
      var self = this;
      setTimeout(function () { self.tone(660, 0.12, 'triangle', 0.25); }, 90);
      setTimeout(function () { self.tone(880, 0.2, 'triangle', 0.25); }, 180);
    },
    pickup: function () {
      this.tone(880, 0.08, 'sine', 0.2);
      var self = this;
      setTimeout(function () { self.tone(1320, 0.12, 'sine', 0.2); }, 70);
    },
    bossRoar: function () { this.tone(90, 0.7, 'sawtooth', 0.4, 40); this.noise(0.6, 0.3, 500); },
    doorLock: function () { this.tone(120, 0.16, 'square', 0.22, 60); this.noise(0.14, 0.2, 450); },
    hurt: function () { this.tone(220, 0.2, 'square', 0.3, 80); this.noise(0.15, 0.25, 600); }
  };

  // ---------------------------------------------------------------------------
  // Small math helpers
  // ---------------------------------------------------------------------------
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function angleDiff(a, b) {
    var d = (a - b) % PI2;
    if (d > Math.PI) d -= PI2;
    if (d < -Math.PI) d += PI2;
    return d;
  }
  function hash2(x, y) {
    var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function opposite(s) {
    return s === 'N' ? 'S' : (s === 'S' ? 'N' : (s === 'E' ? 'W' : 'E'));
  }

  // ---------------------------------------------------------------------------
  // Relics: applied to the player object (p) when chosen. They can repeat and
  // stack for the whole run; each card shows icon / name / desc.
  // ---------------------------------------------------------------------------
  var RELICS = [
    { id: 'heavyBlade', name: 'Heavy Blade', desc: '+30% slash damage', icon: '\u2694', apply: function (p) { p.damage = Math.round(p.damage * 1.3); } },
    { id: 'wideArc', name: 'Wide Arc', desc: '+40° slash arc', icon: '\u25D3', apply: function (p) { p.slashArc = Math.min(240, p.slashArc + 40); } },
    { id: 'longReach', name: 'Long Reach', desc: '+14 slash range', icon: '\u2794', apply: function (p) { p.slashRange += 14; } },
    { id: 'swiftDash', name: 'Swift Dash', desc: '-35% dash cooldown', icon: '\u27A4', apply: function (p) { p.dashCooldown = Math.max(0.25, p.dashCooldown * 0.65); } },
    { id: 'swiftStrikes', name: 'Swift Strikes', desc: '-22% slash cooldown', icon: '\u26A1', apply: function (p) { p.slashCdMax = Math.max(0.16, p.slashCdMax * 0.78); } },
    { id: 'bloodThirst', name: 'Blood Thirst', desc: 'Heal 3 HP per slash hit', icon: '\u2665', apply: function (p) { p.lifesteal = (p.lifesteal || 0) + 3; } },
    { id: 'stoneHeart', name: 'Stone Heart', desc: '+30 max HP and heal 30', icon: '\u25C6', apply: function (p) { p.maxHp += 30; p.hp = Math.min(p.maxHp, p.hp + 30); } },
    { id: 'windBoots', name: 'Wind Boots', desc: '+20% move speed', icon: '\u224B', apply: function (p) { p.moveSpeed = Math.round(p.moveSpeed * 1.2); } }
  ];

  // ---------------------------------------------------------------------------
  // Floor generation
  // 5 rooms in a chain: start -> combat -> combat -> combat -> stairs|boss.
  // Rooms are w x h tiles (odd sizes). The chain steps East then South with a
  // 2-tile gap corridor. Rooms are CENTER-ALIGNED across each connection so
  // their 2-tile door openings line up exactly (boss rooms are 11 wide vs 9).
  // `specs` holds enemy templates; actual enemies spawn when the room engages
  // (spawnRoomEnemies). Bosses on floors 3, 6, 9; difficulty scales with floor.
  // Combat rooms on later floors may contain 1x1 stone pillars (solids + art).
  // ---------------------------------------------------------------------------
  function makeRoom(id, x, y, w, h, type) {
    return { id: id, x: x, y: y, w: w, h: h, type: type, doors: {}, cleared: false, visited: false, pillars: [], specs: [] };
  }

  function generateFloor(floorNum) {
    var isBossFloor = floorNum % 3 === 0;
    var rooms = [];
    var start = makeRoom(0, 0, 0, 9, 7, 'start');
    rooms.push(start);

    var types = ['combat', 'combat', 'combat', isBossFloor ? 'boss' : 'stairs'];
    var dirs = ['E', 'S', 'E', 'S'];
    var prev = start;
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var w = type === 'boss' ? 11 : 9;
      var h = 7;
      var room = makeRoom(i + 1, 0, 0, w, h, type);
      var d = dirs[i % dirs.length];
      if (d === 'E') {
        room.x = prev.x + prev.w + 2;
        room.y = prev.y + (prev.h - h) / 2;
        prev.doors.E = true;
        room.doors.W = true;
      } else {
        room.y = prev.y + prev.h + 2;
        room.x = prev.x + (prev.w - w) / 2;
        prev.doors.S = true;
        room.doors.N = true;
      }
      rooms.push(room);
      prev = room;
    }

    rooms.forEach(function (r) {
      if (r.type === 'combat') {
        // Pillars: 0 = none, 1 = two diagonal, 2 = four corners. Deterministic
        // per floor/room so the layout is consistent if you reopen the page.
        var pat = (floorNum * 5 + r.id * 3) % 3;
        if (floorNum >= 2 && pat === 1) {
          r.pillars.push({ tx: r.x + 2, ty: r.y + 2 });
          r.pillars.push({ tx: r.x + r.w - 3, ty: r.y + r.h - 3 });
        } else if (floorNum >= 3 && pat === 2) {
          r.pillars.push({ tx: r.x + 2, ty: r.y + 2 });
          r.pillars.push({ tx: r.x + r.w - 3, ty: r.y + 2 });
          r.pillars.push({ tx: r.x + 2, ty: r.y + r.h - 3 });
          r.pillars.push({ tx: r.x + r.w - 3, ty: r.y + r.h - 3 });
        }

        var count = Math.min(5, 2 + Math.floor(floorNum / 2));
        for (var k = 0; k < count; k++) {
          var isArcher = floorNum >= 3 && ((k + r.id + floorNum) % 3 === 0);
          var kind = isArcher ? 'archer' : 'slime';
          r.specs.push({
            kind: kind,
            tx: r.x + 1.4 + Math.random() * (r.w - 2.8),
            ty: r.y + 1.4 + Math.random() * (r.h - 2.8)
          });
        }
      } else if (r.type === 'boss') {
        r.specs.push({ kind: 'boss', tx: r.x + r.w / 2, ty: r.y + 2.0, isBoss: true });
      }
    });

    var bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    rooms.forEach(function (r) {
      bounds.x0 = Math.min(bounds.x0, r.x * TILE);
      bounds.y0 = Math.min(bounds.y0, r.y * TILE);
      bounds.x1 = Math.max(bounds.x1, (r.x + r.w) * TILE);
      bounds.y1 = Math.max(bounds.y1, (r.y + r.h) * TILE);
    });

    return { floorNum: floorNum, isBossFloor: isBossFloor, rooms: rooms, tile: TILE, bounds: bounds };
  }

  // ---------------------------------------------------------------------------
  // Collision geometry
  // `solids` = list of world-space rects the player/enemies cannot enter:
  //   room wall segments (with 2-tile door gaps), corridor side walls,
  //   locked door plugs, and pillars.
  // Rebuilt by rebuildGeometry() whenever doors change state.
  // NOTE for next model: there is no free-space list; collideCircle() pushes
  // circles out of every solid rect. If you add a new blocker, add it HERE.
  // ---------------------------------------------------------------------------
  function sideNeighbor(room, s) {
    for (var i = 0; i < world.rooms.length; i++) {
      var o = world.rooms[i];
      if (o === room) continue;
      var sameYCenter = Math.abs((o.y + o.h / 2) - (room.y + room.h / 2)) < 0.01;
      var sameXCenter = Math.abs((o.x + o.w / 2) - (room.x + room.w / 2)) < 0.01;
      if (s === 'E' && sameYCenter && Math.abs(o.x - (room.x + room.w + 2)) < 0.01) return o;
      if (s === 'W' && sameYCenter && Math.abs((o.x + o.w + 2) - room.x) < 0.01) return o;
      if (s === 'S' && sameXCenter && Math.abs(o.y - (room.y + room.h + 2)) < 0.01) return o;
      if (s === 'N' && sameXCenter && Math.abs((o.y + o.h + 2) - room.y) < 0.01) return o;
    }
    return null;
  }

  function rebuildGeometry() {
    solids = [];
    if (!world) return;
    var T = world.tile;
    world.rooms.forEach(function (R) {
      var left = R.x * T, top = R.y * T;
      var right = (R.x + R.w) * T, bottom = (R.y + R.h) * T;

      ['N', 'S', 'E', 'W'].forEach(function (s) {
        var hasDoor = !!R.doors[s];
        if (s === 'N' || s === 'S') {
          var gy0 = (R.x + R.w / 2 - 1) * T;
          var gy1 = (R.x + R.w / 2 + 1) * T;
          var wy = s === 'N' ? top : bottom - T;
          if (hasDoor) {
            solids.push({ x: left, y: wy, w: gy0 - left, h: T, kind: 'wall' });
            solids.push({ x: gy1, y: wy, w: right - gy1, h: T, kind: 'wall' });
          } else {
            solids.push({ x: left, y: wy, w: right - left, h: T, kind: 'wall' });
          }
        } else {
          var gx0 = (R.y + R.h / 2 - 1) * T;
          var gx1 = (R.y + R.h / 2 + 1) * T;
          var wx = s === 'W' ? left : right - T;
          if (hasDoor) {
            solids.push({ x: wx, y: top, w: T, h: gx0 - top, kind: 'wall' });
            solids.push({ x: wx, y: gx1, w: T, h: bottom - gx1, kind: 'wall' });
          } else {
            solids.push({ x: wx, y: top, w: T, h: bottom - top, kind: 'wall' });
          }
        }
      });

      // Pillars (1x1 tile blockers in combat rooms)
      R.pillars.forEach(function (pl) {
        solids.push({ x: pl.tx * T, y: pl.ty * T, w: T, h: T, kind: 'pillar' });
      });

      // Locked door plugs: a full 2-tile slab across the gap so the player
      // cannot leave a room mid-fight.
      ['N', 'S', 'E', 'W'].forEach(function (s) {
        if (R.doors[s] !== 'locked') return;
        if (s === 'N' || s === 'S') {
          var gy = s === 'N' ? top : bottom - T;
          solids.push({ x: (R.x + R.w / 2 - 1) * T, y: gy, w: 2 * T, h: T, kind: 'door' });
        } else {
          var gx = s === 'W' ? left : right - T;
          solids.push({ x: gx, y: (R.y + R.h / 2 - 1) * T, w: T, h: 2 * T, kind: 'door' });
        }
      });
    });

    // Corridor side walls between adjacent rooms.
    world.rooms.forEach(function (R) {
      ['E', 'S'].forEach(function (s) {
        if (!R.doors[s]) return;
        var n = sideNeighbor(R, s);
        if (!n) return;
        if (s === 'E') {
          var y0 = (R.y + R.h / 2 - 1) * T, y1 = (R.y + R.h / 2 + 1) * T;
          var x0 = (R.x + R.w) * T, x1 = n.x * T;
          solids.push({ x: x0, y: y0 - T, w: x1 - x0, h: T, kind: 'wall' });
          solids.push({ x: x0, y: y1, w: x1 - x0, h: T, kind: 'wall' });
        } else {
          var x2 = (R.x + R.w / 2 - 1) * T, x3 = (R.x + R.w / 2 + 1) * T;
          var y2 = (R.y + R.h) * T, y3 = n.y * T;
          solids.push({ x: x2 - T, y: y2, w: T, h: y3 - y2, kind: 'wall' });
          solids.push({ x: x3, y: y2, w: T, h: y3 - y2, kind: 'wall' });
        }
      });
    });

    // Safety fence: thin strips just outside the world bounds so nothing can
    // leak out past the first/last room (corridors otherwise end in the void).
    if (world.bounds) {
      var b = world.bounds, F = T * 2;
      solids.push({ x: b.x0 - F, y: b.y0 - F, w: b.x1 - b.x0 + F * 2, h: F, kind: 'wall' });
      solids.push({ x: b.x0 - F, y: b.y1, w: b.x1 - b.x0 + F * 2, h: F, kind: 'wall' });
      solids.push({ x: b.x0 - F, y: b.y0, w: F, h: b.y1 - b.y0, kind: 'wall' });
      solids.push({ x: b.x1, y: b.y0, w: F, h: b.y1 - b.y0, kind: 'wall' });
    }
  }

  // Push a circle (pos = {x,y}, radius r) out of every solid rect it overlaps.
  // Mutates pos. Two passes settle corners. Also clamps to world bounds.
  function collideCircle(pos, r) {
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < solids.length; i++) {
        var s = solids[i];
        if (pos.x + r <= s.x || pos.x - r >= s.x + s.w || pos.y + r <= s.y || pos.y - r >= s.y + s.h) continue;
        var cx = clamp(pos.x, s.x, s.x + s.w);
        var cy = clamp(pos.y, s.y, s.y + s.h);
        var dx = pos.x - cx, dy = pos.y - cy;
        var d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 0.0001) {
          var d = Math.sqrt(d2);
          var push = r - d;
          pos.x += (dx / d) * push;
          pos.y += (dy / d) * push;
        } else {
          // Center is inside the rect: push out through the nearest face.
          var l = pos.x - s.x, rr = s.x + s.w - pos.x;
          var t = pos.y - s.y, bb = s.y + s.h - pos.y;
          var m = Math.min(l, rr, t, bb);
          if (m === l) pos.x = s.x - r;
          else if (m === rr) pos.x = s.x + s.w + r;
          else if (m === t) pos.y = s.y - r;
          else pos.y = s.y + s.h + r;
        }
      }
    }
    if (world) {
      var b = world.bounds;
      pos.x = clamp(pos.x, b.x0 + r, b.x1 - r);
      pos.y = clamp(pos.y, b.y0 + r, b.y1 - r);
    }
  }

  function setDoors(room, val) {
    ['N', 'S', 'E', 'W'].forEach(function (s) {
      if (!room.doors[s]) return;
      room.doors[s] = val;
      var n = sideNeighbor(room, s);
      if (n && n.doors[opposite(s)]) n.doors[opposite(s)] = val;
    });
    rebuildGeometry();
  }

  function roomAt(x, y) {
    var T = world.tile;
    for (var i = 0; i < world.rooms.length; i++) {
      var R = world.rooms[i];
      if (x >= R.x * T && x <= (R.x + R.w) * T && y >= R.y * T && y <= (R.y + R.h) * T) return R;
    }
    return null;
  }

  // Clamp a point into a room's interior (inside the wall ring, by `pad`).
  function clampToRoomInterior(R, x, y, pad) {
    var T = world.tile;
    return {
      x: clamp(x, (R.x + 1) * T + pad, (R.x + R.w - 1) * T - pad),
      y: clamp(y, (R.y + 1) * T + pad, (R.y + R.h - 1) * T - pad)
    };
  }

  // ---------------------------------------------------------------------------
  // Player & enemy factories
  // ---------------------------------------------------------------------------
  function createPlayer(x, y) {
    return {
      x: x, y: y, vx: 0, vy: 0, r: 11,
      hp: 100, maxHp: 100,
      moveSpeed: 172, damage: 26,
      slashArc: 105, slashRange: 64, slashCdMax: 0.34,
      slashCd: 0, slashTimer: 0, slashAngle: 0, facing: 0,
      dashCooldown: 1.25, dashCd: 0, dashTimer: 0, dashDirX: 1, dashDirY: 0,
      invuln: 0, lifesteal: 0,
      gold: 0, kills: 0,
      afterimages: [],
      hitFlash: 0
    };
  }

  function spawnRoomEnemies(room, floorNum) {
    var list = [];
    (room.specs || []).forEach(function (sp) {
      var T = world.tile;
      var pos = clampToRoomInterior(room, sp.tx * T, sp.ty * T, 18);
      var kind = sp.kind;
      var hp, dmg, spd, r;
      if (kind === 'boss') {
        hp = 190 + floorNum * 55; dmg = 15 + floorNum * 3; spd = 44 + floorNum * 2; r = 22;
      } else if (kind === 'archer') {
        hp = 20 + floorNum * 6; dmg = 7 + floorNum * 1.5; spd = 52 + floorNum * 3; r = 11;
      } else {
        hp = 26 + floorNum * 7; dmg = 8 + floorNum * 1.5; spd = 60 + floorNum * 4; r = 12;
      }
      // Push the spawn out of pillars and away from the player so nobody gets
      // hit on the first frame of a room.
      var anchor = { x: pos.x, y: pos.y };
      collideCircle(anchor, r + 2);
      if (state && state.player) {
        var ddx = anchor.x - state.player.x, ddy = anchor.y - state.player.y;
        var dd = Math.sqrt(ddx * ddx + ddy * ddy);
        if (dd < 64) {
          var away = dd > 0.01 ? { x: ddx / dd, y: ddy / dd } : { x: 1, y: 0 };
          anchor.x += away.x * (64 - dd);
          anchor.y += away.y * (64 - dd);
          collideCircle(anchor, r + 2);
        }
      }
      list.push({
        kind: kind,
        isBoss: kind === 'boss',
        x: anchor.x, y: anchor.y,
        vx: 0, vy: 0,
        r: r,
        hp: hp, maxHp: hp,
        damage: dmg,
        speed: spd,
        state: 'idle',        // idle | telegraph | lunge | recover | sweep
        timer: 0,
        attackTimer: rand(0.9, 1.7),
        hopTimer: rand(0.5, 1.0),
        aimAngle: 0,
        sweepAngle: 0,
        sweepArc: 100,
        sweepRange: 118,
        radialTelegraph: false,
        toggle: 0,
        lungeDirX: 0, lungeDirY: 0,
        flash: 0,
        wob: rand(0, 10)
      });
    });
    return list;
  }

  function spawnBurst(x, y, color, n, speedScale) {
    var sc = speedScale || 1;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * PI2;
      var sp = (40 + Math.random() * 150) * sc;
      state.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.28 + Math.random() * 0.32,
        maxLife: 0.6,
        color: color,
        size: 1.6 + Math.random() * 2.4
      });
    }
  }

  function addNumber(x, y, text, color, size) {
    state.numbers.push({
      x: x, y: y, text: text, color: color || '#ffd24a',
      size: size || 14, vy: -44,
      life: 0.75, maxLife: 0.75
    });
  }

  function fireArrow(e) {
    var a = e.aimAngle;
    state.projectiles.push({
      x: e.x + Math.cos(a) * (e.r + 4), y: e.y + Math.sin(a) * (e.r + 4),
      vx: Math.cos(a) * 340, vy: Math.sin(a) * 340,
      r: 4, damage: e.damage, kind: 'arrow', life: 2.6
    });
  }

  function fireRadial(e) {
    var n = e.isBoss ? 12 : 8;
    for (var j = 0; j < n; j++) {
      var a = (PI2 * j) / n + rand(-0.06, 0.06);
      state.projectiles.push({
        x: e.x + Math.cos(a) * (e.r + 4), y: e.y + Math.sin(a) * (e.r + 4),
        vx: Math.cos(a) * (e.isBoss ? 205 : 180), vy: Math.sin(a) * (e.isBoss ? 205 : 180),
        r: 5, damage: e.damage * 0.8, kind: 'bone', life: 3
      });
    }
  }

  function hurtPlayer(amount) {
    var p = state.player;
    if (!p || p.invuln > 0 || p.dashTimer > 0) return;
    p.hp -= amount;
    p.invuln = 0.75;
    p.hitFlash = 0.25;
    state.shake = Math.max(state.shake, 6);
    AudioSys.hurt();
    spawnBurst(p.x, p.y, '#e25555', 9);
    if (p.hp <= 0) {
      p.hp = 0;
      showEnd(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Enemy AI + projectiles
  // Behaviors:
  //  slime  : hops toward player; at close range telegraphs a lunge.
  //  archer : keeps 150-250 px away; telegraphs aim line then fires an arrow.
  //  warden : slow chaser; alternates sweep arc (telegraph -> sweep) and
  //           radial bone burst (telegraph -> fire).
  //  boss   : same as warden, larger, faster projectiles, 12-bone bursts.
  // Telegraphs are the red/green shapes drawn in drawEnemy() — always keep
  // telegraph time long enough (>= 0.45s) to read on a phone.
  // ---------------------------------------------------------------------------
  function updateEnemies(dt) {
    var p = state.player;
    var room = state.room;

    for (var i = state.enemies.length - 1; i >= 0; i--) {
      var e = state.enemies[i];
      e.flash = Math.max(0, e.flash - dt);
      var dx = p.x - e.x, dy = p.y - e.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
      var ang = Math.atan2(dy, dx);

      if (e.state === 'idle') {
        e.attackTimer -= dt;
        if (e.kind === 'slime') {
          e.hopTimer -= dt;
          if (e.hopTimer <= 0) {
            if (dist < 130) {
              e.state = 'telegraph';
              e.timer = 0.42;
              e.lungeDirX = dx / dist;
              e.lungeDirY = dy / dist;
            } else {
              e.hopTimer = rand(0.5, 0.9);
            }
          } else {
            e.x += (dx / dist) * e.speed * dt;
            e.y += (dy / dist) * e.speed * dt;
          }
        } else if (e.kind === 'archer') {
          if (dist < 150) {
            e.x -= (dx / dist) * e.speed * dt;
            e.y -= (dy / dist) * e.speed * dt;
          } else if (dist > 250) {
            e.x += (dx / dist) * e.speed * dt;
            e.y += (dy / dist) * e.speed * dt;
          } else {
            e.x += Math.cos(ang + Math.PI / 2) * e.speed * 0.45 * dt;
            e.y += Math.sin(ang + Math.PI / 2) * e.speed * 0.45 * dt;
          }
          if (e.attackTimer <= 0) {
            e.state = 'telegraph';
            e.timer = 0.62;
            e.aimAngle = ang;
          }
        } else {
          // warden / boss
          var chase = e.isBoss ? 0.72 : 1;
          e.x += (dx / dist) * e.speed * chase * dt;
          e.y += (dy / dist) * e.speed * chase * dt;
          if (e.attackTimer <= 0) {
            e.state = 'telegraph';
            e.toggle = (e.toggle + 1) % 2;
            if (e.toggle === 0) {
              e.timer = 0.72;
              e.sweepAngle = ang;
              e.radialTelegraph = false;
            } else {
              e.timer = 0.62;
              e.radialTelegraph = true;
            }
          }
        }
      } else if (e.state === 'telegraph') {
        e.timer -= dt;
        if (e.kind === 'archer' || e.isBoss) e.aimAngle = ang; // track until commit
        if (e.kind === 'warden' && !e.isBoss && e.timer <= 0.25) e.sweepAngle = ang;
        if (e.timer <= 0) {
          if (e.kind === 'slime') {
            e.state = 'lunge';
            e.timer = 0.26;
          } else if (e.kind === 'archer') {
            fireArrow(e);
            e.state = 'recover';
            e.timer = 0.5;
          } else if (e.radialTelegraph) {
            fireRadial(e);
            e.state = 'recover';
            e.timer = 0.75;
          } else {
            e.state = 'sweep';
            e.timer = 0.26;
            // Sweep hits once if the player is inside the arc at trigger time.
            var pd = Math.atan2(p.y - e.y, p.x - e.x);
            if (Math.abs(angleDiff(pd, e.sweepAngle)) < (e.sweepArc * Math.PI / 180) / 2 &&
                dist < e.sweepRange + p.r) {
              hurtPlayer(e.damage);
            }
          }
        }
      } else if (e.state === 'lunge') {
        e.timer -= dt;
        e.x += e.lungeDirX * e.speed * 3.1 * dt;
        e.y += e.lungeDirY * e.speed * 3.1 * dt;
        if (e.timer <= 0) {
          e.state = 'idle';
          e.hopTimer = rand(0.7, 1.2);
        }
      } else if (e.state === 'sweep') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.state = 'idle';
          e.attackTimer = rand(1.7, 2.5);
        }
      } else if (e.state === 'recover') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.state = 'idle';
          if (e.kind === 'archer') e.attackTimer = rand(1.6, 2.4);
          else if (e.isBoss) e.attackTimer = rand(1.4, 2.0);
          else if (e.kind === 'warden') e.attackTimer = rand(1.9, 2.7);
          else e.attackTimer = rand(0.8, 1.3);
        }
      }

      // Keep enemies inside the engaged room's interior and out of solids.
      if (room) {
        var c = clampToRoomInterior(room, e.x, e.y, e.r + 2);
        e.x = c.x; e.y = c.y;
      }
      collideCircle(e, e.r);

      // Contact damage — recompute the distance AFTER movement/collision so the
      // hit test matches where the sprite is actually drawn this frame.
      var cdx = p.x - e.x, cdy = p.y - e.y;
      var cdist = Math.sqrt(cdx * cdx + cdy * cdy);
      if (cdist < e.r + p.r && p.invuln <= 0) {
        hurtPlayer(e.damage * 0.7);
      }
    }

    // Projectiles
    for (var j = state.projectiles.length - 1; j >= 0; j--) {
      var pr = state.projectiles[j];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      var hit = false;
      for (var s = 0; s < solids.length; s++) {
        var sd = solids[s];
        if (pr.x > sd.x && pr.x < sd.x + sd.w && pr.y > sd.y && pr.y < sd.y + sd.h) { hit = true; break; }
      }
      if (!hit && pr.life > 0) {
        var pdx = pr.x - p.x, pdy = pr.y - p.y;
        if (pdx * pdx + pdy * pdy < (pr.r + p.r) * (pr.r + p.r)) {
          hurtPlayer(pr.damage);
          hit = true;
        }
      }
      if (hit || pr.life <= 0) {
        if (hit) spawnBurst(pr.x, pr.y, '#d8c8a0', 4, 0.6);
        state.projectiles.splice(j, 1);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering — world space
  // All of these draw in WORLD coordinates; the caller has already applied
  // view transform (translate view.cx,view.cy / scale zoom / translate -cam).
  // Therefore 1 unit here == 1 world px == 1/32 tile. Never read view.w here.
  // drawRoom() paints floor+tiles+doors+portal and is cheap because each tile is
  // a single fillRect. Keep it that way: phones cannot afford per-pixel work.
  // ---------------------------------------------------------------------------
  // Dark stone-brick pattern used to fill the void around rooms. Built once
  // from a small offscreen canvas; repeated in world space behind the rooms.
  var bgPattern = null;
  function ensureBgPattern() {
    if (bgPattern) return bgPattern;
    try {
      var c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      var g = c.getContext('2d');
      g.fillStyle = '#0b0c17';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#0e1020';
      g.fillRect(2, 2, 60, 60);
      g.strokeStyle = '#060711';
      g.lineWidth = 2;
      g.strokeRect(1, 1, 62, 62);
      g.beginPath();
      g.moveTo(32, 2); g.lineTo(32, 62);
      g.moveTo(2, 32); g.lineTo(62, 32);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.025)';
      g.fillRect(3, 3, 26, 2);
      g.fillRect(35, 35, 26, 2);
      bgPattern = ctx.createPattern(c, 'repeat');
    } catch (err) {
      bgPattern = null;
    }
    return bgPattern;
  }

  function drawRoom(ctx, R, time) {
    var T = world.tile;
    var left = R.x * T, top = R.y * T;
    var w = R.w * T, h = R.h * T;
    var lit = R === displayRoom;
    var engaged = R.id === engagedRoomId;

    // Corridors out of this room (the 2x2-tile gap between two rooms) are drawn
    // as part of the room that owns them, so they always join seamlessly.
    ['E', 'S'].forEach(function (side) {
      if (!R.doors[side]) return;
      var n = sideNeighbor(R, side);
      if (!n) return;
      ctx.fillStyle = '#22222f';
      if (side === 'E') {
        var gy0 = (R.y + R.h / 2 - 1) * T;
        ctx.fillRect(left + w, gy0, (n.x - (R.x + R.w)) * T, 2 * T);
      } else {
        var gx0 = (R.x + R.w / 2 - 1) * T;
        ctx.fillRect(gx0, top + h, 2 * T, (n.y - (R.y + R.h)) * T);
      }
    });

    // Floor slab + per-tile checker with deterministic cracks
    for (var ty = R.y + 1; ty < R.y + R.h - 1; ty++) {
      for (var tx = R.x + 1; tx < R.x + R.w - 1; tx++) {
        var hv = hash2(tx * 3.1, ty * 7.7);
        var base = hv < 0.5 ? 30 : 34;
        ctx.fillStyle = 'rgb(' + base + ',' + (base - 4) + ',' + (base + 8) + ')';
        ctx.fillRect(tx * T, ty * T, T, T);
        if (hv > 0.86) {
          ctx.fillStyle = 'rgba(120,140,190,0.06)';
          ctx.fillRect(tx * T + 6, ty * T + 9, T - 14, 2);
        }
      }
    }

    // Wall ring: top faces lighter, inner bevel dark
    ctx.fillStyle = '#20202e';
    ctx.fillRect(left, top, w, T);
    ctx.fillRect(left, top + h - T, w, T);
    ctx.fillRect(left, top, T, h);
    ctx.fillRect(left + w - T, top, T, h);
    ctx.strokeStyle = 'rgba(120,140,190,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(left + 1, top + 1, w - 2, h - 2);

    // Brick lines on the wall ring (cheap, adds texture)
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    for (var bx = left + T; bx < left + w; bx += T) {
      ctx.beginPath(); ctx.moveTo(bx, top); ctx.lineTo(bx, top + T); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx, top + h - T); ctx.lineTo(bx, top + h); ctx.stroke();
    }
    for (var by = top + T; by < top + h; by += T) {
      ctx.beginPath(); ctx.moveTo(left, by); ctx.lineTo(left + T, by); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(left + w - T, by); ctx.lineTo(left + w, by); ctx.stroke();
    }

    // Door frames / locked plugs
    ['N', 'S', 'E', 'W'].forEach(function (side) {
      if (!R.doors[side]) return;
      var locked = R.doors[side] === 'locked';
      // Darken/redden a closed barrier; an open doorway shows floor + gold frame
      ctx.fillStyle = locked ? '#5a1f2b' : '#242533';
      if (side === 'N' || side === 'S') {
        var gy = side === 'N' ? top : top + h - T;
        var gx = (R.x + R.w / 2 - 1) * T;
        ctx.fillRect(gx, gy, 2 * T, T);
        if (locked) {
          ctx.fillStyle = 'rgba(226,84,106,0.55)';
          for (var bi = 0; bi < 3; bi++) {
            ctx.fillRect(gx + 8 + bi * 22, gy + 2, 4, T - 4);
          }
        } else {
          ctx.strokeStyle = 'rgba(232,198,90,0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(gx + 1, gy + 1, 2 * T - 2, T - 2);
        }
      } else {
        var gx2 = side === 'W' ? left : left + w - T;
        var gy2 = (R.y + R.h / 2 - 1) * T;
        ctx.fillRect(gx2, gy2, T, 2 * T);
        if (locked) {
          ctx.fillStyle = 'rgba(226,84,106,0.55)';
          for (var bj = 0; bj < 3; bj++) {
            ctx.fillRect(gx2 + 2, gy2 + 8 + bj * 22, T - 4, 4);
          }
        } else {
          ctx.strokeStyle = 'rgba(232,198,90,0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(gx2 + 1, gy2 + 1, T - 2, 2 * T - 2);
        }
      }
      ctx.lineWidth = 1;
    });

    // Pillars
    R.pillars.forEach(function (pl) {
      var px = pl.tx * T, py = pl.ty * T;
      ctx.fillStyle = '#2b2b3d';
      ctx.fillRect(px + 2, py + 2, T - 4, T - 4);
      ctx.fillStyle = 'rgba(160,180,230,0.10)';
      ctx.fillRect(px + 2, py + 2, T - 4, 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeRect(px + 2.5, py + 2.5, T - 5, T - 5);
    });

    // Stairs portal / boss seal in the middle of the last room
    if (R.type === 'stairs' || R.type === 'boss') {
      var cx = (R.x + R.w / 2) * T;
      var cy = (R.y + R.h / 2) * T;
      var pulse = 0.55 + 0.45 * Math.sin(time * 0.003);
      var isStairs = R.type === 'stairs';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = isStairs ? 0.85 : 0.5;
      var grad = ctx.createRadialGradient(0, 0, 4, 0, 0, T * 1.6);
      grad.addColorStop(0, isStairs ? 'rgba(90,230,150,' + (0.5 * pulse) + ')' : 'rgba(230,70,90,' + (0.45 * pulse) + ')');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, T * 1.6, 0, PI2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isStairs ? '#5ae696' : '#e2546a';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, T * 0.72, 0, PI2); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, T * 1.02, 0, PI2); ctx.stroke();
      if (R.cleared) {
        ctx.fillStyle = isStairs ? '#5ae696' : '#e2546a';
        ctx.globalAlpha = 0.25 + 0.25 * pulse;
        ctx.beginPath(); ctx.arc(0, 0, T * 0.55, 0, PI2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    // Darken rooms that are not on screen to give a sense of place.
    if (!lit) {
      ctx.fillStyle = 'rgba(2,3,10,0.22)';
      ctx.fillRect(left, top, w, h);
    }
    if (engaged) {
      ctx.strokeStyle = 'rgba(226,84,106,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(left + 2, top + 2, w - 4, h - 4);
      ctx.lineWidth = 1;
    }
  }

  function drawPlayer(ctx, p, time) {
    // Slash arc (behind the body so the sword reads clearly)
    if (p.slashTimer > 0) {
      var t = p.slashTimer / SLASH_VISUAL;
      var arc = (p.slashArc * Math.PI) / 180;
      var a0 = p.slashAngle - arc / 2;
      var a1 = p.slashAngle + arc / 2;
      ctx.save();
      ctx.globalAlpha = 0.55 * t;
      var g = ctx.createRadialGradient(p.x, p.y, p.r, p.x, p.y, p.slashRange);
      g.addColorStop(0, 'rgba(255,240,190,0.15)');
      g.addColorStop(1, 'rgba(255,232,150,0.85)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, p.slashRange, a0, a1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,250,220,' + (0.9 * t) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.slashRange - 2, a0, a1);
      ctx.stroke();
      ctx.restore();
    }

    // Dash afterimages
    p.afterimages.forEach(function (a) {
      var alpha = (a.life / a.maxLife) * 0.35;
      ctx.fillStyle = 'rgba(126,200,255,' + alpha + ')';
      ctx.beginPath(); ctx.arc(a.x, a.y, p.r, 0, PI2); ctx.fill();
    });

    // Body
    ctx.save();
    ctx.translate(p.x, p.y);
    // Soft shadow so the sprite separates from the floor
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, p.r * 0.75, p.r * 0.9, p.r * 0.4, 0, 0, PI2); ctx.fill();

    var flick = p.invuln > 0 && Math.floor(time / 70) % 2 === 0;
    ctx.globalAlpha = flick ? 0.45 : 1;
    ctx.fillStyle = p.hitFlash > 0 ? '#ff8080' : '#4a6aa8';
    ctx.beginPath(); ctx.arc(0, 0, p.r, 0, PI2); ctx.fill();
    ctx.fillStyle = p.hitFlash > 0 ? '#ffb0b0' : '#6f92d8';
    ctx.beginPath(); ctx.arc(0, -2, p.r * 0.66, 0, PI2); ctx.fill();
    // hood / eyes
    ctx.fillStyle = '#dbe6ff';
    ctx.beginPath(); ctx.arc(-3.4, -2.5, 1.7, 0, PI2); ctx.fill();
    ctx.beginPath(); ctx.arc(3.4, -2.5, 1.7, 0, PI2); ctx.fill();
    ctx.globalAlpha = 1;

    // Blade: points along facing, swung to slashAngle while slashing
    ctx.rotate(p.slashTimer > 0 ? p.slashAngle : p.facing);
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(p.r - 3, -2.5, 6, 5);
    var bladeGrad = ctx.createLinearGradient(p.r, -2, p.r + 26, 2);
    bladeGrad.addColorStop(0, '#cfd8e8');
    bladeGrad.addColorStop(1, '#f3f8ff');
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.moveTo(p.r + 2, -3);
    ctx.lineTo(p.r + 26, -1);
    ctx.lineTo(p.r + 28, 0);
    ctx.lineTo(p.r + 26, 2);
    ctx.lineTo(p.r + 2, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawEnemy(ctx, e, time) {
    // Telegraphs first: they must be readable under the sprite.
    if (e.state === 'telegraph') {
      if (e.kind === 'archer') {
        ctx.strokeStyle = 'rgba(255,90,90,0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 7]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 640, e.y + Math.sin(e.aimAngle) * 640);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (e.kind === 'slime') {
        ctx.fillStyle = 'rgba(120,255,150,0.16)';
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(Math.atan2(e.lungeDirY, e.lungeDirX));
        ctx.fillRect(0, -e.r, e.r * 3.2, e.r * 2);
        ctx.restore();
      } else if (!e.radialTelegraph) {
        var arc = (e.sweepArc * Math.PI) / 180;
        var pulse = 0.16 + 0.12 * Math.sin(time * 0.02);
        ctx.fillStyle = 'rgba(255,70,70,' + pulse + ')';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, e.sweepRange, e.sweepAngle - arc / 2, e.sweepAngle + arc / 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,120,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.sweepRange, e.sweepAngle - arc / 2, e.sweepAngle + arc / 2);
        ctx.stroke();
      } else {
        var rp = 0.5 + 0.5 * Math.sin(time * 0.03);
        ctx.strokeStyle = 'rgba(255,120,120,' + (0.35 + 0.4 * rp) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 8, 0, PI2); ctx.stroke();
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 18, 0, PI2); ctx.stroke();
      }
      ctx.lineWidth = 1;
    }

    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, e.r * 0.7, e.r * 0.9, e.r * 0.38, 0, 0, PI2); ctx.fill();

    var flash = e.flash > 0;
    if (e.kind === 'slime') {
      var squish = e.state === 'telegraph' ? 1.2 : (e.state === 'lunge' ? 0.85 : 1);
      ctx.fillStyle = flash ? '#ffffff' : '#4fae5a';
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r * 1.05 * squish, (e.r * 0.95) / squish, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#6fd27a';
      ctx.beginPath();
      ctx.ellipse(-e.r * 0.25, -e.r * 0.28, e.r * 0.42, e.r * 0.34, 0, 0, PI2);
      ctx.fill();
      ctx.fillStyle = '#0d2a12';
      ctx.beginPath(); ctx.arc(-e.r * 0.3, 0, 1.9, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.3, 0, 1.9, 0, PI2); ctx.fill();
    } else if (e.kind === 'archer') {
      ctx.fillStyle = flash ? '#ffffff' : '#cfc6b0';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5e5440'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.stroke();
      ctx.save();
      ctx.rotate(e.aimAngle);
      ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.r * 0.5, 0, e.r * 0.85, -1.15, 1.15); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#e2d6b8';
      ctx.beginPath(); ctx.moveTo(e.r * 0.5 + Math.cos(-1.15) * e.r * 0.85, Math.sin(-1.15) * e.r * 0.85);
      ctx.lineTo(e.r * 0.5 + Math.cos(1.15) * e.r * 0.85, Math.sin(1.15) * e.r * 0.85); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#1a1a24';
      ctx.beginPath(); ctx.arc(-2, -2, 1.7, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(2.4, -2, 1.7, 0, PI2); ctx.fill();
    } else if (e.isBoss) {
      // Bone Warden: big, ribbed, red-eyed
      ctx.fillStyle = flash ? '#ffffff' : '#c9c2b2';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5e5440'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.stroke();
      ctx.strokeStyle = '#8f8574'; ctx.lineWidth = 2;
      for (var ri = -1; ri <= 1; ri++) {
        ctx.beginPath(); ctx.arc(0, ri * e.r * 0.45, e.r * 0.78, 0.32, Math.PI - 0.32); ctx.stroke();
      }
      ctx.fillStyle = '#e2546a';
      ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.28, 3.2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.r * 0.3, -e.r * 0.28, 3.2, 0, PI2); ctx.fill();
      // sweeping blade
      ctx.save();
      ctx.rotate(e.state === 'telegraph' || e.state === 'sweep' ? e.sweepAngle : e.aimAngle);
      ctx.fillStyle = '#9aa3b5';
      ctx.fillRect(e.r * 0.5, -3, e.r * 1.3, 6);
      ctx.restore();
      ctx.lineWidth = 1;
    } else {
      ctx.fillStyle = flash ? '#ffffff' : '#b9b1a0';
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#5e5440'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.r, 0, PI2); ctx.stroke();
      ctx.fillStyle = '#e2546a';
      ctx.beginPath(); ctx.arc(-3, -2, 2, 0, PI2); ctx.fill();
      ctx.beginPath(); ctx.arc(3, -2, 2, 0, PI2); ctx.fill();
      ctx.lineWidth = 1;
    }
    ctx.restore();

    // HP bar (only when damaged, so idle rooms stay clean)
    if (e.hp < e.maxHp) {
      var bw = Math.max(22, e.r * 2.4);
      var bx = e.x - bw / 2;
      var by = e.y - e.r - 10;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
      var frac = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = frac > 0.5 ? '#5ad469' : (frac > 0.25 ? '#e8c65a' : '#e2546a');
      ctx.fillRect(bx, by, bw * frac, 4);
    }
  }

  function drawProjectile(ctx, pr) {
    var ang = Math.atan2(pr.vy, pr.vx);
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(ang);
    if (pr.kind === 'arrow') {
      ctx.strokeStyle = '#e6d6ae';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(7, 0); ctx.stroke();
      ctx.fillStyle = '#f2e6c8';
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(5, -3.2); ctx.lineTo(5, 3.2); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 1;
    } else {
      ctx.fillStyle = '#efe7d6';
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.6, 0, 0, PI2); ctx.fill();
      ctx.strokeStyle = '#8f8574'; ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEntities(ctx, time) {
    var p = state.player;

    // Drops
    state.drops.forEach(function (d) {
      var bob = Math.sin(time * 0.005 + d.x * 0.01) * 2.5;
      ctx.save();
      ctx.translate(d.x, d.y + bob);
      if (d.kind === 'gold') {
        ctx.fillStyle = '#e8c65a';
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, PI2); ctx.fill();
        ctx.strokeStyle = '#8a6a20'; ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (d.kind === 'heart') {
        ctx.fillStyle = '#e2546a';
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.bezierCurveTo(-8, -2, -4, -8, 0, -3);
        ctx.bezierCurveTo(4, -8, 8, -2, 0, 5);
        ctx.fill();
      } else {
        // gem / soul
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#a875e8';
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeStyle = '#6b3fb8'; ctx.lineWidth = 1.5;
        ctx.strokeRect(-5, -5, 10, 10);
      }
      ctx.restore();
    });

    // Particles
    state.particles.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * 0.85;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, PI2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Enemies, projectiles, player
    state.enemies.forEach(function (e) { drawEnemy(ctx, e, time); });
    state.projectiles.forEach(function (pr) { drawProjectile(ctx, pr); });
    if (p) drawPlayer(ctx, p, time);

    // Floating numbers on top
    state.numbers.forEach(function (n) {
      ctx.globalAlpha = clamp(n.life / n.maxLife, 0, 1);
      ctx.fillStyle = n.color;
      ctx.font = '800 ' + n.size + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(n.text, n.x, n.y);
    });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  // ---------------------------------------------------------------------------
  // DOM refs + mutable module state
  // ---------------------------------------------------------------------------
  var overlay = document.getElementById('cryptblade-overlay');
  if (!overlay) return;
  var openBtn = document.getElementById('play-cryptblade');
  var stage = document.getElementById('cryptblade-stage');
  var canvas = document.getElementById('cryptblade-canvas');
  var ctx = canvas.getContext('2d');
  var minimapCanvas = document.getElementById('cryptblade-minimap');
  var mmCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  var insetsEl = document.getElementById('cryptblade-insets');

  var exitBtn = document.getElementById('cryptblade-exit');
  var pauseBtn = document.getElementById('cryptblade-pause-btn');
  var muteBtn = document.getElementById('cryptblade-mute-btn');
  var resumeBtn = document.getElementById('cryptblade-resume');
  var pausedScreen = document.getElementById('cryptblade-paused');
  var titleScreen = document.getElementById('cryptblade-title');
  var startBtn = document.getElementById('cryptblade-start');
  var bestDepthEl = document.getElementById('cryptblade-best-depth');
  var relicModal = document.getElementById('cryptblade-relic');
  var relicCards = document.getElementById('cryptblade-relic-cards');
  var endScreen = document.getElementById('cryptblade-end');
  var endTitle = document.getElementById('cryptblade-end-title');
  var endStats = document.getElementById('cryptblade-end-stats');
  var restartBtn = document.getElementById('cryptblade-restart');
  var hpFill = document.getElementById('cryptblade-hp-fill');
  var hpText = document.getElementById('cryptblade-hp-text');
  var floorText = document.getElementById('cryptblade-floor');
  var goldText = document.getElementById('cryptblade-gold');
  var dashFill = document.getElementById('cryptblade-dash-fill');

  var view = { w: 320, h: 240, dpr: 1, zoom: 1, cx: 160, cy: 120, fitW: 300, fitH: 200, safe: { t: 0, r: 0, b: 0, l: 0 } };
  var cam = { x: 0, y: 0 };
  var frameDt = 0.016; // set each frame(); draw() eases the camera with it

  var mode = 'idle';          // idle | title | playing | relic | paused | end
  var floorNum = 1;
  var world = null;
  var state = null;
  var displayRoom = null;
  var engagedRoomId = -1;
  var relics = [];
  var pendingRelic = null;
  var relicPickIsBoss = false;
  var solids = [];
  var raf = 0;
  var lastTs = 0;
  var cbModalState = false;
  var hudCache = { hp: '', gold: '', floor: '', dash: -1, mode: '' };

  // --- Input state -----------------------------------------------------------
  // keys: keyboard WASD/arrows -> { up, down, left, right }
  // stick: floating joystick on the left half (pointerId + origin + current)
  // attack: right-half pointer(s). attackHeld true while any right pointer is down.
  // dashButton: screen-space circle (drawn on canvas, hit-tested in pointerdown)
  var keys = { up: false, down: false, left: false, right: false };
  var stick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  var attackHeld = false;
  // Mouse state for desktop aim: { x, y } in canvas CSS pixels. Keep the name
  // `mouse` — earlier versions referenced a non-existent `mouse` object and
  // threw on first input, killing the whole game including touch controls.
  var mouse = { x: 0, y: 0, active: false };
  var dashBtn = { x: 0, y: 0, r: 38, pulse: 0 };
  var touchMode = false; // becomes true on the first real touch pointerdown
  var MOVE_DEAD = 0.16;
  var STICK_RADIUS = 54;

  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (err) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (err) {}
  }
  function refreshBestLabel() {
    if (!bestDepthEl) return;
    var b = loadBest();
    bestDepthEl.textContent = b > 0 ? 'Best run: floor ' + b : '';
  }

  // ---------------------------------------------------------------------------
  // Layout / resize — fits the view to the usable rectangle and sizes the
  // backing store by devicePixelRatio (capped at 2.5 for perf). Called on open,
  // ResizeObserver, orientationchange and visualViewport resize.
  // ---------------------------------------------------------------------------
  function resize() {
    if (overlay.classList.contains('hidden')) return;
    var rect = stage.getBoundingClientRect();
    var cssW = Math.round(rect.width), cssH = Math.round(rect.height);
    if (cssW < 40 || cssH < 40) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    view.w = cssW; view.h = cssH; view.dpr = dpr;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    // Resolve safe-area insets via the probe element (env() cannot be read from JS).
    if (insetsEl) {
      var cs = window.getComputedStyle(insetsEl);
      view.safe.t = parseFloat(cs.paddingTop) || 0;
      view.safe.r = parseFloat(cs.paddingRight) || 0;
      view.safe.b = parseFloat(cs.paddingBottom) || 0;
      view.safe.l = parseFloat(cs.paddingLeft) || 0;
    }

    // Reserve space so the room is never hidden behind the top HUD or the
    // bottom thumb controls.
    // Portrait: HUD top + thumb band bottom, room sits above the controls.
    // Landscape: the HUD sits in the top corners and the thumb controls sit in
    // the bottom corners, OUTSIDE the centred room — so reserve almost nothing
    // vertically and let the room fill the available height. (Reserving a big
    // top band here was what shrank the room to a tiny spot in Safari
    // landscape, where the toolbar leaves only ~245 CSS px of height.)
    var landscape = cssW > cssH;
    var touchBand = 0;
    if (isTouchDevice() && !landscape) touchBand = Math.min(160, Math.max(100, cssH * 0.2));
    var topHud = landscape ? (view.safe.t + 14) : (64 + view.safe.t);
    var bottomPad = view.safe.b + (landscape ? 8 : 8);
    var usableH = Math.max(80, cssH - topHud - touchBand - bottomPad);
    var usableW = Math.max(80, cssW - view.safe.l - view.safe.r);

    // Fit the largest room on this floor with a small margin. view.fitW/fitH are
    // also used by draw() to fit the *current* room per frame.
    view.fitW = usableW;
    view.fitH = usableH;
    view.zoom = clamp(Math.min(usableW / (9 * TILE + 16), usableH / (7 * TILE + 16)), 0.5, 2.6);
    view.cx = view.safe.l + usableW / 2;
    view.cy = topHud + usableH / 2;

    // Dash button: bottom-right corner, above the safe area.
    dashBtn.r = clamp(cssW * 0.075, 32, 42);
    dashBtn.x = cssW - view.safe.r - dashBtn.r - 18;
    dashBtn.y = cssH - view.safe.b - dashBtn.r - 22;

    if (minimapCanvas) {
      // The minimap is visibility:hidden while a modal is up, so it still has a
      // CSS box. Fall back to 64x46 if layout reports 0 (e.g. display:none in a
      // future style change) — a 0x0 backing store makes drawMinimap a no-op.
      var mr = minimapCanvas.getBoundingClientRect();
      var mw = Math.max(1, Math.round((mr.width || 64) * dpr));
      var mh = Math.max(1, Math.round((mr.height || 46) * dpr));
      if (minimapCanvas.width !== mw) minimapCanvas.width = mw;
      if (minimapCanvas.height !== mh) minimapCanvas.height = mh;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }

  function isTouchDevice() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  }

  // ---------------------------------------------------------------------------
  // Coordinate helpers
  // The camera always centres the current room on screen point (view.cx,view.cy),
  // so the screen->world direction from the centre is simply the mouse angle
  // measured from (view.cx, view.cy). Keep these if you add aim-to-tap features.
  // ---------------------------------------------------------------------------
  function screenToWorld(sx, sy) {
    return {
      x: (sx - view.cx) / view.zoom + cam.x,
      y: (sy - view.cy) / view.zoom + cam.y
    };
  }
  function worldToScreen(wx, wy) {
    return {
      x: (wx - cam.x) * view.zoom + view.cx,
      y: (wy - cam.y) * view.zoom + view.cy
    };
  }

  // ---------------------------------------------------------------------------
  // Run / floor lifecycle
  // ---------------------------------------------------------------------------
  function loadFloor(n) {
    floorNum = n;
    world = generateFloor(n);
    var start = world.rooms[0];
    var p = state.player;
    p.x = (start.x + start.w / 2) * world.tile;
    p.y = (start.y + start.h / 2) * world.tile;
    p.slashTimer = 0;
    p.dashTimer = 0;
    p.dashCd = 0;
    p.invuln = 0.5;
    p.afterimages = [];
    p.hitFlash = 0;
    state.enemies = [];
    state.projectiles = [];
    state.drops = [];
    state.particles = [];
    state.numbers = [];
    state.shake = 0;
    state.room = start;
    displayRoom = start;
    engagedRoomId = -1;
    start.visited = true;
    // Snap the camera so a new floor does not pan across the old one.
    cam.x = (start.x + start.w / 2) * world.tile;
    cam.y = (start.y + start.h / 2) * world.tile;
    rebuildGeometry();
    resize(); // re-fit the zoom to the new floor's largest room
    hudCache.floor = '';
    updateHUD();
  }

  function newRun() {
    relics = [];
    pendingRelic = null;
    relicPickIsBoss = false;
    floorNum = 1;
    state = {
      player: createPlayer(0, 0),
      enemies: [],
      projectiles: [],
      drops: [],
      particles: [],
      numbers: [],
      room: null,
      shake: 0
    };
    loadFloor(1);
    mode = 'playing';
    overlay.classList.remove('cb-paused');
    resetInputState();
    updateHUD();
  }

  function onRoomCleared(room) {
    room.cleared = true;
    setDoors(room, true);
    AudioSys.unlock();
    if (room.type === 'combat') {
      pendingRelic = { afterBoss: false, timer: 0.85 };
    } else if (room.type === 'boss') {
      pendingRelic = { afterBoss: true, timer: 1.1 };
    }
    spawnBurst(state.player.x, state.player.y, '#e8c65a', 20);
    if (floorNum > loadBest()) saveBest(floorNum);
  }

  function updateRoomState() {
    var p = state.player;
    var r = roomAt(p.x, p.y);
    if (!r) return;
    if (r !== displayRoom) {
      displayRoom = r;
      state.room = r;
      r.visited = true;
      hudCache.floor = '';
    }
    if ((r.type === 'combat' || r.type === 'boss') && !r.cleared && r.id !== engagedRoomId) {
      var T = world.tile;
      var innerX0 = (r.x + 1) * T + ENGAGE_MARGIN;
      var innerX1 = (r.x + r.w - 1) * T - ENGAGE_MARGIN;
      var innerY0 = (r.y + 1) * T + ENGAGE_MARGIN;
      var innerY1 = (r.y + r.h - 1) * T - ENGAGE_MARGIN;
      if (p.x >= innerX0 && p.x <= innerX1 && p.y >= innerY0 && p.y <= innerY1) {
        engagedRoomId = r.id;
        state.enemies = spawnRoomEnemies(r, floorNum);
        setDoors(r, 'locked');
        if (r.type === 'boss') AudioSys.bossRoar();
        else AudioSys.doorLock();
      }
    }
  }

  function checkStairs() {
    // Stairs rooms are never "engaged" (only combat/boss rooms are), so they
    // never get cleared === true. Reaching one means the whole floor was fought
    // through, so touching the portal always descends. Do not add a `cleared`
    // check here — it makes the staircase dead.
    if (!displayRoom || displayRoom.type !== 'stairs') return;
    var T = world.tile;
    var cx = (displayRoom.x + displayRoom.w / 2) * T;
    var cy = (displayRoom.y + displayRoom.h / 2) * T;
    var p = state.player;
    var dx = p.x - cx, dy = p.y - cy;
    if (dx * dx + dy * dy < 38 * 38) {
      AudioSys.pickup();
      loadFloor(floorNum + 1);
    }
  }

  function killEnemy(index) {
    var e = state.enemies[index];
    state.enemies.splice(index, 1);
    state.player.kills++;
    var color = e.isBoss ? '#ff6644' : (e.kind === 'slime' ? '#6fd27a' : '#ddd8c8');
    spawnBurst(e.x, e.y, color, e.isBoss ? 34 : 12, e.isBoss ? 1.6 : 1);
    state.shake = Math.max(state.shake, e.isBoss ? 10 : 3);
    state.drops.push({ x: e.x, y: e.y, kind: 'gold', value: 3 + floorNum + Math.floor(Math.random() * 5) });
    if (e.isBoss) {
      state.drops.push({ x: e.x + 22, y: e.y, kind: 'gem', value: 50 });
      state.drops.push({ x: e.x - 22, y: e.y, kind: 'heart' });
    } else if (Math.random() < 0.22) {
      state.drops.push({ x: e.x + 12, y: e.y + 8, kind: 'heart' });
    }
  }

  // Auto-aim: prefer the enemy closest in angle to the preferred direction that
  // is within reach; if none is in the cone, fall back to the nearest enemy in
  // reach (any direction) so a thumb tap never whiffs next to an enemy.
  function aimForSlash(p, prefAngle) {
    var arc = (p.slashArc * Math.PI) / 180;
    var range = p.slashRange;
    var best = null, bestScore = Infinity;
    var nearest = null, nearestD = Infinity;
    for (var i = 0; i < state.enemies.length; i++) {
      var e = state.enemies[i];
      var dx = e.x - p.x, dy = e.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > range + e.r + 4) continue;
      var ang = Math.atan2(dy, dx);
      if (d < nearestD) { nearestD = d; nearest = ang; }
      var diff = Math.abs(angleDiff(ang, prefAngle));
      if (diff > arc / 2 + 0.12) continue;
      var score = diff * 60 + d * 0.4;
      if (score < bestScore) { bestScore = score; best = ang; }
    }
    if (best !== null) return best;
    return nearest;
  }

  function performSlash() {
    var p = state.player;
    if (!p || p.slashCd > 0) return;
    p.slashCd = p.slashCdMax;
    p.slashTimer = SLASH_VISUAL;
    AudioSys.slash();

    var mv = movementVector();
    var pref;
    if (mouse.active && !stick.active && mv.len === 0) {
      // Desktop: aim at the cursor. Only when not moving with keys, and never
      // when the touch stick is in use, so mobile behaviour is unaffected.
      var ps = worldToScreen(p.x, p.y);
      pref = Math.atan2(mouse.y - ps.y, mouse.x - ps.x);
    } else if (mv.len > 0.2) {
      pref = Math.atan2(mv.y, mv.x);
    } else {
      pref = p.facing;
    }
    var auto = aimForSlash(p, pref);
    var slashAngle = auto !== null ? auto : pref;
    p.slashAngle = slashAngle;
    // `facing` is what the idle blade points at: the input direction (or the
    // cursor on desktop). The swing itself uses slashAngle, which auto-aims.
    p.facing = pref;

    var arc = (p.slashArc * Math.PI) / 180;
    var range = p.slashRange;
    var hitAny = false;
    for (var i = state.enemies.length - 1; i >= 0; i--) {
      var e = state.enemies[i];
      var dx = e.x - p.x, dy = e.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > range + e.r) continue;
      var ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, slashAngle)) > arc / 2 + 0.05) continue;
      hitAny = true;
      e.hp -= p.damage;
      e.flash = 0.12;
      var kb = e.isBoss ? 4 : 12;
      e.x += Math.cos(ang) * kb;
      e.y += Math.sin(ang) * kb;
      addNumber(e.x, e.y - e.r - 8, String(p.damage), '#ffd24a', 14);
      if (p.lifesteal > 0) {
        p.hp = Math.min(p.maxHp, p.hp + p.lifesteal);
        addNumber(p.x, p.y - 22, '+' + p.lifesteal, '#6fd27a', 11);
      }
      spawnBurst(e.x, e.y, '#ff9a70', 6);
      if (e.hp <= 0) killEnemy(i);
    }
    if (hitAny) {
      AudioSys.hit();
      state.shake = Math.max(state.shake, 3);
    }
  }

  function tryDash() {
    if (mode !== 'playing' || !state) return;
    var p = state.player;
    if (p.dashCd > 0 || p.dashTimer > 0) return;
    var mv = movementVector();
    var dx, dy;
    if (mv.len > 0.15) { dx = mv.x; dy = mv.y; }
    else { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
    p.dashDirX = dx; p.dashDirY = dy;
    p.dashTimer = 0.16;
    p.dashCd = p.dashCooldown;
    p.invuln = Math.max(p.invuln, 0.24);
    dashBtn.pulse = 1;
    AudioSys.dash();
  }

  // Combined movement input: keyboard + floating stick. Returns normalized dir.
  function movementVector() {
    var ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    var iy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (stick.active) {
      var dx = stick.x - stick.ox, dy = stick.y - stick.oy;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > 4) {
        var mag = clamp(len / STICK_RADIUS, 0, 1);
        ix += (dx / len) * mag;
        iy += (dy / len) * mag;
      }
    }
    var l = Math.sqrt(ix * ix + iy * iy);
    if (l < MOVE_DEAD) return { x: 0, y: 0, len: 0 };
    var cl = Math.min(1, l);
    return { x: ix / l, y: iy / l, len: cl };
  }

  function updatePlayer(dt) {
    var p = state.player;
    p.slashCd = Math.max(0, p.slashCd - dt);
    p.slashTimer = Math.max(0, p.slashTimer - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    dashBtn.pulse = Math.max(0, dashBtn.pulse - dt * 3);

    var mv = movementVector();
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.x += p.dashDirX * DASH_SPEED * dt;
      p.y += p.dashDirY * DASH_SPEED * dt;
      p.afterimages.push({ x: p.x, y: p.y, life: 0.22, maxLife: 0.22 });
      if (p.afterimages.length > 14) p.afterimages.shift();
    } else if (mv.len > 0) {
      p.x += mv.x * p.moveSpeed * mv.len * dt;
      p.y += mv.y * p.moveSpeed * mv.len * dt;
      if (mv.len > 0.5) p.facing = Math.atan2(mv.y, mv.x);
    }
    collideCircle(p, p.r);

    for (var i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].life -= dt;
      if (p.afterimages[i].life <= 0) p.afterimages.splice(i, 1);
    }

    if (attackHeld && p.slashCd <= 0) performSlash();
  }

  function updateDrops(dt) {
    var p = state.player;
    for (var i = state.drops.length - 1; i >= 0; i--) {
      var d = state.drops[i];
      var dx = p.x - d.x, dy = p.y - d.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
      if (dist < 90) {
        var pull = 300 * dt;
        d.x += (dx / dist) * pull;
        d.y += (dy / dist) * pull;
      }
      if (dist < p.r + 9) {
        if (d.kind === 'heart') {
          p.hp = Math.min(p.maxHp, p.hp + 18);
          addNumber(p.x, p.y - 24, '+18 HP', '#6fd27a', 12);
        } else {
          p.gold += d.value;
          addNumber(p.x, p.y - 24, '+' + d.value, '#e8c65a', 12);
        }
        AudioSys.pickup();
        state.drops.splice(i, 1);
      }
    }
  }

  function updateParticles(dt) {
    var i;
    for (i = state.particles.length - 1; i >= 0; i--) {
      var pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (i = state.numbers.length - 1; i >= 0; i--) {
      var n = state.numbers[i];
      n.y += n.vy * dt;
      n.life -= dt;
      if (n.life <= 0) state.numbers.splice(i, 1);
    }
  }

  function update(dt) {
    if (!state || !state.player) return;
    state.shake = Math.max(0, state.shake - dt * 26);
    updatePlayer(dt);
    if (mode !== 'playing') return; // hurtPlayer may have ended the run
    updateEnemies(dt);
    if (mode !== 'playing') return;
    updateDrops(dt);
    updateParticles(dt);
    updateRoomState();
    if (displayRoom && (displayRoom.type === 'combat' || displayRoom.type === 'boss') &&
        !displayRoom.cleared && engagedRoomId === displayRoom.id && state.enemies.length === 0) {
      onRoomCleared(displayRoom);
    }
    if (pendingRelic) {
      pendingRelic.timer -= dt;
      if (pendingRelic.timer <= 0) {
        var wasBoss = pendingRelic.afterBoss;
        pendingRelic = null;
        openRelicModal(wasBoss);
        return;
      }
    }
    checkStairs();
    updateHUD();
  }

  // ---------------------------------------------------------------------------
  // HUD (DOM) — diffed so we only touch the DOM when a value actually changed.
  // ---------------------------------------------------------------------------
  function updateHUD() {
    if (!state || !state.player) return;
    var p = state.player;
    var hpStr = Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxHp;
    if (hudCache.hp !== hpStr) {
      hudCache.hp = hpStr;
      hpText.textContent = hpStr;
      hpFill.style.width = (clamp(p.hp / p.maxHp, 0, 1) * 100) + '%';
    }
    var goldStr = p.gold + 'g';
    if (hudCache.gold !== goldStr) {
      hudCache.gold = goldStr;
      goldText.textContent = goldStr;
    }
    var floorStr = 'Floor ' + floorNum + ' \u00B7 ' + ((displayRoom ? displayRoom.id : 0) + 1) + '/5';
    if (hudCache.floor !== floorStr) {
      hudCache.floor = floorStr;
      floorText.textContent = floorStr;
    }
    var dashFrac = p.dashCooldown > 0 ? 1 - clamp(p.dashCd / p.dashCooldown, 0, 1) : 1;
    var dq = Math.round(dashFrac * 50) / 50;
    if (hudCache.dash !== dq) {
      hudCache.dash = dq;
      dashFill.style.transform = 'scaleX(' + dq + ')';
    }
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function openRelicModal(isBoss) {
    mode = 'relic';
    resetInputState();
    relicPickIsBoss = isBoss;
    relicCards.innerHTML = '';
    var pool = shuffle(RELICS.slice());
    pool.slice(0, 3).forEach(function (relic) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'cryptblade-relic-card';
      var icon = document.createElement('div');
      icon.className = 'cryptblade-relic-icon';
      icon.textContent = relic.icon || '\u2726';
      var name = document.createElement('div');
      name.className = 'cryptblade-relic-name';
      name.textContent = relic.name;
      var desc = document.createElement('div');
      desc.className = 'cryptblade-relic-desc';
      desc.textContent = relic.desc;
      card.appendChild(icon);
      card.appendChild(name);
      card.appendChild(desc);
      card.addEventListener('click', function () { chooseRelic(relic); });
      relicCards.appendChild(card);
    });
    relicModal.classList.remove('hidden');
  }

  function chooseRelic(relic) {
    relic.apply(state.player);
    relics.push(relic);
    relicModal.classList.add('hidden');
    AudioSys.pickup();
    if (relicPickIsBoss) {
      if (floorNum >= TOTAL_FLOORS) {
        showEnd(true);
        return;
      }
      loadFloor(floorNum + 1);
    }
    mode = 'playing';
    resetInputState();
    updateHUD();
  }

  function addStat(label, value) {
    var row = document.createElement('div');
    row.className = 'cryptblade-stat-row';
    var l = document.createElement('span');
    l.className = 'cryptblade-stat-label';
    l.textContent = label;
    var v = document.createElement('span');
    v.className = 'cryptblade-stat-value';
    v.textContent = value;
    row.appendChild(l);
    row.appendChild(v);
    endStats.appendChild(row);
  }

  function showEnd(victory) {
    mode = 'end';
    pendingRelic = null;
    resetInputState();
    if (floorNum > loadBest()) saveBest(floorNum);
    endTitle.textContent = victory ? 'Victory' : 'You Died';
    endScreen.classList.remove('victory', 'defeat');
    endScreen.classList.add(victory ? 'victory' : 'defeat');
    endStats.innerHTML = '';
    addStat('Floor Reached', (victory ? TOTAL_FLOORS : floorNum) + ' / ' + TOTAL_FLOORS);
    addStat('Enemies Slain', String(state.player.kills));
    addStat('Gold Collected', state.player.gold + ' gold');
    addStat('Relics Claimed', String(relics.length));
    endScreen.classList.remove('hidden');
  }

  // ---------------------------------------------------------------------------
  // Rendering — screen space frame
  // Order: clear -> world (rooms, entities) -> vignette -> minimap -> touch UI.
  // The camera eases toward the centre of the current room, so the room is
  // always framed the same way (no jitter, controls never cover the action).
  // ---------------------------------------------------------------------------
  function draw(ts) {
    // Keep the HUD chrome in sync with the mode: while a modal (title, relic,
    // pause, end) is up, hide the stats/minimap and float only the menu buttons
    // above the panel so X/exit and mute are always reachable.
    var wantModal = mode !== 'playing' && mode !== 'idle';
    if (cbModalState !== wantModal) {
      cbModalState = wantModal;
      overlay.classList.toggle('cb-modal', wantModal);
    }
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#05060c';
    ctx.fillRect(0, 0, view.w, view.h);

    if (state && world && displayRoom) {
      var T = world.tile;
      var p = state.player;

      // Per-room zoom: fit THIS room (with a small margin) into the usable rect,
      // so a 9x7 combat room fills more of the screen than an 11x7 boss room.
      // view.fitW/fitH are the usable rectangle from resize(). Zoom eases so
      // walking between differently sized rooms does not jar.
      var needW = displayRoom.w * T + 16;
      var needH = displayRoom.h * T + 16;
      var zt = clamp(Math.min(view.fitW / needW, view.fitH / needH), 0.5, 2.6);
      var ez = Math.min(1, frameDt * 6);
      view.zoom += (zt - view.zoom) * ez;

      // Camera target = centre of the current room. If the player steps into a
      // corridor (outside the room rect) the target slides with them so they
      // never walk off screen; inside the room it stays perfectly still.
      var roomX0 = displayRoom.x * T, roomY0 = displayRoom.y * T;
      var roomX1 = (displayRoom.x + displayRoom.w) * T, roomY1 = (displayRoom.y + displayRoom.h) * T;
      var overshootX = p ? p.x - clamp(p.x, roomX0, roomX1) : 0;
      var overshootY = p ? p.y - clamp(p.y, roomY0, roomY1) : 0;
      var tx = (roomX0 + roomX1) / 2 + overshootX;
      var ty = (roomY0 + roomY1) / 2 + overshootY;
      var ease = Math.min(1, frameDt * 7);
      cam.x += (tx - cam.x) * ease;
      cam.y += (ty - cam.y) * ease;

      var shx = 0, shy = 0;
      if (state.shake > 0.2) {
        shx = (Math.random() - 0.5) * state.shake;
        shy = (Math.random() - 0.5) * state.shake;
      }

      ctx.save();
      ctx.translate(view.cx + shx, view.cy + shy);
      ctx.scale(view.zoom, view.zoom);
      ctx.translate(-cam.x, -cam.y);

      // Cull rooms outside the view
      var visX0 = cam.x - view.cx / view.zoom - 40;
      var visY0 = cam.y - view.cy / view.zoom - 40;
      var visX1 = cam.x + (view.w - view.cx) / view.zoom + 40;
      var visY1 = cam.y + (view.h - view.cy) / view.zoom + 40;

      // Deep-dungeon brick backdrop behind the rooms so the area around the
      // current room reads as crypt masonry instead of a flat black void
      // (especially in landscape, where a 9x7 room cannot fill a wide screen).
      var pat = ensureBgPattern();
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(visX0, visY0, visX1 - visX0, visY1 - visY0);
      }

      world.rooms.forEach(function (R) {
        if ((R.x + R.w) * T < visX0 || R.x * T > visX1 || (R.y + R.h) * T < visY0 || R.y * T > visY1) return;
        drawRoom(ctx, R, ts);
      });
      drawEntities(ctx, ts);
      ctx.restore();

      // Soft vignette to focus the room (screen space, cheap radial gradient)
      var vg = ctx.createRadialGradient(view.cx, view.cy, Math.min(view.w, view.h) * 0.34,
                                        view.cx, view.cy, Math.max(view.w, view.h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, view.w, view.h);

      drawMinimap();
      if (mode === 'playing' && (isTouchDevice() || touchMode)) drawTouchControls();
      if (mode === 'playing') drawBossBar();
    }
  }

  function drawMinimap() {
    if (!mmCtx || !world || !minimapCanvas) return;
    var dpr = view.dpr || 1;
    var cw = minimapCanvas.width / dpr, ch = minimapCanvas.height / dpr;
    if (cw < 4 || ch < 4) return;
    mmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mmCtx.clearRect(0, 0, cw, ch);
    var b = world.bounds;
    var spanX = Math.max(1, b.x1 - b.x0), spanY = Math.max(1, b.y1 - b.y0);
    var pad = Math.min(cw, ch) * 0.12;
    var scale = Math.min((cw - pad * 2) / spanX, (ch - pad * 2) / spanY);
    var ox = (cw - spanX * scale) / 2 - b.x0 * scale;
    var oy = (ch - spanY * scale) / 2 - b.y0 * scale;
    var T = world.tile;
    world.rooms.forEach(function (R) {
      var isCur = displayRoom && R.id === displayRoom.id;
      if (!R.visited && !isCur) {
        mmCtx.fillStyle = 'rgba(90,100,130,0.25)';
      } else if (isCur) {
        mmCtx.fillStyle = '#e8c65a';
      } else if (R.type === 'boss') {
        mmCtx.fillStyle = '#e2546a';
      } else if (R.type === 'stairs') {
        mmCtx.fillStyle = '#5ae696';
      } else {
        mmCtx.fillStyle = '#59617e';
      }
      var rx = ox + R.x * T * scale, ry = oy + R.y * T * scale;
      var rw = R.w * T * scale, rh = R.h * T * scale;
      mmCtx.fillRect(rx, ry, Math.max(2, rw), Math.max(2, rh));
      if (R.visited && !isCur) {
        mmCtx.strokeStyle = 'rgba(10,12,22,0.8)';
        mmCtx.lineWidth = 1;
        mmCtx.strokeRect(rx + 0.5, ry + 0.5, Math.max(2, rw) - 1, Math.max(2, rh) - 1);
      }
    });
    // Player dot
    if (state && state.player) {
      var px = ox + state.player.x * scale, py = oy + state.player.y * scale;
      mmCtx.fillStyle = '#ffffff';
      mmCtx.beginPath(); mmCtx.arc(px, py, Math.max(2, cw * 0.04), 0, PI2); mmCtx.fill();
    }
  }

  function drawBossBar() {
    if (!state || !state.enemies) return;
    var boss = null;
    for (var i = 0; i < state.enemies.length; i++) {
      if (state.enemies[i].isBoss) { boss = state.enemies[i]; break; }
    }
    if (!boss) return;
    var w = Math.min(300, view.w * 0.5);
    var h = 9;
    var x = view.w / 2 - w / 2;
    // Clear of the top bar (stats pill / minimap / buttons), which is ~52px tall
    // plus the safe-area inset.
    var y = view.safe.t + 70;
    ctx.fillStyle = 'rgba(8,10,20,0.8)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#e2546a';
    ctx.fillRect(x, y, w * clamp(boss.hp / boss.maxHp, 0, 1), h);
    ctx.fillStyle = '#ffd6dc';
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THE BONE WARDEN', view.w / 2, y - 5);
    ctx.textAlign = 'left';
  }

  // On-canvas touch UI: only the dash button (the right half is an invisible
  // attack surface, and the left half is a floating joystick with a visible
  // knob while active). Kept subtle so it does not fight the game art.
  function drawTouchControls() {
    // Dash button
    var ready = state && state.player ? state.player.dashCd <= 0 : true;
    var r = dashBtn.r;
    ctx.save();
    ctx.globalAlpha = ready ? 0.78 : 0.34;
    ctx.beginPath();
    ctx.arc(dashBtn.x, dashBtn.y, r + dashBtn.pulse * 6, 0, PI2);
    ctx.fillStyle = 'rgba(10,14,28,0.6)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = ready ? 'rgba(124,196,255,0.9)' : 'rgba(148,163,184,0.45)';
    ctx.stroke();
    ctx.fillStyle = ready ? '#dbeafe' : '#94a3b8';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DASH', dashBtn.x, dashBtn.y);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Floating joystick (left half). Drawn at its touch origin so the thumb
    // never hides the player. When idle, show a faint MOVE ring bottom-left so
    // it is obvious where the movement thumb goes.
    if (stick.active) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(stick.ox, stick.oy, STICK_RADIUS, 0, PI2);
      ctx.strokeStyle = 'rgba(180,200,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(160,185,255,0.16)';
      ctx.fill();
      var dx = stick.x - stick.ox, dy = stick.y - stick.oy;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > STICK_RADIUS) { dx = dx / len * STICK_RADIUS; dy = dy / len * STICK_RADIUS; }
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(stick.ox + dx, stick.oy + dy, STICK_RADIUS * 0.42, 0, PI2);
      ctx.fillStyle = 'rgba(210,225,255,0.75)';
      ctx.fill();
      ctx.restore();
    } else {
      var mx = view.safe.l + 70;
      var my = view.h - view.safe.b - 92;
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(mx, my, 38, 0, PI2);
      ctx.strokeStyle = 'rgba(180,200,255,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(6,10,24,0.35)';
      ctx.fill();
      ctx.fillStyle = 'rgba(200,215,255,0.95)';
      ctx.font = '700 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MOVE', mx, my);
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    // Attack hint ring above the dash button while nothing is held
    if (!attackHeld) {
      var ax = dashBtn.x;
      var ay = dashBtn.y - dashBtn.r - 38;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(ax, ay, 30, 0, PI2);
      ctx.strokeStyle = 'rgba(255,224,150,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(6,10,24,0.3)';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,232,170,0.95)';
      ctx.font = '700 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SLASH', ax, ay);
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    frameDt = dt;
    if (mode === 'playing') update(dt);
    draw(ts);
    raf = requestAnimationFrame(frame);
  }

  function startLoop() {
    stopLoop();
    lastTs = 0;
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  // ---------------------------------------------------------------------------
  // Input: keyboard, mouse, touch (floating joystick + right-half attack +
  // dash button). All handlers funnel into the same state used by updatePlayer.
  // ---------------------------------------------------------------------------
  var keyAttack = false;
  var mouseHeld = false;
  var touchAttackIds = {};

  function refreshAttackHeld() {
    attackHeld = keyAttack || mouseHeld || Object.keys(touchAttackIds).length > 0;
  }

  function resetInputState() {
    keys.up = keys.down = keys.left = keys.right = false;
    keyAttack = false;
    mouseHeld = false;
    touchAttackIds = {};
    attackHeld = false;
    stick.active = false; stick.id = -1;
    mouse.active = false;
  }

  function toggleMute() {
    var m = AudioSys.toggleMute();
    if (muteBtn) {
      muteBtn.classList.toggle('muted', m);
      muteBtn.setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
    }
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    resetInputState();
    overlay.classList.add('cb-paused');
    if (pausedScreen) pausedScreen.classList.remove('hidden');
    if (pauseBtn) pauseBtn.setAttribute('aria-label', 'Resume');
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    resetInputState();
    overlay.classList.remove('cb-paused');
    if (pausedScreen) pausedScreen.classList.add('hidden');
    if (pauseBtn) pauseBtn.setAttribute('aria-label', 'Pause');
    lastTs = 0;
  }

  function pauseResume() {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
  }

  function openPanel() {
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    mode = 'title';
    state = null;
    world = null;
    displayRoom = null;
    engagedRoomId = -1;
    resetInputState();
    if (titleScreen) titleScreen.classList.remove('hidden');
    if (relicModal) relicModal.classList.add('hidden');
    if (pausedScreen) pausedScreen.classList.add('hidden');
    if (endScreen) endScreen.classList.add('hidden');
    overlay.classList.remove('cb-paused');
    refreshBestLabel();
    AudioSys.unlock();
    resize();
    startLoop();
  }

  function closePanel() {
    stopLoop();
    resetInputState();
    mode = 'idle';
    overlay.classList.add('hidden');
    overlay.classList.remove('cb-paused');
    document.body.classList.remove('game-open');
  }

  // ---- DOM buttons ----
  if (openBtn) openBtn.addEventListener('click', openPanel);
  if (exitBtn) exitBtn.addEventListener('click', closePanel);
  if (pauseBtn) pauseBtn.addEventListener('click', function () {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame();
  });
  if (muteBtn) muteBtn.addEventListener('click', toggleMute);
  if (resumeBtn) resumeBtn.addEventListener('click', resumeGame);
  if (startBtn) startBtn.addEventListener('click', function () {
    AudioSys.unlock();
    if (titleScreen) titleScreen.classList.add('hidden');
    newRun();
  });
  if (restartBtn) restartBtn.addEventListener('click', function () {
    if (endScreen) endScreen.classList.add('hidden');
    AudioSys.unlock();
    newRun();
  });

  // ---- Keyboard ----
  window.addEventListener('keydown', function (e) {
    if (overlay.classList.contains('hidden')) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'escape') {
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') resumeGame();
      else if (mode === 'title' || mode === 'end') closePanel();
      return;
    }
    if (k === 'p' && !e.repeat) { pauseResume(); return; }
    if (k === 'm' && !e.repeat) { toggleMute(); return; }
    if (mode !== 'playing') return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].indexOf(k) !== -1) {
      e.preventDefault();
    }
    if (k === 'w' || k === 'arrowup') { keys.up = true; mouse.active = false; }
    else if (k === 's' || k === 'arrowdown') { keys.down = true; mouse.active = false; }
    else if (k === 'a' || k === 'arrowleft') { keys.left = true; mouse.active = false; }
    else if (k === 'd' || k === 'arrowright') { keys.right = true; mouse.active = false; }
    else if (k === ' ' || k === 'j') { keyAttack = true; refreshAttackHeld(); }
    else if (k === 'shift' || k === 'k') { if (!e.repeat) tryDash(); }
  });

  window.addEventListener('keyup', function (e) {
    if (overlay.classList.contains('hidden')) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.up = false;
    else if (k === 's' || k === 'arrowdown') keys.down = false;
    else if (k === 'a' || k === 'arrowleft') keys.left = false;
    else if (k === 'd' || k === 'arrowright') keys.right = false;
    else if (k === ' ' || k === 'j') { keyAttack = false; refreshAttackHeld(); }
  });

  // ---- Mouse (desktop): aim toward cursor, hold left button to slash ----
  function canvasPointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (overlay.classList.contains('hidden') || mode !== 'playing') return;
    var pt = canvasPointFromEvent(e);
    if (e.pointerType === 'mouse') {
      mouse.x = pt.x; mouse.y = pt.y; mouse.active = true;
      if (e.button === 0) {
        e.preventDefault();
        mouseHeld = true;
        refreshAttackHeld();
      }
      return;
    }
    // Touch / pen
    e.preventDefault();
    AudioSys.unlock();
    touchMode = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}

    var leftHalf = pt.x < view.w * 0.5;
    if (leftHalf) {
      // Only one joystick pointer at a time; ignore extra left fingers.
      if (!stick.active) {
        stick.active = true;
        stick.id = e.pointerId;
        stick.ox = pt.x; stick.oy = pt.y;
        stick.x = pt.x; stick.y = pt.y;
      }
    } else {
      // Dash circle hit test (3px slack) — otherwise the whole right half attacks.
      var dx = pt.x - dashBtn.x, dy = pt.y - dashBtn.y;
      if (dx * dx + dy * dy <= (dashBtn.r + 10) * (dashBtn.r + 10)) {
        tryDash();
      } else {
        touchAttackIds[e.pointerId] = true;
        refreshAttackHeld();
      }
    }
  });

  canvas.addEventListener('pointermove', function (e) {
    var pt = canvasPointFromEvent(e);
    if (e.pointerType === 'mouse') {
      mouse.x = pt.x; mouse.y = pt.y;
      if (overlay.classList.contains('hidden') || mode !== 'playing') return;
      mouse.active = true;
      return;
    }
    if (stick.active && e.pointerId === stick.id) {
      // Clamp the knob to STICK_RADIUS so the vector magnitude is analog 0..1.
      var dx = pt.x - stick.ox, dy = pt.y - stick.oy;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > STICK_RADIUS) {
        dx = (dx / len) * STICK_RADIUS;
        dy = (dy / len) * STICK_RADIUS;
      }
      stick.x = stick.ox + dx;
      stick.y = stick.oy + dy;
    }
  });

  function pointerRelease(e) {
    if (e.pointerType === 'mouse' || e.pointerType === undefined) {
      if (e.button === 0 || e.type === 'pointercancel') { mouseHeld = false; refreshAttackHeld(); }
      return;
    }
    if (stick.active && e.pointerId === stick.id) {
      stick.active = false;
      stick.id = -1;
    }
    if (touchAttackIds[e.pointerId]) {
      delete touchAttackIds[e.pointerId];
      refreshAttackHeld();
    }
  }
  canvas.addEventListener('pointerup', pointerRelease);
  canvas.addEventListener('pointercancel', pointerRelease);
  canvas.addEventListener('lostpointercapture', pointerRelease);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // Window-level release catches a mouse lifted outside the canvas (and any
  // touch the OS cancels without a canvas event). pointerRelease is idempotent.
  window.addEventListener('pointerup', pointerRelease);
  window.addEventListener('pointercancel', pointerRelease);

  window.addEventListener('blur', function () {
    resetInputState();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && mode === 'playing') pauseGame();
  });

  // ---------------------------------------------------------------------------
  // Resize hooks + boot
  // ---------------------------------------------------------------------------
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resize);
  }
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(resize).observe(stage);
  }

  // Restore persisted sound preference
  try {
    AudioSys.muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch (err) { AudioSys.muted = false; }
  if (muteBtn) {
    muteBtn.classList.toggle('muted', AudioSys.muted);
    muteBtn.setAttribute('aria-label', AudioSys.muted ? 'Unmute sound' : 'Mute sound');
  }
})();




