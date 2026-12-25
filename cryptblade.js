(function () {
  'use strict';


  var AudioSys = {
    ctx: null,
    master: null,
    muted: false,
    ensure: function () {
      if (this.ctx) return this.ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      return this.ctx;
    },
    toggleMute: function () {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.35;
      return this.muted;
    },
    tone: function (freq, dur, type, vol, slideTo) {
      if (this.muted) return;
      var ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol || 0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    },
    noise: function (dur, vol, filterFreq) {
      if (this.muted) return;
      var ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      var bufferSize = ctx.sampleRate * dur;
      var buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq || 1200;
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(vol || 0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();
    },
    slash: function () { this.noise(0.12, 0.25, 3000); this.tone(700, 0.08, 'sawtooth', 0.12, 200); },
    hit: function () { this.tone(180, 0.12, 'square', 0.3, 60); this.noise(0.08, 0.2, 800); },
    dash: function () { this.noise(0.18, 0.2, 2500); this.tone(300, 0.15, 'sine', 0.15, 900); },
    unlock: function () { this.tone(440, 0.1, 'triangle', 0.25); var self = this; setTimeout(function () { self.tone(660, 0.12, 'triangle', 0.25); }, 90); setTimeout(function () { self.tone(880, 0.2, 'triangle', 0.25); }, 180); },
    pickup: function () { this.tone(880, 0.08, 'sine', 0.2); var self = this; setTimeout(function () { self.tone(1320, 0.12, 'sine', 0.2); }, 70); },
    bossRoar: function () { this.tone(90, 0.7, 'sawtooth', 0.4, 40); this.noise(0.6, 0.3, 500); },
    hurt: function () { this.tone(220, 0.2, 'square', 0.3, 80); this.noise(0.15, 0.25, 600); }
  };

  var RELICS = [
    { id: 'heavyBlade', name: 'Heavy Blade', desc: '+30% damage', apply: function (p) { p.damage = Math.round(p.damage * 1.3); } },
    { id: 'wideArc', name: 'Wide Arc', desc: '+40° slash arc', apply: function (p) { p.slashArc = (p.slashArc || 100) + 40; } },
    { id: 'swiftDash', name: 'Swift Dash', desc: '-35% dash cooldown', apply: function (p) { p.dashCooldown = Math.max(0.2, (p.dashCooldown || 1.5) * 0.65); } },
    { id: 'bloodThirst', name: 'Blood Thirst', desc: 'Heal 2 HP per hit', apply: function (p) { p.lifesteal = (p.lifesteal || 0) + 2; } },
    { id: 'stoneHeart', name: 'Stone Heart', desc: '+30 max HP and heal 30', apply: function (p) { p.maxHp = (p.maxHp || 100) + 30; p.hp = Math.min(p.maxHp, (p.hp || 100) + 30); } },
    { id: 'windBoots', name: 'Wind Boots', desc: '+20% move speed', apply: function (p) { p.moveSpeed = Math.round((p.moveSpeed || 160) * 1.2); } }
  ];

  var TILE = 32;

  function generateFloor(floorNum) {
    var isBossFloor = floorNum % 3 === 0;
    var rooms = [];
    var start = { id: 0, x: 0, y: 0, w: 9, h: 7, type: 'start', doors: {} };
    rooms.push(start);
    var combat = [];
    for (var i = 0; i < 3; i++) {
      combat.push({ id: i + 1, x: 0, y: 0, w: 9, h: 7, type: 'combat', doors: {} });
      rooms.push(combat[i]);
    }
    var endType = isBossFloor ? 'boss' : 'stairs';
    var end = { id: 4, x: 0, y: 0, w: 9, h: 7, type: endType, doors: {} };
    rooms.push(end);

    var chain = [start, combat[0], combat[1], combat[2], end];
    var dirs = ['E', 'S', 'E', 'S'];
    for (var j = 0; j < chain.length - 1; j++) {
      var a = chain[j], b = chain[j + 1];
      var d = dirs[j % dirs.length];
      if (d === 'E') { b.x = a.x + a.w + 2; b.y = a.y; a.doors.E = true; b.doors.W = true; }
      else { b.y = a.y + a.h + 2; b.x = a.x; a.doors.S = true; b.doors.N = true; }
    }

    rooms.forEach(function (r) {
      r.enemies = [];
      if (r.type === 'combat') {
        var count = 2 + Math.floor(floorNum / 2);
        for (var k = 0; k < count; k++) {
          r.enemies.push({
            type: floorNum >= 3 ? 'elite' : 'grunt',
            x: r.x + 2 + Math.random() * (r.w - 4),
            y: r.y + 2 + Math.random() * (r.h - 4),
            hp: 30 + floorNum * 10,
            damage: 8 + floorNum * 2,
            speed: 70 + floorNum * 5
          });
        }
      } else if (r.type === 'boss') {
        r.enemies.push({
          type: 'boss',
          x: r.x + r.w / 2,
          y: r.y + r.h / 2,
          hp: 200 + floorNum * 60,
          damage: 18 + floorNum * 4,
          speed: 55,
          boss: true
        });
      }
    });

    return { floorNum: floorNum, isBossFloor: isBossFloor, rooms: rooms, tile: TILE };
  }

  function drawRoom(ctx, room, time) {
    var tile = room.tile || TILE;
    ctx.fillStyle = '#1a1a24';
    ctx.fillRect(room.x * tile, room.y * tile, room.w * tile, room.h * tile);

    for (var ty = room.y; ty < room.y + room.h; ty++) {
      for (var tx = room.x; tx < room.x + room.w; tx++) {
        var isWall = tx === room.x || tx === room.x + room.w - 1 || ty === room.y || ty === room.y + room.h - 1;
        if (isWall) {
          ctx.fillStyle = '#2e2e3e';
          ctx.fillRect(tx * tile, ty * tile, tile, tile);
          ctx.strokeStyle = '#1f1f2c';
          ctx.strokeRect(tx * tile + 0.5, ty * tile + 0.5, tile - 1, tile - 1);
        } else {
          var shade = ((tx * 7 + ty * 13) % 3) * 4;
          ctx.fillStyle = 'rgb(' + (26 + shade) + ',' + (26 + shade) + ',' + (36 + shade) + ')';
          ctx.fillRect(tx * tile, ty * tile, tile, tile);
        }
      }
    }

    var doorSize = 2;
    var sides = ['N', 'S', 'E', 'W'];
    sides.forEach(function (s) {
      if (!room.doors[s]) return;
      ctx.fillStyle = room.doors[s] === 'locked' ? '#5a2a2a' : '#4a3a2a';
      if (s === 'N') ctx.fillRect((room.x + room.w / 2 - doorSize / 2) * tile, room.y * tile, doorSize * tile, tile);
      else if (s === 'S') ctx.fillRect((room.x + room.w / 2 - doorSize / 2) * tile, (room.y + room.h - 1) * tile, doorSize * tile, tile);
      else if (s === 'E') ctx.fillRect((room.x + room.w - 1) * tile, (room.y + room.h / 2 - doorSize / 2) * tile, tile, doorSize * tile);
      else ctx.fillRect(room.x * tile, (room.y + room.h / 2 - doorSize / 2) * tile, tile, doorSize * tile);
      ctx.strokeStyle = '#2a1f14';
      ctx.strokeRect(0, 0, 0, 0);
    });

    if (room.type === 'stairs' || room.type === 'boss') {
      var cx = (room.x + room.w / 2) * tile;
      var cy = (room.y + room.h / 2) * tile;
      ctx.fillStyle = room.type === 'boss' ? '#3a1a1a' : '#1a2a1a';
      ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2);
      ctx.strokeStyle = room.type === 'boss' ? '#aa3333' : '#33aa55';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - tile, cy - tile, tile * 2, tile * 2);
      ctx.lineWidth = 1;
    }
  }

  function drawMinimap(ctx, floor, currentRoomId) {
    var tile = floor.tile || TILE;
    var pad = 8;
    var mw = 140, mh = 110;
    ctx.fillStyle = 'rgba(10,10,16,0.85)';
    ctx.fillRect(pad, pad, mw, mh);
    ctx.strokeStyle = '#3a3a4e';
    ctx.strokeRect(pad + 0.5, pad + 0.5, mw - 1, mh - 1);

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    floor.rooms.forEach(function (r) {
      minX = Math.min(minX, r.x); minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h);
    });
    var spanX = maxX - minX, spanY = maxY - minY;
    var scale = Math.min((mw - 16) / spanX, (mh - 16) / spanY);
    var offX = pad + 8 - minX * scale;
    var offY = pad + 8 - minY * scale;

    floor.rooms.forEach(function (r) {
      var isCurrent = r.id === currentRoomId;
      ctx.fillStyle = isCurrent ? '#e0c060' : (r.type === 'boss' ? '#aa3333' : (r.type === 'stairs' ? '#33aa55' : '#4a4a5e'));
      ctx.fillRect(offX + r.x * scale, offY + r.y * scale, r.w * scale, r.h * scale);
      ctx.strokeStyle = '#1a1a24';
      ctx.strokeRect(offX + r.x * scale, offY + r.y * scale, r.w * scale, r.h * scale);
    });
  }


  function rand(a, b) { return a + Math.random() * (b - a); }
  function norm(x, y) {
    var l = Math.sqrt(x * x + y * y);
    if (l === 0) return { x: 1, y: 0 };
    return { x: x / l, y: y / l };
  }
  function playHurt() {
    if (AudioSys && AudioSys.hurt) AudioSys.hurt();
  }

  function createPlayer(x, y) {
    return {
      x: x, y: y, vx: 0, vy: 0, r: 14,
      hp: 100, maxHp: 100,
      moveSpeed: 210, damage: 24,
      slashArc: 75, slashRange: 58,
      slashCd: 0, slashTimer: 0, slashAngle: 0,
      dashCooldown: 1.4, dashCd: 0, dashTimer: 0,
      invuln: 0, lifesteal: 0,
      gold: 0, kills: 0,
      afterimages: []
    };
  }

  function spawnRoomEnemies(room, floorNum) {
    var tile = room.tile || TILE;
    var minX = room.x * tile + tile + 16;
    var maxX = (room.x + room.w - 1) * tile - 16;
    var minY = room.y * tile + tile + 16;
    var maxY = (room.y + room.h - 1) * tile - 16;
    var list = [];
    (room.enemies || []).forEach(function (e) {
      var kind = e.type === 'grunt' ? 'slime' : (e.type === 'elite' ? 'archer' : 'warden');
      var px = clamp(e.x * tile + tile / 2, minX, maxX);
      var py = clamp(e.y * tile + tile / 2, minY, maxY);
      var maxHp = e.hp || 30;
      list.push({
        type: e.type,
        kind: kind,
        x: px, y: py,
        vx: 0, vy: 0,
        r: e.type === 'boss' ? 26 : 13,
        hp: maxHp, maxHp: maxHp,
        damage: e.damage || 8,
        speed: e.speed || 70,
        state: 'idle',
        timer: 0,
        attackTimer: rand(0.8, 1.6),
        hopTimer: rand(0.6, 1.2),
        aimAngle: 0,
        sweepArc: 120,
        burstCount: 12,
        toggle: 0,
        lungeDirX: 0, lungeDirY: 0,
        chargeDirX: 0, chargeDirY: 0,
        sweepAngle: 0,
        radialTelegraph: false,
        sweepHit: false,
        flash: 0
      });
    });
    return list;
  }

  function fireArrow(state, e) {
    var a = e.aimAngle;
    state.projectiles.push({
      x: e.x, y: e.y,
      vx: Math.cos(a) * 380, vy: Math.sin(a) * 380,
      r: 4, damage: e.damage, friendly: false, kind: 'arrow',
      life: 2.5
    });
  }

  function fireRadial(state, e) {
    var n = e.burstCount || 12;
    for (var j = 0; j < n; j++) {
      var a = (Math.PI * 2 * j) / n + rand(-0.08, 0.08);
      state.projectiles.push({
        x: e.x, y: e.y,
        vx: Math.cos(a) * 220, vy: Math.sin(a) * 220,
        r: 5, damage: e.damage, friendly: false, kind: 'bone',
        life: 3
      });
    }
  }

  function updateEnemies(dt, state) {
    var player = state.player;
    var room = state.room;
    var tile = (room && room.tile) || TILE;

    for (var i = state.enemies.length - 1; i >= 0; i--) {
      var e = state.enemies[i];
      e.flash = Math.max(0, (e.flash || 0) - dt);
      if (!player) continue;

      var dx = player.x - e.x;
      var dy = player.y - e.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var ang = Math.atan2(dy, dx);

      if (e.state === 'idle') {
        e.attackTimer -= dt;
        if (e.kind === 'slime') {
          e.hopTimer -= dt;
          if (e.hopTimer <= 0) {
            e.state = 'telegraph';
            e.timer = 0.35;
            var n2 = norm(dx, dy);
            e.lungeDirX = n2.x;
            e.lungeDirY = n2.y;
            e.vx = 0; e.vy = 0;
          } else {
            e.vx = Math.cos(ang) * e.speed;
            e.vy = Math.sin(ang) * e.speed;
            e.x += e.vx * dt;
            e.y += e.vy * dt;
          }
        } else if (e.kind === 'archer') {
          if (d < 220) {
            e.vx = -Math.cos(ang) * e.speed;
            e.vy = -Math.sin(ang) * e.speed;
          } else if (d > 320) {
            e.vx = Math.cos(ang) * e.speed;
            e.vy = Math.sin(ang) * e.speed;
          } else {
            e.vx = Math.cos(ang + Math.PI / 2) * e.speed * 0.4;
            e.vy = Math.sin(ang + Math.PI / 2) * e.speed * 0.4;
          }
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          if (e.attackTimer <= 0) {
            e.state = 'telegraph';
            e.timer = 0.6;
            e.aimAngle = ang;
            e.vx = 0; e.vy = 0;
          }
        } else if (e.kind === 'knight') {
          e.vx = Math.cos(ang) * e.speed;
          e.vy = Math.sin(ang) * e.speed;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          if (e.attackTimer <= 0) {
            e.state = 'telegraph';
            e.timer = 0.7;
            e.aimAngle = ang;
            e.vx = 0; e.vy = 0;
          }
        } else if (e.kind === 'warden') {
          e.vx = Math.cos(ang) * e.speed;
          e.vy = Math.sin(ang) * e.speed;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          if (e.attackTimer <= 0) {
            e.toggle = (e.toggle + 1) % 2;
            e.state = 'telegraph';
            if (e.toggle === 0) {
              e.timer = 0.8;
              e.sweepAngle = ang;
              e.radialTelegraph = false;
            } else {
              e.timer = 0.7;
              e.radialTelegraph = true;
            }
            e.vx = 0; e.vy = 0;
          }
        }
      } else if (e.state === 'telegraph') {
        e.timer -= dt;
        if (e.timer <= 0) {
          if (e.kind === 'slime') {
            e.state = 'lunge';
            e.timer = 0.3;
            e.vx = e.lungeDirX * e.speed * 3.2;
            e.vy = e.lungeDirY * e.speed * 3.2;
          } else if (e.kind === 'archer') {
            fireArrow(state, e);
            e.state = 'recover';
            e.timer = 0.5;
            e.vx = 0; e.vy = 0;
          } else if (e.kind === 'knight') {
            e.state = 'charge';
            e.timer = 0.45;
            e.chargeDirX = Math.cos(e.aimAngle);
            e.chargeDirY = Math.sin(e.aimAngle);
            e.vx = e.chargeDirX * e.speed * 5;
            e.vy = e.chargeDirY * e.speed * 5;
          } else if (e.kind === 'warden') {
            if (e.radialTelegraph) {
              fireRadial(state, e);
              e.state = 'recover';
              e.timer = 0.8;
              e.vx = 0; e.vy = 0;
            } else {
              e.state = 'sweep';
              e.timer = 0.3;
              e.sweepHit = false;
              e.vx = 0; e.vy = 0;
            }
          }
        }
      } else if (e.state === 'lunge' || e.state === 'charge') {
        e.timer -= dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.timer <= 0) {
          e.state = 'idle';
          e.vx = 0; e.vy = 0;
          if (e.kind === 'slime') e.hopTimer = rand(0.9, 1.5);
          else if (e.kind === 'knight') e.attackTimer = rand(2.4, 3.2);
        }
      } else if (e.state === 'sweep') {
        e.timer -= dt;
        if (!e.sweepHit && player.invuln <= 0) {
          var ang3 = Math.atan2(player.y - e.y, player.x - e.x);
          var diff3 = angleDiff(ang3, e.sweepAngle);
          if (Math.abs(diff3) < (e.sweepArc * Math.PI / 180) / 2 && d < 130 + player.r) {
            player.hp -= e.damage;
            player.invuln = 0.8;
            playHurt();
            e.sweepHit = true;
          }
        }
        if (e.timer <= 0) {
          e.state = 'idle';
          e.attackTimer = rand(1.8, 2.6);
        }
      } else if (e.state === 'recover') {
        e.timer -= dt;
        if (e.timer <= 0) {
          e.state = 'idle';
          e.vx = 0; e.vy = 0;
          if (e.kind === 'archer') e.attackTimer = rand(1.8, 2.6);
          else if (e.kind === 'knight') e.attackTimer = rand(2.4, 3.2);
          else if (e.kind === 'warden') e.attackTimer = rand(2.2, 3.0);
          else e.attackTimer = rand(0.9, 1.5);
        }
      }

      if (room) {
        var tile2 = room.tile || TILE;
        var minX2 = room.x * tile2 + tile2 + e.r;
        var maxX2 = (room.x + room.w - 1) * tile2 - e.r;
        var minY2 = room.y * tile2 + tile2 + e.r;
        var maxY2 = (room.y + room.h - 1) * tile2 - e.r;
        e.x = clamp(e.x, minX2, maxX2);
        e.y = clamp(e.y, minY2, maxY2);
      }

      if (player && player.invuln <= 0) {
        var d4 = Math.sqrt((e.x - player.x) * (e.x - player.x) + (e.y - player.y) * (e.y - player.y));
        if (d4 < e.r + player.r) {
          player.hp -= e.damage;
          player.invuln = 0.8;
          playHurt();
        }
      }
    }

    for (var j = state.projectiles.length - 1; j >= 0; j--) {
      var p = state.projectiles[j];
      if (p.friendly) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life = (p.life || 3) - dt;
      if (player && player.invuln <= 0) {
        var d5 = Math.sqrt((p.x - player.x) * (p.x - player.x) + (p.y - player.y) * (p.y - player.y));
        if (d5 < p.r + player.r) {
          player.hp -= p.damage;
          player.invuln = 0.8;
          playHurt();
          state.projectiles.splice(j, 1);
          continue;
        }
      }
      if (p.life <= 0) state.projectiles.splice(j, 1);
    }
  }

  function drawPlayer(ctx, player, time) {
    if (player.slashTimer > 0) {
      var arc = (player.slashArc || 75) * Math.PI / 180;
      var range = player.slashRange || 58;
      var a = player.slashAngle || 0;
      var alpha = Math.min(1, player.slashTimer / 0.18);
      ctx.fillStyle = 'rgba(255,230,120,' + (0.35 * alpha) + ')';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.arc(player.x, player.y, range, a - arc / 2, a + arc / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,180,' + (0.8 * alpha) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, range, a - arc / 2, a + arc / 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    var invuln = player.invuln > 0;
    var flicker = invuln ? (Math.sin(time * 0.05) > 0 ? 1 : 0.4) : 1;
    ctx.globalAlpha = flicker;
    ctx.fillStyle = '#3a4a6a';
    ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1a2438'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = '#2a3a5a';
    ctx.beginPath(); ctx.arc(player.x, player.y - 4, player.r - 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0e8ff';
    ctx.beginPath(); ctx.arc(player.x - 4, player.y - 4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(player.x + 4, player.y - 4, 2, 0, Math.PI * 2); ctx.fill();
    var sa = player.slashAngle || 0;
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(sa);
    ctx.fillStyle = '#c0c8d8';
    ctx.fillRect(player.r - 2, -3, 26, 6);
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(player.r - 6, -4, 6, 8);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawEnemy(ctx, e, time) {
    if (e.state === 'telegraph') {
      if (e.kind === 'archer') {
        ctx.strokeStyle = 'rgba(255,80,80,0.6)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 500, e.y + Math.sin(e.aimAngle) * 500);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
      } else if (e.kind === 'knight') {
        var len = 420;
        ctx.fillStyle = 'rgba(220,40,40,0.25)';
        ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.aimAngle);
        ctx.fillRect(0, -18, len, 36);
        ctx.restore();
      } else if (e.kind === 'warden' && !e.radialTelegraph) {
        var arc2 = (e.sweepArc || 120) * Math.PI / 180;
        ctx.fillStyle = 'rgba(255,60,60,0.2)';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, 130, e.sweepAngle - arc2 / 2, e.sweepAngle + arc2 / 2);
        ctx.closePath(); ctx.fill();
      } else if (e.kind === 'warden' && e.radialTelegraph) {
        ctx.strokeStyle = 'rgba(255,60,60,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(e.x, e.y, 90, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 1;
      } else if (e.kind === 'slime') {
        ctx.strokeStyle = 'rgba(120,255,120,0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.lungeDirX * 90, e.y + e.lungeDirY * 90);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
      }
    }

    var flash = e.flash > 0;
    if (e.kind === 'slime') {
      var wob = Math.sin(time * 0.008 + e.x * 0.02) * 2;
      ctx.fillStyle = flash ? '#ffffff' : '#4a9a4a';
      ctx.beginPath(); ctx.ellipse(e.x, e.y + wob, e.r + 2, e.r - 2 + wob, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a4a1a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + wob, e.r + 2, e.r - 2 + wob, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#0a2a0a';
      ctx.beginPath(); ctx.arc(e.x - 4, e.y - 2 + wob, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x + 4, e.y - 2 + wob, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (e.kind === 'archer') {
      ctx.fillStyle = flash ? '#ffffff' : '#d8d0c0';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a5040'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x + Math.cos(e.aimAngle) * 10, e.y + Math.sin(e.aimAngle) * 10, 8, e.aimAngle - 1.2, e.aimAngle + 1.2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#1a1a24';
      ctx.beginPath(); ctx.arc(e.x - 3, e.y - 3, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x + 3, e.y - 3, 2, 0, Math.PI * 2); ctx.fill();
    } else if (e.kind === 'knight') {
      ctx.fillStyle = flash ? '#ffffff' : '#2a2a3a';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#aa3333'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#aa3333';
      ctx.fillRect(e.x - 6, e.y - 4, 12, 3);
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.aimAngle || 0);
      ctx.fillStyle = '#c0c8d8';
      ctx.fillRect(e.r - 2, -2, 20, 4);
      ctx.restore();
    } else if (e.kind === 'warden') {
      ctx.fillStyle = flash ? '#ffffff' : '#c8c0b0';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a5040'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#8a8070'; ctx.lineWidth = 2;
      for (var ri = -1; ri <= 1; ri++) {
        ctx.beginPath(); ctx.arc(e.x, e.y + ri * 8, e.r - 6, 0.3, Math.PI - 0.3); ctx.stroke();
      }
      ctx.lineWidth = 1;
      ctx.fillStyle = '#aa3333';
      ctx.beginPath(); ctx.arc(e.x - 7, e.y - 6, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x + 7, e.y - 6, 3.5, 0, Math.PI * 2); ctx.fill();
      if (e.state === 'sweep') {
        var arc3 = (e.sweepArc || 120) * Math.PI / 180;
        ctx.fillStyle = 'rgba(255,220,120,0.4)';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.arc(e.x, e.y, 130, e.sweepAngle - arc3 / 2, e.sweepAngle + arc3 / 2);
        ctx.closePath(); ctx.fill();
      }
    }

    var bw = e.r * 2 + 6;
    var bh = 5;
    var bx = e.x - bw / 2;
    var by = e.y - e.r - 12;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx, by, bw, bh);
    var hpFrac = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = hpFrac > 0.5 ? '#4ac04a' : (hpFrac > 0.25 ? '#e0c040' : '#e04040');
    ctx.fillRect(bx, by, bw * hpFrac, bh);
  }

  function drawBossBar(ctx, boss) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var dpr = viewW ? ctx.canvas.width / viewW : 1;
    var w = Math.min(400 * dpr, ctx.canvas.width * 0.6);
    var h = 18 * dpr;
    var x = (ctx.canvas.width - w) / 2;
    var y = 12 * dpr;
    ctx.fillStyle = 'rgba(10,10,16,0.85)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#aa3333'; ctx.lineWidth = 2 * dpr;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.lineWidth = 1;
    var frac = Math.max(0, boss.hp / boss.maxHp);
    ctx.fillStyle = '#aa3333';
    ctx.fillRect(x + 2 * dpr, y + 2 * dpr, (w - 4 * dpr) * frac, h - 4 * dpr);
    ctx.fillStyle = '#ffcccc';
    ctx.font = 'bold ' + Math.round(12 * dpr) + 'px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('The Bone Warden', x + w / 2, y + h + 14 * dpr);
    ctx.restore();
  }

  function drawProjectile(ctx, p) {
    var ang = Math.atan2(p.vy, p.vx);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
    if (p.kind === 'arrow') {
      ctx.strokeStyle = '#d8c8a0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
      ctx.fillStyle = '#d8c8a0';
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(4, -3); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 1;
    } else {
      ctx.fillStyle = '#e8e0d0';
      ctx.fillRect(-6, -2, 12, 4);
      ctx.strokeStyle = '#8a8070'; ctx.lineWidth = 1;
      ctx.strokeRect(-6, -2, 12, 4);
    }
    ctx.restore();
  }

  function drawEntities(ctx, state, time) {
    var player = state.player;
    var enemies = state.enemies || [];
    var projectiles = state.projectiles || [];
    var drops = state.drops || [];
    var particles = state.particles || [];
    var numbers = state.numbers || [];

    if (player) {
      (player.afterimages || []).forEach(function (a) {
        var alpha = (a.life / a.maxLife) * 0.4;
        ctx.fillStyle = 'rgba(120,200,255,' + alpha + ')';
        ctx.beginPath(); ctx.arc(a.x, a.y, player.r, 0, Math.PI * 2); ctx.fill();
      });
    }

    drops.forEach(function (d) {
      var bob = Math.sin(time * 0.005 + d.x * 0.01) * 3;
      if (d.kind === 'gold') {
        ctx.fillStyle = '#e0c060';
        ctx.beginPath(); ctx.arc(d.x, d.y + bob, 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#8a6a20'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(d.x, d.y + bob, 6, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 1;
      } else if (d.kind === 'heart') {
        ctx.fillStyle = '#cc3344';
        ctx.beginPath();
        ctx.moveTo(d.x, d.y + bob + 5);
        ctx.bezierCurveTo(d.x - 8, d.y + bob - 2, d.x - 4, d.y + bob - 8, d.x, d.y + bob - 3);
        ctx.bezierCurveTo(d.x + 4, d.y + bob - 8, d.x + 8, d.y + bob - 2, d.x, d.y + bob + 5);
        ctx.fill();
      } else {
        ctx.fillStyle = '#aa66dd';
        ctx.save(); ctx.translate(d.x, d.y + bob); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-6, -6, 12, 12);
        ctx.strokeStyle = '#663399'; ctx.lineWidth = 1.5;
        ctx.strokeRect(-6, -6, 12, 12);
        ctx.restore();
      }
    });

    particles.forEach(function (p) {
      var alpha = (p.life / p.maxLife) * 0.8;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color || '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size || 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    });

    enemies.forEach(function (e) { drawEnemy(ctx, e, time); });

    projectiles.forEach(function (p) { drawProjectile(ctx, p); });

    if (player) drawPlayer(ctx, player, time);

    var boss = null;
    enemies.forEach(function (e) { if (e.type === 'boss') boss = e; });
    if (boss) drawBossBar(ctx, boss);

    numbers.forEach(function (n) {
      var alpha = Math.min(1, n.life / n.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = n.color || '#ffffff';
      ctx.font = 'bold ' + (n.size || 16) + 'px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(n.text, n.x, n.y);
      ctx.globalAlpha = 1;
    });
  }



  var TOTAL_FLOORS = 9;
  var DASH_SPEED = 640;
  var TURN_SPEED = 3.5;
  var SLASH_CD = 0.34;
  var SLASH_VISUAL = 0.18;
  var ENGAGE_MARGIN = 34;

  var RELIC_ICONS = {
    heavyBlade: '\u2694',
    wideArc: '\u263E',
    swiftDash: '\u27A4',
    bloodThirst: '\u2665',
    stoneHeart: '\u25C6',
    windBoots: '\u224B'
  };

  var overlay = document.getElementById('cryptblade-overlay');
  if (!overlay) return;

  var openBtn = document.getElementById('play-cryptblade');
  var stage = document.getElementById('cryptblade-stage');
  var exitBtn = document.getElementById('cryptblade-exit');
  var pauseBtn = document.getElementById('cryptblade-pause-btn');
  var resumeBtn = document.getElementById('cryptblade-resume');
  var pausedScreen = document.getElementById('cryptblade-paused');
  var canvas = document.getElementById('cryptblade-canvas');
  var ctx = canvas.getContext('2d');
  var viewW = 960;
  var viewH = 600;
  var zoom = 1;

  var hpFill = document.getElementById('cryptblade-hp-fill');
  var hpText = document.getElementById('cryptblade-hp-text');
  var floorText = document.getElementById('cryptblade-floor');
  var goldText = document.getElementById('cryptblade-gold');
  var dashFill = document.getElementById('cryptblade-dash-fill');
  var muteBtn = document.getElementById('cryptblade-mute-btn');
  var titleScreen = document.getElementById('cryptblade-title');
  var startBtn = document.getElementById('cryptblade-start');
  var relicModal = document.getElementById('cryptblade-relic');
  var relicCards = document.getElementById('cryptblade-relic-cards');
  var endScreen = document.getElementById('cryptblade-end');
  var endPanel = endScreen;
  var endTitle = document.getElementById('cryptblade-end-title');
  var endStats = document.getElementById('cryptblade-end-stats');
  var restartBtn = document.getElementById('cryptblade-restart');
  var touchControls = document.getElementById('cryptblade-touch-controls');

  var mode = 'title';
  var floorNum = 1;
  var world = null;
  var state = null;
  var displayRoom = null;
  var engagedRoomId = -1;
  var relics = [];
  var pendingRelic = null;
  var relicPickIsBoss = false;
  var solids = [];
  var freeZones = [];
  var keys = {};
  var attackHeld = false;
  var cam = { x: 0, y: 0 };
  var lastTs = 0;
  var raf = 0;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function angleDiff(a, b) {
    var d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function opposite(s) {
    return s === 'N' ? 'S' : (s === 'S' ? 'N' : (s === 'E' ? 'W' : 'E'));
  }

  function sideNeighbor(room, s) {
    for (var i = 0; i < world.rooms.length; i++) {
      var o = world.rooms[i];
      if (o === room) continue;
      if (s === 'E' && o.y === room.y && Math.abs(o.x - (room.x + room.w + 2)) < 0.01) return o;
      if (s === 'W' && o.y === room.y && Math.abs((o.x + o.w + 2) - room.x) < 0.01) return o;
      if (s === 'S' && o.x === room.x && Math.abs(o.y - (room.y + room.h + 2)) < 0.01) return o;
      if (s === 'N' && o.x === room.x && Math.abs((o.y + o.h + 2) - room.y) < 0.01) return o;
    }
    return null;
  }

  function doorOpen(v) { return !!v && v !== 'locked'; }

  function rebuildGeometry() {
    solids = [];
    freeZones = [];
    if (!world) return;
    var T = world.tile;
    world.rooms.forEach(function (R) {
      var left = R.x * T, top = R.y * T;
      var right = (R.x + R.w) * T, bottom = (R.y + R.h) * T;
      freeZones.push({ x: left + T, y: top + T, w: (R.w - 2) * T, h: (R.h - 2) * T });

      var sides = ['N', 'S', 'E', 'W'];
      sides.forEach(function (s) {
        var open = doorOpen(R.doors[s]);
        if (s === 'N' || s === 'S') {
          var gy0 = (R.x + R.w / 2 - 1) * T;
          var gy1 = (R.x + R.w / 2 + 1) * T;
          var wy = s === 'N' ? top : bottom - T;
          if (open) {
            solids.push({ x: left, y: wy, w: gy0 - left, h: T });
            solids.push({ x: gy1, y: wy, w: right - gy1, h: T });
            freeZones.push({ x: gy0, y: wy, w: gy1 - gy0, h: T });
          } else {
            solids.push({ x: left, y: wy, w: right - left, h: T });
          }
        } else {
          var gx0 = (R.y + R.h / 2 - 1) * T;
          var gx1 = (R.y + R.h / 2 + 1) * T;
          var wx = s === 'W' ? left : right - T;
          if (open) {
            solids.push({ x: wx, y: top, w: T, h: gx0 - top });
            solids.push({ x: wx, y: gx1, w: T, h: bottom - gx1 });
            freeZones.push({ x: wx, y: gx0, w: T, h: gx1 - gx0 });
          } else {
            solids.push({ x: wx, y: top, w: T, h: bottom - top });
          }
        }
      });

      ['E', 'S', 'W', 'N'].forEach(function (s) {
        if (!doorOpen(R.doors[s])) return;
        var n = sideNeighbor(R, s);
        if (!n || !doorOpen(n.doors[opposite(s)])) return;
        if (s === 'E') {
          var y0 = (R.y + R.h / 2 - 1) * T, y1 = (R.y + R.h / 2 + 1) * T;
          freeZones.push({ x: (R.x + R.w) * T, y: y0, w: (n.x - (R.x + R.w)) * T, h: y1 - y0 });
        } else if (s === 'W') {
          var y2 = (R.y + R.h / 2 - 1) * T, y3 = (R.y + R.h / 2 + 1) * T;
          freeZones.push({ x: (n.x + n.w) * T, y: y2, w: (R.x - (n.x + n.w)) * T, h: y3 - y2 });
        } else if (s === 'S') {
          var x0 = (R.x + R.w / 2 - 1) * T, x1 = (R.x + R.w / 2 + 1) * T;
          freeZones.push({ x: x0, y: (R.y + R.h) * T, w: x1 - x0, h: (n.y - (R.y + R.h)) * T });
        } else {
          var x2 = (R.x + R.w / 2 - 1) * T, x3 = (R.x + R.w / 2 + 1) * T;
          freeZones.push({ x: x2, y: (n.y + n.h) * T, w: x3 - x2, h: (R.y - (n.y + n.h)) * T });
        }
      });
    });
  }

  function canBe(px, py) {
    var r = state.player.r;
    var inFree = false;
    for (var i = 0; i < freeZones.length; i++) {
      var z = freeZones[i];
      if (px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h) { inFree = true; break; }
    }
    if (!inFree) return false;
    for (var j = 0; j < solids.length; j++) {
      var s = solids[j];
      if (px > s.x - r && px < s.x + s.w + r && py > s.y - r && py < s.y + s.h + r) return false;
    }
    return true;
  }

  function moveBy(dx, dy) {
    var p = state.player;
    var stuck = !canBe(p.x, p.y);
    if (dx !== 0) {
      var nx = p.x + dx;
      if (stuck || canBe(nx, p.y)) p.x = nx;
    }
    if (dy !== 0) {
      var ny = p.y + dy;
      if (stuck || canBe(p.x, ny)) p.y = ny;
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

  function loadFloor(n) {
    floorNum = n;
    world = generateFloor(n);
    var start = world.rooms[0];
    var p = state.player;
    p.x = (start.x + start.w / 2) * world.tile;
    p.y = (start.y + start.h / 2) * world.tile;
    p.vx = 0; p.vy = 0;
    p.slashTimer = 0;
    p.dashTimer = 0;
    p.dashCd = 0;
    p.invuln = 0.6;
    p.dashDirX = 1; p.dashDirY = 0;
    p.afterimages = [];
    state.enemies = [];
    state.projectiles = [];
    state.drops = [];
    state.particles = [];
    state.numbers = [];
    displayRoom = start;
    state.room = start;
    engagedRoomId = -1;
    rebuildGeometry();
    updateFloorText();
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
      room: null
    };
    loadFloor(1);
    mode = 'playing';
    updateHUD();
  }

  function updateFloorText() {
    if (displayRoom) {
      floorText.textContent = 'Floor ' + floorNum + ' \u2014 Room ' + (displayRoom.id + 1);
    }
  }

  function updateRoomState() {
    var p = state.player;
    var T = world.tile;
    var r = null;
    for (var i = 0; i < world.rooms.length; i++) {
      var R = world.rooms[i];
      if (p.x >= R.x * T && p.x <= (R.x + R.w) * T && p.y >= R.y * T && p.y <= (R.y + R.h) * T) {
        r = R;
        break;
      }
    }
    if (r && r !== displayRoom) {
      displayRoom = r;
      state.room = r;
      updateFloorText();
    }
    if (r && (r.type === 'combat' || r.type === 'boss') && !r.cleared && r.id !== engagedRoomId) {
      if (p.x >= (r.x + 1) * T + ENGAGE_MARGIN && p.x <= (r.x + r.w - 1) * T - ENGAGE_MARGIN &&
          p.y >= (r.y + 1) * T + ENGAGE_MARGIN && p.y <= (r.y + r.h - 1) * T - ENGAGE_MARGIN) {
        engagedRoomId = r.id;
        state.enemies = spawnRoomEnemies(r, floorNum);
        setDoors(r, 'locked');
        if (r.type === 'boss') AudioSys.bossRoar();
        else AudioSys.noise(0.18, 0.3, 350);
      }
    }
  }

  function onRoomCleared(room) {
    room.cleared = true;
    setDoors(room, true);
    AudioSys.unlock();
    pendingRelic = { afterBoss: room.type === 'boss', timer: 1.0 };
    spawnBurst(state.player.x, state.player.y, '#e0c060', 18);
  }

  function checkRoomCleared() {
    var r = displayRoom;
    if (r && (r.type === 'combat' || r.type === 'boss') && !r.cleared &&
        engagedRoomId === r.id && state.enemies.length === 0) {
      onRoomCleared(r);
    }
  }

  function checkStairs() {
    if (!displayRoom || displayRoom.type !== 'stairs') return;
    var T = world.tile;
    var cx = (displayRoom.x + displayRoom.w / 2) * T;
    var cy = (displayRoom.y + displayRoom.h / 2) * T;
    var p = state.player;
    var dx = p.x - cx, dy = p.y - cy;
    if (Math.sqrt(dx * dx + dy * dy) < 40) {
      AudioSys.pickup();
      loadFloor(floorNum + 1);
    }
  }

  function tryDash() {
    if (mode !== 'playing' || !state) return;
    var p = state.player;
    if (p.dashCd > 0 || p.dashTimer > 0) return;
    var dir = ((keys.forward ? 1 : 0) - (keys.reverse ? 1 : 0)) || 1;
    var dx = Math.cos(p.slashAngle) * dir;
    var dy = Math.sin(p.slashAngle) * dir;
    p.dashDirX = dx; p.dashDirY = dy;
    p.dashTimer = 0.16;
    p.dashCd = p.dashCooldown;
    p.invuln = Math.max(p.invuln, 0.22);
    AudioSys.dash();
  }

  function spawnBurst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 180;
      state.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.3 + Math.random() * 0.3,
        maxLife: 0.6,
        color: color,
        size: 2 + Math.random() * 2.5
      });
    }
  }

  function addNumber(x, y, text, color, size) {
    state.numbers.push({
      x: x, y: y, text: text, color: color,
      size: size || 14, vy: -46,
      life: 0.7, maxLife: 0.7
    });
  }

  function killEnemy(index) {
    var e = state.enemies[index];
    state.enemies.splice(index, 1);
    state.player.kills++;
    var color = e.type === 'boss' ? '#ff6644' : (e.kind === 'slime' ? '#66cc66' : '#ddd8c8');
    spawnBurst(e.x, e.y, color, e.type === 'boss' ? 30 : 12);
    state.drops.push({ x: e.x, y: e.y, kind: 'gold', value: 3 + floorNum + Math.floor(Math.random() * 5) });
    if (e.type === 'boss') {
      state.drops.push({ x: e.x + 24, y: e.y, kind: 'gem', value: 50 });
    } else if (Math.random() < 0.22) {
      state.drops.push({ x: e.x + 16, y: e.y + 10, kind: 'heart' });
    }
  }

  function performSlash() {
    var p = state.player;
    p.slashCd = SLASH_CD;
    p.slashTimer = SLASH_VISUAL;
    AudioSys.slash();
    var arc = (p.slashArc || 75) * Math.PI / 180;
    var range = p.slashRange || 58;
    var hitAny = false;
    for (var i = state.enemies.length - 1; i >= 0; i--) {
      var e = state.enemies[i];
      var dx = e.x - p.x, dy = e.y - p.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > range + e.r) continue;
      var ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, p.slashAngle)) > arc / 2) continue;
      hitAny = true;
      e.hp -= p.damage;
      e.flash = 0.12;
      e.x += Math.cos(ang) * 10;
      e.y += Math.sin(ang) * 10;
      addNumber(e.x, e.y - e.r - 10, String(p.damage), '#ffd24a', 15);
      if (p.lifesteal > 0) p.hp = Math.min(p.maxHp, p.hp + p.lifesteal);
      spawnBurst(e.x, e.y, '#ff8866', 6);
      if (e.hp <= 0) killEnemy(i);
    }
    if (hitAny) AudioSys.hit();
  }

  function updatePlayer(dt) {
    var p = state.player;
    p.slashCd = Math.max(0, p.slashCd - dt);
    p.slashTimer = Math.max(0, p.slashTimer - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);

    var turn = (keys.turnRight ? 1 : 0) - (keys.turnLeft ? 1 : 0);
    if (turn) p.slashAngle += turn * TURN_SPEED * dt;

    var forward = (keys.forward ? 1 : 0) - (keys.reverse ? 1 : 0);

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      moveBy(p.dashDirX * DASH_SPEED * dt, p.dashDirY * DASH_SPEED * dt);
      p.afterimages.push({ x: p.x, y: p.y, life: 0.22, maxLife: 0.22 });
    } else if (forward) {
      moveBy(Math.cos(p.slashAngle) * forward * p.moveSpeed * dt,
             Math.sin(p.slashAngle) * forward * p.moveSpeed * dt);
    }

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
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 100 && dist > 1) {
        var sp = 320 * dt;
        d.x += (dx / dist) * sp;
        d.y += (dy / dist) * sp;
      }
      if (dist < p.r + 10) {
        if (d.kind === 'heart') {
          p.hp = Math.min(p.maxHp, p.hp + 15);
          addNumber(p.x, p.y - 26, '+15', '#e05566', 12);
        } else {
          p.gold += d.value;
          addNumber(p.x, p.y - 26, '+' + d.value, '#e0c060', 12);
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
    updatePlayer(dt);
    var hpBefore = state.player.hp;
    updateEnemies(dt, state);
    if (state.player.hp < hpBefore) {
      spawnBurst(state.player.x, state.player.y, '#d43a3a', 10);
    }
    updateDrops(dt);
    updateParticles(dt);
    updateRoomState();
    checkRoomCleared();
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
    if (state.player.hp <= 0) {
      state.player.hp = 0;
      showEnd(false);
      return;
    }
    updateHUD();
  }

  function updateHUD() {
    if (!state || !state.player) return;
    var p = state.player;
    var frac = clamp(p.hp / p.maxHp, 0, 1);
    hpFill.style.width = (frac * 100) + '%';
    hpText.textContent = Math.max(0, Math.ceil(p.hp)) + ' / ' + p.maxHp;
    goldText.textContent = p.gold + ' gold';
    var dashFrac = p.dashCooldown > 0 ? 1 - clamp(p.dashCd / p.dashCooldown, 0, 1) : 1;
    dashFill.style.width = (dashFrac * 100) + '%';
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
    relicPickIsBoss = isBoss;
    relicCards.innerHTML = '';
    var pool = shuffle(RELICS.slice());
    pool.slice(0, 3).forEach(function (relic) {
      var card = document.createElement('div');
      card.className = 'cryptblade-relic-card';
      var icon = document.createElement('div');
      icon.className = 'cryptblade-relic-icon';
      icon.textContent = RELIC_ICONS[relic.id] || '\u2726';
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
    endTitle.textContent = victory ? 'Victory' : 'You Died';
    endPanel.classList.remove('victory', 'defeat');
    endPanel.classList.add(victory ? 'victory' : 'defeat');
    endStats.innerHTML = '';
    addStat('Floor Reached', (victory ? TOTAL_FLOORS : floorNum) + ' / ' + TOTAL_FLOORS);
    addStat('Enemies Slain', String(state.player.kills));
    addStat('Gold Collected', state.player.gold + ' gold');
    addStat('Relics Claimed', String(relics.length));
    endScreen.classList.remove('hidden');
  }

  function draw(ts) {
    ctx.fillStyle = '#0d0d14';
    ctx.fillRect(0, 0, viewW, viewH);
    if (!state || !world || !displayRoom) return;
    var p = state.player;
    var T = world.tile;

    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    world.rooms.forEach(function (R) {
      minX = Math.min(minX, R.x);
      minY = Math.min(minY, R.y);
      maxX = Math.max(maxX, R.x + R.w);
      maxY = Math.max(maxY, R.y + R.h);
    });
    var wx0 = minX * T, wy0 = minY * T;
    var wx1 = maxX * T, wy1 = maxY * T;
    var visW = viewW / zoom, visH = viewH / zoom;
    cam.x = clamp(p.x - visW / 2, wx0, Math.max(wx0, wx1 - visW));
    cam.y = clamp(p.y - visH / 2, wy0, Math.max(wy0, wy1 - visH));

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(Math.round(-cam.x), Math.round(-cam.y));
    world.rooms.forEach(function (R) { drawRoom(ctx, R, ts); });
    drawEntities(ctx, state, ts);
    ctx.restore();

    var mmScale = viewW < 500 ? 0.6 : 1;
    ctx.save();
    ctx.translate(Math.max(8, viewW / 2 - 70 * mmScale), 8);
    ctx.scale(mmScale, mmScale);
    drawMinimap(ctx, world, displayRoom.id);
    ctx.restore();
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (mode === 'playing') update(dt);
    draw(ts);
    raf = requestAnimationFrame(frame);
  }

  function toggleMute() {
    var m = AudioSys.toggleMute();
    muteBtn.textContent = 'Sound: ' + (m ? 'Off' : 'On');
  }

  startBtn.addEventListener('click', function () {
    AudioSys.ensure();
    titleScreen.classList.add('hidden');
    newRun();
  });

  restartBtn.addEventListener('click', function () {
    endScreen.classList.add('hidden');
    newRun();
  });

  muteBtn.addEventListener('click', toggleMute);

  window.addEventListener('keydown', function (e) {
    if (overlay.classList.contains('hidden')) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'escape') { closePanel(); return; }
    if (k === 'p' && !e.repeat) { pauseResume(); return; }
    if (mode !== 'playing' && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd'].indexOf(k) !== -1) return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'm'].indexOf(k) !== -1) {
      e.preventDefault();
    }
    if (k === 'w' || k === 'arrowup') keys.forward = true;
    else if (k === 's' || k === 'arrowdown') keys.reverse = true;
    else if (k === 'a' || k === 'arrowleft') keys.turnLeft = true;
    else if (k === 'd' || k === 'arrowright') keys.turnRight = true;
    else if (k === ' ') attackHeld = true;
    else if (k === 'shift') { if (!e.repeat) tryDash(); }
    else if (k === 'm') { if (!e.repeat) toggleMute(); }
  });

  window.addEventListener('keyup', function (e) {
    if (overlay.classList.contains('hidden')) return;
    var k = (e.key || '').toLowerCase();
    if (k === 'w' || k === 'arrowup') keys.forward = false;
    else if (k === 's' || k === 'arrowdown') keys.reverse = false;
    else if (k === 'a' || k === 'arrowleft') keys.turnLeft = false;
    else if (k === 'd' || k === 'arrowright') keys.turnRight = false;
    else if (k === ' ') attackHeld = false;
  });

  canvas.addEventListener('mousedown', function (e) {
    if (overlay.classList.contains('hidden') || mode !== 'playing') return;
    if (e.button === 0) attackHeld = true;
  });

  window.addEventListener('mouseup', function () {
    attackHeld = false;
  });

  function bindTouchButton(el) {
    function press(e) {
      e.preventDefault();
      if (el.getAttribute('data-action') === 'dash') { tryDash(); return; }
      if (el.getAttribute('data-key')) keys[el.getAttribute('data-key')] = true;
      if (el.getAttribute('data-action') === 'attack') attackHeld = true;
      el.classList.add('active');
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    }
    function release(e) {
      if (e) e.preventDefault();
      if (el.getAttribute('data-key')) keys[el.getAttribute('data-key')] = false;
      if (el.getAttribute('data-action') === 'attack') attackHeld = false;
      el.classList.remove('active');
    }
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  if (touchControls) {
    var touchBtns = touchControls.querySelectorAll('.cryptblade-touch-btn');
    for (var ti = 0; ti < touchBtns.length; ti++) bindTouchButton(touchBtns[ti]);
  }

  window.addEventListener('blur', function () {
    keys = {};
    attackHeld = false;
    if (touchControls) {
      var activeBtns = touchControls.querySelectorAll('.cryptblade-touch-btn.active');
      for (var bi = 0; bi < activeBtns.length; bi++) activeBtns[bi].classList.remove('active');
    }
  });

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

  function resize() {
    if (overlay.classList.contains('hidden')) return;
    var rect = stage.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    viewW = Math.max(120, Math.round(rect.width));
    viewH = Math.max(120, Math.round(rect.height));
    // Fit ~16 tiles across and ~10 tiles tall, whatever the stage size.
    zoom = clamp(Math.min(viewH / (10 * TILE), viewW / (16 * TILE)), 0.4, 3);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    keys = {};
    attackHeld = false;
    pauseBtn.textContent = 'Resume';
    pausedScreen.classList.remove('hidden');
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    pauseBtn.textContent = 'Pause';
    pausedScreen.classList.add('hidden');
    lastTs = 0;
  }

  function pauseResume() {
    if (mode === 'paused') resumeGame();
    else if (mode === 'playing') pauseGame();
  }

  function openPanel() {
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    mode = 'title';
    keys = {};
    attackHeld = false;
    state = null;
    world = null;
    displayRoom = null;
    titleScreen.classList.remove('hidden');
    relicModal.classList.add('hidden');
    pausedScreen.classList.add('hidden');
    endScreen.classList.add('hidden');
    pauseBtn.textContent = 'Pause';
    resize();
    startLoop();
  }

  function closePanel() {
    stopLoop();
    keys = {};
    attackHeld = false;
    mode = 'idle';
    overlay.classList.add('hidden');
    document.body.classList.remove('game-open');
  }

  openBtn.addEventListener('click', openPanel);
  exitBtn.addEventListener('click', closePanel);
  pauseBtn.addEventListener('click', pauseResume);
  resumeBtn.addEventListener('click', resumeGame);

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(resize).observe(stage);
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && mode === 'playing') pauseGame();
  });
})();
