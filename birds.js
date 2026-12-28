(function (root) {
  'use strict';

  /* Birds — combinatory-logic puzzles.
     Normal-order reduction (leftmost outermost). Player expressions are
     left-associative lists of birds and packed groups. */

  const BIRDS = {
    S: { name: 'Starling', rule: 'S x y z  →  x z (y z)', blurb: 'Copies the third argument and hands it to both of the first two.' },
    K: { name: 'Kestrel', rule: 'K x y  →  x', blurb: 'Keeps the first argument and discards the second.' },
    I: { name: 'Identity', rule: 'I x  →  x', blurb: 'Returns its argument unchanged.' },
    C: { name: 'Cardinal', rule: 'C x y z  →  x z y', blurb: 'Swaps the last two arguments.' },
    B: { name: 'Bluebird', rule: 'B x y z  →  x (y z)', blurb: 'Composes: applies y to z, then x to that result.' },
    W: { name: 'Warbler', rule: 'W x y  →  x y y', blurb: 'Duplicates its second argument.' },
    M: { name: 'Mockingbird', rule: 'M x  →  x x', blurb: 'Feeds an argument to itself.' }
  };

  const ARITY = { I: 1, K: 2, S: 3, C: 3, B: 3, W: 2, M: 1 };

  const CAPTION = {
    S: 'Starling copies the third argument.',
    K: 'Kestrel keeps the first argument and drops the second.',
    I: 'Identity returns its argument unchanged.',
    C: 'Cardinal swaps the last two arguments.',
    B: 'Bluebird composes the next two arguments.',
    W: 'Warbler duplicates its second argument.',
    M: 'Mockingbird feeds the argument to itself.'
  };

  let seq = 1;
  function nid() {
    seq += 1;
    return 'b' + seq;
  }

  function comb(name, id) {
    return { t: 'comb', name: name, id: id || nid() };
  }
  function atom(name, id) {
    return { t: 'atom', name: name, id: id || nid() };
  }
  function app(fn, arg) {
    return { t: 'app', fn: fn, arg: arg };
  }

  function cloneFresh(term) {
    if (term.t === 'app') return app(cloneFresh(term.fn), cloneFresh(term.arg));
    return { t: term.t, name: term.name, id: nid() };
  }

  function cloneKeep(term) {
    if (term.t === 'app') return app(cloneKeep(term.fn), cloneKeep(term.arg));
    return { t: term.t, name: term.name, id: term.id };
  }

  function spine(term) {
    const args = [];
    let head = term;
    while (head.t === 'app') {
      args.unshift(head.arg);
      head = head.fn;
    }
    return { head: head, args: args };
  }

  function show(term) {
    if (term.t !== 'app') return term.name;
    const left = show(term.fn);
    const right = term.arg.t === 'app' ? '(' + show(term.arg) + ')' : term.arg.name;
    return left + ' ' + right;
  }

  function equal(a, b) {
    if (!a || !b || a.t !== b.t) return false;
    if (a.t === 'app') return equal(a.fn, b.fn) && equal(a.arg, b.arg);
    return a.name === b.name;
  }

  function applyRule(head, args) {
    const n = head.name;
    if (n === 'I') return cloneKeep(args[0]);
    if (n === 'K') return cloneKeep(args[0]);
    if (n === 'S') {
      return app(
        app(cloneKeep(args[0]), cloneKeep(args[2])),
        app(cloneKeep(args[1]), cloneFresh(args[2]))
      );
    }
    if (n === 'C') return app(app(cloneKeep(args[0]), cloneKeep(args[2])), cloneKeep(args[1]));
    if (n === 'B') return app(cloneKeep(args[0]), app(cloneKeep(args[1]), cloneKeep(args[2])));
    if (n === 'W') return app(app(cloneKeep(args[0]), cloneKeep(args[1])), cloneFresh(args[1]));
    if (n === 'M') return app(cloneKeep(args[0]), cloneFresh(args[0]));
    return null;
  }

  function locate(term) {
    if (!term || term.t !== 'app') return null;
    const walked = spine(term);
    const head = walked.head;
    const args = walked.args;
    if (head.t === 'comb' && ARITY[head.name] && args.length >= ARITY[head.name]) {
      return { head: head, args: args, need: ARITY[head.name] };
    }
    const inHead = locate(head);
    if (inHead) return inHead;
    for (let i = 0; i < args.length; i++) {
      const inner = locate(args[i]);
      if (inner) return inner;
    }
    return null;
  }

  function reduceOnce(term) {
    if (!term || term.t !== 'app') return null;
    const walked = spine(term);
    const head = walked.head;
    const args = walked.args;
    if (head.t === 'comb' && ARITY[head.name] && args.length >= ARITY[head.name]) {
      const need = ARITY[head.name];
      let next = applyRule(head, args.slice(0, need));
      for (let i = need; i < args.length; i++) next = app(next, args[i]);
      return next;
    }
    const newHead = reduceOnce(head);
    if (newHead) {
      let next = newHead;
      for (let i = 0; i < args.length; i++) next = app(next, args[i]);
      return next;
    }
    for (let i = 0; i < args.length; i++) {
      const nextArg = reduceOnce(args[i]);
      if (nextArg) {
        let next = head;
        for (let j = 0; j < args.length; j++) next = app(next, j === i ? nextArg : args[j]);
        return next;
      }
    }
    return null;
  }

  function reduceFully(term, limit) {
    let cur = cloneKeep(term);
    const steps = [cloneKeep(cur)];
    const cap = limit || 400;
    for (let i = 0; i < cap; i++) {
      const next = reduceOnce(cur);
      if (!next) return { term: cur, steps: steps, done: true };
      cur = next;
      steps.push(cloneKeep(cur));
    }
    return { term: cur, steps: steps, done: false };
  }

  function parseExpr(src) {
    const tokens = String(src).replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/).filter(Boolean);
    let i = 0;
    function parseAtom() {
      const tok = tokens[i++];
      if (tok === '(') {
        const inner = parseSeq();
        if (tokens[i++] !== ')') throw new Error('Unbalanced parentheses');
        return inner;
      }
      if (tok && tok.length === 1 && BIRDS[tok]) return comb(tok);
      return atom(tok);
    }
    function parseSeq() {
      let term = parseAtom();
      while (i < tokens.length && tokens[i] !== ')') term = app(term, parseAtom());
      return term;
    }
    if (!tokens.length) return null;
    const term = parseSeq();
    if (i !== tokens.length) throw new Error('Could not parse expression');
    return term;
  }

  function itemTerm(item) {
    if (item.kind === 'group') return compileItems(item.items);
    return comb(item.name, item.id);
  }

  function compileItems(items) {
    if (!items || !items.length) return null;
    let term = itemTerm(items[0]);
    if (!term) return null;
    for (let i = 1; i < items.length; i++) {
      const next = itemTerm(items[i]);
      if (!next) return null;
      term = app(term, next);
    }
    return term;
  }

  function applyArgs(term, argSpecs) {
    let next = cloneKeep(term);
    for (let i = 0; i < argSpecs.length; i++) {
      const spec = argSpecs[i];
      const arg = typeof spec === 'string' && BIRDS[spec]
        ? comb(spec)
        : (typeof spec === 'string' && /[ ()]/.test(spec) ? parseExpr(spec) : (typeof spec === 'string' ? atom(spec) : spec));
      next = app(next, cloneFresh(arg));
    }
    return next;
  }

  function churchDepth(term, fname) {
    let depth = 0;
    let cur = term;
    while (cur && cur.t === 'app') {
      const walked = spine(cur);
      if (walked.head.t === 'atom' && walked.head.name === fname && walked.args.length >= 1) {
        depth += 1;
        cur = walked.args[0];
        continue;
      }
      break;
    }
    return depth;
  }

  function checkFixedPoint(player, limit) {
    let cur = app(cloneKeep(player), atom('step'));
    let best = churchDepth(cur, 'step');
    const cap = limit || 80;
    for (let i = 0; i < cap; i++) {
      best = Math.max(best, churchDepth(cur, 'step'));
      if (best >= 3) return { ok: true, depth: best, steps: i };
      const next = reduceOnce(cur);
      if (!next) break;
      cur = next;
    }
    best = Math.max(best, churchDepth(cur, 'step'));
    return { ok: best >= 3, depth: best, term: cur };
  }

  const CHALLENGES = [
    {
      id: 'identity',
      title: 'The Identity',
      goal: 'Build a combination that returns its argument unchanged.',
      birds: ['S', 'K'],
      pack: false,
      parts: [
        {
          id: 'id',
          label: 'Identity',
          prompt: 'Your birds will be applied to a seed. The seed should come back alone.',
          tests: [
            { args: ['apple'], expect: 'apple' },
            { args: ['nest'], expect: 'nest' }
          ]
        }
      ]
    },
    {
      id: 'reverse',
      title: 'Reverse two arguments',
      goal: 'Make a bird that takes two values and hands them back in the opposite order.',
      birds: ['S', 'K', 'I', 'C'],
      pack: false,
      parts: [
        {
          id: 'rev',
          label: 'Reverse',
          prompt: 'Applied to left then right, the result should read right left.',
          tests: [
            { args: ['left', 'right'], expect: 'right left' },
            { args: ['red', 'blue'], expect: 'blue red' }
          ]
        }
      ]
    },
    {
      id: 'duplicate',
      title: 'Duplicate an argument',
      goal: 'Make a bird that repeats one argument twice.',
      birds: ['S', 'K', 'I', 'W'],
      pack: false,
      parts: [
        {
          id: 'dup',
          label: 'Duplicate',
          prompt: 'Applied to a seed, the seed should appear twice.',
          tests: [
            { args: ['seed'], expect: 'seed seed' },
            { args: ['echo'], expect: 'echo echo' }
          ]
        }
      ]
    },
    {
      id: 'booleans',
      title: 'Boolean values',
      goal: 'Church booleans choose between two later arguments. True keeps the first choice. False keeps the second.',
      birds: ['S', 'K', 'I'],
      pack: false,
      parts: [
        {
          id: 'true',
          label: 'True',
          prompt: 'Applied to red then blue, True should return red.',
          tests: [{ args: ['red', 'blue'], expect: 'red' }]
        },
        {
          id: 'false',
          label: 'False',
          prompt: 'Applied to red then blue, False should return blue.',
          tests: [{ args: ['red', 'blue'], expect: 'blue' }]
        }
      ]
    },
    {
      id: 'logic',
      title: 'NOT, AND, and OR',
      goal: 'Use birds to invert and combine Church booleans. True is the Kestrel. False is Kestrel then Identity. After your combinator, each test applies red then blue so the chosen value is visible.',
      birds: ['S', 'K', 'I', 'C'],
      pack: true,
      parts: [
        {
          id: 'not',
          label: 'NOT',
          prompt: 'NOT True should act like False. NOT False should act like True.',
          tests: [
            { args: ['K', 'red', 'blue'], expect: 'blue' },
            { args: ['K I', 'red', 'blue'], expect: 'red' }
          ]
        },
        {
          id: 'and',
          label: 'AND',
          prompt: 'AND is True only when both inputs are True.',
          tests: [
            { args: ['K', 'K', 'red', 'blue'], expect: 'red' },
            { args: ['K', 'K I', 'red', 'blue'], expect: 'blue' },
            { args: ['K I', 'K', 'red', 'blue'], expect: 'blue' },
            { args: ['K I', 'K I', 'red', 'blue'], expect: 'blue' }
          ]
        },
        {
          id: 'or',
          label: 'OR',
          prompt: 'OR is True when either input is True.',
          tests: [
            { args: ['K', 'K', 'red', 'blue'], expect: 'red' },
            { args: ['K', 'K I', 'red', 'blue'], expect: 'red' },
            { args: ['K I', 'K', 'red', 'blue'], expect: 'red' },
            { args: ['K I', 'K I', 'red', 'blue'], expect: 'blue' }
          ]
        }
      ]
    },
    {
      id: 'numerals',
      title: 'Church numerals',
      goal: 'A Church numeral n applies a function n times. Zero ignores the function. One applies it once.',
      birds: ['S', 'K', 'I', 'B'],
      pack: true,
      parts: [
        {
          id: 'zero',
          label: '0',
          prompt: 'Applied to f and x, zero returns x.',
          tests: [{ args: ['f', 'x'], expect: 'x' }]
        },
        {
          id: 'one',
          label: '1',
          prompt: 'Applied to f and x, one returns f x.',
          tests: [{ args: ['f', 'x'], expect: 'f x' }]
        },
        {
          id: 'two',
          label: '2',
          prompt: 'Applied to f and x, two returns f (f x).',
          tests: [{ args: ['f', 'x'], expect: 'f (f x)' }]
        },
        {
          id: 'three',
          label: '3',
          prompt: 'Applied to f and x, three returns f (f (f x)). Pack a group when a piece must stay together.',
          tests: [{ args: ['f', 'x'], expect: 'f (f (f x))' }]
        }
      ]
    },
    {
      id: 'addition',
      title: 'Addition',
      goal: 'Build plus, so two Church numerals add. One successor step is the Starling followed by the Bluebird.',
      birds: ['S', 'K', 'I', 'B', 'C'],
      pack: true,
      parts: [
        {
          id: 'plus',
          label: 'plus',
          prompt: 'plus one two, then f and x, should apply f three times.',
          tests: [
            { args: ['I', 'S B I', 'f', 'x'], expect: 'f (f (f x))' },
            { args: ['S B I', 'S B (S B I)', 'f', 'x'], expect: 'f (f (f (f (f x))))' },
            { args: ['K I', 'I', 'f', 'x'], expect: 'f x' },
            { args: ['K I', 'K I', 'f', 'x'], expect: 'x' }
          ]
        }
      ]
    },
    {
      id: 'recursion',
      title: 'Discover recursion',
      goal: 'Make a bird that feeds an argument to itself. Self-application is the seed of recursion.',
      birds: ['S', 'I'],
      pack: false,
      parts: [
        {
          id: 'self',
          label: 'Self-apply',
          prompt: 'Applied to nest, the result should be nest nest.',
          tests: [
            { args: ['nest'], expect: 'nest nest' },
            { args: ['song'], expect: 'song song' }
          ]
        }
      ]
    },
    {
      id: 'fixedpoint',
      title: 'Fixed-point combinator',
      goal: 'Build Y so that Y step behaves like step applied to (Y step), and that unrolling keeps going. Watch the copies of step pile up.',
      birds: ['S', 'K', 'I', 'M'],
      pack: true,
      parts: [
        {
          id: 'y',
          label: 'Y',
          prompt: 'Apply your combinator to step. Success means step keeps being applied to another copy of the same work.',
          tests: [{ args: ['step'], expect: null, fixedPoint: true }]
        }
      ]
    }
  ];

  const HINTS = {
    identity: 'Try the Starling, then two Kestrels. S copies the seed; each Kestrel can keep that copy and drop a spare.',
    reverse: 'The Cardinal swaps its last two arguments. Pair it with Identity so the function being swapped is “do nothing”.',
    duplicate: 'The Warbler repeats its second argument. Identity can be the function that receives the repeated seed.',
    booleans: 'True can be a single Kestrel. False can be Kestrel applied to Identity: the first choice is ignored.',
    logic: 'NOT can send a boolean the two choices in reverse order. AND and OR are short Starling patterns: S S K and S I I.',
    numerals: 'Zero is K I. One is I. Two is S B I. For three, pack S B I, then put S B in front of that group.',
    addition: 'plus m n = m (S B) n. The Cardinal and Identity can feed the successor bird S B to the first numeral.',
    recursion: 'S I I takes one argument and applies it to itself.',
    fixedpoint: 'A compact Y is S (K (S I I)) (S (S (K S) K) (K (S I I))). Pack each inner group before placing it.'
  };

  function runTest(player, test) {
    if (test.fixedPoint) return checkFixedPoint(player, 90);
    const applied = applyArgs(player, test.args);
    const reduced = reduceFully(applied, 400);
    if (!reduced.done) return { ok: false, reason: 'diverge', got: show(reduced.term), steps: reduced.steps };
    const expect = parseExpr(test.expect);
    const ok = equal(reduced.term, expect);
    return { ok: ok, got: show(reduced.term), expect: test.expect, steps: reduced.steps, applied: applied };
  }

  function checkPart(player, part) {
    const results = [];
    for (let i = 0; i < part.tests.length; i++) {
      const result = runTest(player, part.tests[i]);
      results.push(result);
      if (!result.ok) return { ok: false, results: results };
    }
    return { ok: true, results: results };
  }

  const Engine = {
    BIRDS: BIRDS,
    CHALLENGES: CHALLENGES,
    HINTS: HINTS,
    comb: comb,
    atom: atom,
    app: app,
    show: show,
    equal: equal,
    parseExpr: parseExpr,
    compileItems: compileItems,
    reduceOnce: reduceOnce,
    reduceFully: reduceFully,
    locate: locate,
    applyArgs: applyArgs,
    runTest: runTest,
    checkPart: checkPart,
    checkFixedPoint: checkFixedPoint,
    churchDepth: churchDepth,
    CAPTION: CAPTION
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
  }
  root.BirdsEngine = Engine;

  if (typeof document === 'undefined') return;

  const overlay = document.getElementById('birds-overlay');
  if (!overlay) return;

  const STORE_KEY = 'quicknotes.birds.v1';
  const openBtn = document.getElementById('open-birds');
  const exitBtn = document.getElementById('birds-exit');
  const progressEl = document.getElementById('birds-progress');
  const titleEl = document.getElementById('birds-title');
  const goalEl = document.getElementById('birds-goal');
  const promptEl = document.getElementById('birds-prompt');
  const partsEl = document.getElementById('birds-parts');
  const mapEl = document.getElementById('birds-map');
  const stageEl = document.getElementById('birds-stage');
  const captionEl = document.getElementById('birds-caption');
  const exprEl = document.getElementById('birds-expr');
  const paletteEl = document.getElementById('birds-palette');
  const playBtn = document.getElementById('birds-play');
  const clearBtn = document.getElementById('birds-clear');
  const packBtn = document.getElementById('birds-pack');
  const hintBtn = document.getElementById('birds-hint');
  const winEl = document.getElementById('birds-win');
  const replayBtn = document.getElementById('birds-replay');
  const nextBtn = document.getElementById('birds-next');
  const confettiEl = document.getElementById('birds-confetti');
  const messageEl = document.getElementById('birds-message');
  const messageTitle = document.getElementById('birds-message-title');
  const messageText = document.getElementById('birds-message-text');
  const messageAction = document.getElementById('birds-message-action');

  const G = {
    mode: 'idle',
    challenge: 0,
    part: 0,
    items: [],
    caret: 0,
    solved: {},
    playing: false,
    playToken: 0,
    drag: null,
    reduceMotion: false,
    holdingResult: false,
    confettiRaf: 0
  };

  const PACE = {
    intro: 900,
    seed: 800,
    hold: 1100,
    highlight: 900,
    leave: 460,
    settle: 900,
    finish: 1400
  };

  function clampCaret() {
    if (G.caret < 0) G.caret = 0;
    if (G.caret > G.items.length) G.caret = G.items.length;
  }

  function readStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (err) {
      return {};
    }
  }

  function writeStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        solved: G.solved,
        challenge: G.challenge,
        part: G.part
      }));
    } catch (err) {
      /* storage unavailable */
    }
  }

  function partKey(challenge, part) {
    return challenge.id + ':' + part.id;
  }

  function challengeSolved(challenge) {
    return challenge.parts.every(function (part) {
      return !!G.solved[partKey(challenge, part)];
    });
  }

  function unlockedIndex(index) {
    if (index <= 0) return true;
    return challengeSolved(CHALLENGES[index - 1]);
  }

  function currentChallenge() {
    return CHALLENGES[G.challenge];
  }

  function currentPart() {
    return currentChallenge().parts[G.part];
  }

  function leafCount(items) {
    let n = 0;
    for (let i = 0; i < items.length; i++) {
      n += items[i].kind === 'group' ? leafCount(items[i].items) : 1;
    }
    return n;
  }

  function newBird(name) {
    return { kind: 'bird', name: name, id: nid() };
  }

  function renderMap() {
    mapEl.innerHTML = '';
    CHALLENGES.forEach(function (challenge, index) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'birds-map-btn';
      btn.textContent = String(index + 1);
      btn.setAttribute('aria-label', challenge.title);
      if (index === G.challenge) btn.classList.add('is-current');
      if (challengeSolved(challenge)) btn.classList.add('is-solved');
      if (!unlockedIndex(index)) {
        btn.disabled = true;
        btn.classList.add('is-locked');
      }
      btn.addEventListener('click', function () {
        if (!unlockedIndex(index) || G.playing) return;
        G.challenge = index;
        G.part = 0;
        G.items = [];
        G.caret = 0;
        writeStore();
        hideMessage();
        hideWin();
        renderAll();
      });
      mapEl.append(btn);
    });
  }

  function renderParts() {
    const challenge = currentChallenge();
    partsEl.innerHTML = '';
    if (challenge.parts.length < 2) {
      partsEl.classList.add('hidden');
      return;
    }
    partsEl.classList.remove('hidden');
    challenge.parts.forEach(function (part, index) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'birds-part-btn';
      btn.textContent = part.label;
      if (index === G.part) btn.classList.add('is-current');
      if (G.solved[partKey(challenge, part)]) btn.classList.add('is-solved');
      btn.addEventListener('click', function () {
        if (G.playing) return;
        G.part = index;
        G.items = [];
        G.caret = 0;
        writeStore();
        renderAll();
      });
      partsEl.append(btn);
    });
  }

  function groupLabel(item) {
    if (item.kind === 'bird') return item.name;
    return '(' + item.items.map(groupLabel).join(' ') + ')';
  }

  function caretButton(index) {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'birds-caret' + (G.caret === index ? ' is-active' : '');
    slot.dataset.caret = String(index);
    slot.textContent = G.caret === index ? '?' : '';
    slot.setAttribute('aria-label', 'Insert birds here');
    slot.addEventListener('click', function () {
      if (G.playing) return;
      G.caret = index;
      renderExpr();
    });
    return slot;
  }

  function renderExpr() {
    clampCaret();
    exprEl.innerHTML = '';
    exprEl.append(caretButton(0));
    G.items.forEach(function (item, index) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'birds-chip' + (item.kind === 'group' ? ' is-group' : ' bird-' + item.name);
      chip.textContent = groupLabel(item);
      chip.dataset.index = String(index);
      chip.setAttribute('aria-label', item.kind === 'group' ? 'Packed group ' + groupLabel(item) : BIRDS[item.name].name);
      bindChip(chip, index);
      exprEl.append(chip);
      exprEl.append(caretButton(index + 1));
    });
    renderGivenArgs();
  }

  function givenLabel(spec) {
    if (typeof spec !== 'string') return String(spec);
    if (/[ ()]/.test(spec)) {
      try {
        return show(parseExpr(spec));
      } catch (err) {
        return spec;
      }
    }
    return spec;
  }

  function renderGivenArgs() {
    const tests = currentPart().tests;
    const args = tests && tests[0] ? tests[0].args : [];
    for (let i = 0; i < args.length; i++) {
      const given = document.createElement('span');
      given.className = 'birds-given';
      given.textContent = givenLabel(args[i]);
      given.setAttribute('aria-label', 'Given value ' + given.textContent);
      exprEl.append(given);
    }
  }

  function renderPalette() {
    const challenge = currentChallenge();
    paletteEl.innerHTML = '';
    challenge.birds.forEach(function (letter) {
      const bird = BIRDS[letter];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'birds-bird bird-' + letter;
      btn.innerHTML = '<span class="birds-letter">' + letter + '</span><span class="birds-name">' + bird.name + '</span>';
      btn.setAttribute('aria-label', bird.name + '. ' + bird.rule);
      btn.title = bird.rule + ' — ' + bird.blurb;
        btn.addEventListener('click', function () {
        if (G.playing) return;
        if (leafCount(G.items) >= 28) return;
        clampCaret();
        hideWin();
        G.items.splice(G.caret, 0, newBird(letter));
        G.caret += 1;
        renderExpr();
        showIdleStage();
      });
      paletteEl.append(btn);
    });
    packBtn.classList.toggle('hidden', !challenge.pack);
  }

  function renderHud() {
    const solvedCount = CHALLENGES.filter(challengeSolved).length;
    progressEl.textContent = solvedCount + ' / ' + CHALLENGES.length;
    titleEl.textContent = currentChallenge().title;
    goalEl.textContent = currentChallenge().goal;
    promptEl.textContent = currentPart().prompt;
  }

  function showIdleStage() {
    stageEl.innerHTML = '';
    const compiled = compileItems(G.items);
    const line = document.createElement('div');
    line.className = 'birds-term';
    line.textContent = compiled ? 'Press Play to watch the reduction.' : 'Arrange birds, then press Play.';
    line.classList.add('is-idle');
    stageEl.append(line);
    captionEl.textContent = 'The stage shows the reduction. Build the expression below.';
  }

  function paintTerm(host, term, redexIds, arrivingIds) {
    host.innerHTML = '';
    const bits = [];
    flatten(term, bits, true);
    bits.forEach(function (bit) {
      const el = document.createElement('span');
      if (bit.kind === 'gap') {
        el.className = 'birds-gap';
        el.textContent = ' ';
      } else if (bit.kind === 'paren') {
        el.className = 'birds-paren';
        el.textContent = bit.text;
      } else {
        el.className = 'birds-token' + (bit.t === 'atom' ? ' is-atom' : ' bird-' + bit.name);
        el.dataset.id = bit.id;
        el.textContent = bit.name;
        if (redexIds && redexIds[bit.id]) el.classList.add('is-redex');
        if (arrivingIds && arrivingIds[bit.id]) el.classList.add('is-arriving');
      }
      host.append(el);
    });
  }

  function flatten(term, out, top) {
    if (term.t !== 'app') {
      out.push(term);
      return;
    }
    flatten(term.fn, out, false);
    out.push({ kind: 'gap' });
    if (term.arg.t === 'app') {
      out.push({ kind: 'paren', text: '(' });
      flatten(term.arg, out, true);
      out.push({ kind: 'paren', text: ')' });
    } else {
      flatten(term.arg, out, true);
    }
  }

  function collectIds(term, into) {
    if (!term) return into;
    if (term.t === 'app') {
      collectIds(term.fn, into);
      collectIds(term.arg, into);
    } else if (term.id) {
      into[term.id] = true;
    }
    return into;
  }

  function redexIdMap(term) {
    const found = locate(term);
    if (!found) return null;
    const ids = {};
    ids[found.head.id] = true;
    for (let i = 0; i < found.need; i++) collectIds(found.args[i], ids);
    return { ids: ids, bird: found.head.name };
  }

  function renderAll() {
    renderHud();
    renderMap();
    renderParts();
    renderPalette();
    renderExpr();
    if (!G.playing && !G.holdingResult) showIdleStage();
  }

  function showMessage(title, text, action) {
    messageTitle.textContent = title;
    messageText.textContent = text;
    messageAction.textContent = action;
    messageEl.classList.remove('hidden');
  }

  function hideMessage() {
    messageEl.classList.add('hidden');
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, ms);
    });
  }

  function hideWin() {
    if (winEl) winEl.classList.add('hidden');
    G.holdingResult = false;
    stopConfetti();
  }

  function stopConfetti() {
    if (G.confettiRaf) {
      window.cancelAnimationFrame(G.confettiRaf);
      G.confettiRaf = 0;
    }
    if (!confettiEl) return;
    const ctx = confettiEl.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, confettiEl.width, confettiEl.height);
  }

  function burstConfetti() {
    if (!confettiEl || G.reduceMotion) return;
    stopConfetti();
    const rect = overlay.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiEl.width = Math.max(1, Math.floor(rect.width * dpr));
    confettiEl.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = confettiEl.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#fbbf24', '#34d399', '#818cf8', '#f472b6', '#38bdf8', '#fb7185'];
    const bits = [];
    const cx = rect.width / 2;
    const cy = rect.height * 0.34;
    for (let i = 0; i < 64; i++) {
      const angle = (Math.PI * 2 * i) / 64 + Math.random() * 0.3;
      const speed = 2.2 + Math.random() * 5.2;
      bits.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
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

  function showWin(nextLabel) {
    G.holdingResult = true;
    nextBtn.textContent = nextLabel || 'Next';
    nextBtn.classList.toggle('hidden', !nextLabel);
    winEl.classList.remove('hidden');
    burstConfetti();
  }

  function advanceAfterWin() {
    hideWin();
    const challenge = currentChallenge();
    if (G.part < challenge.parts.length - 1) {
      G.part += 1;
      G.items = [];
      G.caret = 0;
      writeStore();
      renderAll();
      return;
    }
    if (G.challenge < CHALLENGES.length - 1 && unlockedIndex(G.challenge + 1)) {
      G.challenge += 1;
      G.part = 0;
      G.items = [];
      G.caret = 0;
      writeStore();
      renderAll();
    }
  }

  function snapshotRects() {
    const map = {};
    stageEl.querySelectorAll('.birds-token').forEach(function (el) {
      map[el.dataset.id] = el.getBoundingClientRect();
    });
    return map;
  }

  function animateFrom(prev) {
    if (G.reduceMotion) return;
    stageEl.querySelectorAll('.birds-token').forEach(function (el) {
      const before = prev[el.dataset.id];
      const after = el.getBoundingClientRect();
      if (!before) {
        el.classList.add(el.classList.contains('is-atom') ? 'is-copy' : 'is-fresh');
        return;
      }
      const dx = before.left - after.left;
      const dy = before.top - after.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      el.style.transition = 'none';
      el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      void el.offsetWidth;
      el.style.transition = 'transform 280ms ease';
      el.style.transform = '';
    });
  }

  async function playTerm(startTerm, token, playerTerm, stopAtDepth) {
    let term = cloneKeep(startTerm);
    const line = document.createElement('div');
    line.className = 'birds-term';
    stageEl.innerHTML = '';
    stageEl.append(line);
    if (playerTerm) {
      paintTerm(line, playerTerm, null);
      captionEl.textContent = 'Your birds are ready. The seed arrives next.';
      await wait(PACE.intro);
      if (token !== G.playToken) return { stopped: true };
      const known = collectIds(playerTerm, {});
      const arriving = {};
      const all = collectIds(term, {});
      Object.keys(all).forEach(function (id) {
        if (!known[id]) arriving[id] = true;
      });
      paintTerm(line, term, null, arriving);
      captionEl.textContent = 'The seed arrives.';
      await wait(PACE.seed);
    } else {
      paintTerm(line, term, null);
      await wait(PACE.hold);
    }
    if (token !== G.playToken) return { stopped: true };
    for (let step = 0; step < 48; step++) {
      if (token !== G.playToken) return { stopped: true };
      if (stopAtDepth && churchDepth(term, 'step') >= stopAtDepth) {
        captionEl.textContent = 'step keeps being applied.';
        await wait(PACE.finish);
        return { term: term, done: true };
      }
      const info = redexIdMap(term);
      if (!info) {
        await wait(PACE.finish);
        return { term: term, done: true };
      }
      paintTerm(line, term, null);
      await wait(PACE.hold);
      if (token !== G.playToken) return { stopped: true };
      paintTerm(line, term, info.ids);
      captionEl.textContent = CAPTION[info.bird] || 'Reducing…';
      await wait(PACE.highlight);
      if (token !== G.playToken) return { stopped: true };
      const next = reduceOnce(term);
      if (!next) {
        await wait(PACE.finish);
        return { term: term, done: true };
      }
      const keep = collectIds(next, {});
      stageEl.querySelectorAll('.birds-token').forEach(function (el) {
        if (keep[el.dataset.id]) return;
        el.classList.add(el.classList.contains('is-atom') ? 'is-leaving' : 'is-consumed');
      });
      await wait(PACE.leave);
      if (token !== G.playToken) return { stopped: true };
      const prev = snapshotRects();
      term = next;
      paintTerm(line, term, null);
      animateFrom(prev);
      await wait(PACE.settle);
    }
    await wait(PACE.finish);
    return { term: term, done: false };
  }

  async function onPlay() {
    if (G.playing) return;
    const compiled = compileItems(G.items);
    if (!compiled) {
      captionEl.textContent = 'Add at least one bird before playing.';
      return;
    }
    hideMessage();
    hideWin();
    G.playing = true;
    G.playToken += 1;
    const token = G.playToken;
    playBtn.disabled = true;
    const part = currentPart();
    let allOk = true;
    let failText = '';
    for (let i = 0; i < part.tests.length; i++) {
      if (token !== G.playToken) return;
      const test = part.tests[i];
      captionEl.textContent = 'Test ' + (i + 1) + ' of ' + part.tests.length;
      if (test.fixedPoint) {
        const start = applyArgs(compiled, test.args);
        const played = await playTerm(start, token, compiled, 3);
        if (played.stopped) return;
        const checked = checkFixedPoint(compiled, 90);
        if (!checked.ok) {
          allOk = false;
          failText = 'The expression settled without unrolling step far enough.';
          break;
        }
      } else {
        const applied = applyArgs(compiled, test.args);
        const played = await playTerm(applied, token, compiled);
        if (played.stopped) return;
        const expect = parseExpr(test.expect);
        if (!played.done) {
          allOk = false;
          failText = 'This kept going without settling.';
          break;
        }
        if (!equal(played.term, expect)) {
          allOk = false;
          failText = 'Got ' + show(played.term) + '. Expected ' + test.expect + '.';
          break;
        }
      }
    }
    if (token !== G.playToken) return;
    G.playing = false;
    playBtn.disabled = false;
    if (allOk) {
      G.solved[partKey(currentChallenge(), part)] = true;
      writeStore();
      renderHud();
      renderMap();
      renderParts();
      const challengeDone = challengeSolved(currentChallenge());
      const lastPart = G.part === currentChallenge().parts.length - 1;
      let nextLabel = '';
      if (challengeDone && G.challenge === CHALLENGES.length - 1) {
        nextLabel = '';
        captionEl.textContent = 'Solved. Every challenge is done. The final result stays here.';
      } else if (!lastPart) {
        nextLabel = 'Next';
        captionEl.textContent = 'Solved. The final result stays here. Replay this part or go Next.';
      } else {
        nextLabel = 'Next';
        captionEl.textContent = 'Solved. The final result stays here. Replay or open the next challenge.';
      }
      showWin(nextLabel);
    } else {
      G.holdingResult = true;
      captionEl.textContent = failText || 'Not yet. Adjust the birds and play again.';
    }
  }

  function bindChip(chip, index) {
    chip.addEventListener('pointerdown', function (ev) {
      if (G.playing) return;
      G.drag = {
        index: index,
        x: ev.clientX,
        y: ev.clientY,
        moved: false,
        pointer: ev.pointerId
      };
      chip.setPointerCapture(ev.pointerId);
    });
    chip.addEventListener('pointermove', function (ev) {
      if (!G.drag || G.drag.pointer !== ev.pointerId) return;
      const dx = ev.clientX - G.drag.x;
      const dy = ev.clientY - G.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) G.drag.moved = true;
      if (!G.drag.moved) return;
      chip.classList.add('is-dragging');
      const over = document.elementFromPoint(ev.clientX, ev.clientY);
      const target = over && over.closest ? over.closest('.birds-chip') : null;
      exprEl.querySelectorAll('.birds-chip').forEach(function (el) {
        el.classList.toggle('is-drop', el === target && target !== chip);
      });
    });
    chip.addEventListener('pointerup', function (ev) {
      if (!G.drag || G.drag.pointer !== ev.pointerId) return;
      const drag = G.drag;
      G.drag = null;
      chip.classList.remove('is-dragging');
      exprEl.querySelectorAll('.birds-chip').forEach(function (el) {
        el.classList.remove('is-drop');
      });
      if (G.playing) return;
      if (!drag.moved) {
        const item = G.items[index];
        if (item && item.kind === 'group') {
          const packed = G.items.slice();
          packed.splice(index, 1);
          packed.splice.apply(packed, [index, 0].concat(item.items));
          G.items = packed;
          G.caret = index + item.items.length;
        } else {
          G.items.splice(index, 1);
          if (G.caret > index) G.caret -= 1;
        }
        clampCaret();
        renderExpr();
        showIdleStage();
        return;
      }
      const over = document.elementFromPoint(ev.clientX, ev.clientY);
      const target = over && over.closest ? over.closest('.birds-chip') : null;
      if (!target) return;
      const to = Number(target.dataset.index);
      if (!Number.isFinite(to) || to === drag.index) return;
      const moved = G.items.splice(drag.index, 1)[0];
      G.items.splice(to, 0, moved);
      G.caret = G.items.length;
      renderExpr();
      showIdleStage();
    });
    chip.addEventListener('pointercancel', function () {
      G.drag = null;
      chip.classList.remove('is-dragging');
    });
  }

  function openPanel() {
    const saved = readStore();
    G.solved = saved.solved && typeof saved.solved === 'object' ? saved.solved : {};
    G.challenge = 0;
    if (Number.isInteger(saved.challenge) && saved.challenge >= 0 && saved.challenge < CHALLENGES.length && unlockedIndex(saved.challenge)) {
      G.challenge = saved.challenge;
    }
    G.part = 0;
    if (Number.isInteger(saved.part) && saved.part >= 0 && saved.part < currentChallenge().parts.length) {
      G.part = saved.part;
    }
    G.items = [];
    G.caret = 0;
    G.playing = false;
    G.mode = 'ready';
    G.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    hideWin();
    renderAll();
    showMessage('Birds', 'Combinators are named after birds. Arrange them, press Play, and watch arguments copy, drop, and rearrange.', 'Start');
  }

  function closePanel() {
    G.playToken += 1;
    G.playing = false;
    playBtn.disabled = false;
    overlay.classList.add('hidden');
    document.body.classList.remove('game-open');
    G.mode = 'idle';
    hideMessage();
    hideWin();
  }

  playBtn.addEventListener('click', function () {
    onPlay();
  });
  replayBtn.addEventListener('click', function () {
    hideWin();
    onPlay();
  });
  nextBtn.addEventListener('click', function () {
    advanceAfterWin();
  });
  clearBtn.addEventListener('click', function () {
    if (G.playing) return;
    hideWin();
    G.items = [];
    G.caret = 0;
    renderExpr();
    showIdleStage();
  });
  packBtn.addEventListener('click', function () {
    if (G.playing) return;
    clampCaret();
    const tail = G.items.slice(G.caret);
    if (tail.length === 1 && tail[0].kind === 'group') {
      G.items = G.items.slice(0, G.caret).concat(tail[0].items);
      G.caret = G.items.length;
    } else if (tail.length >= 2) {
      G.items = G.items.slice(0, G.caret).concat([{ kind: 'group', items: tail, id: nid() }]);
      G.caret = G.items.length;
    } else {
      captionEl.textContent = 'Move the caret before the birds you want to pack, then press Pack.';
      return;
    }
    renderExpr();
    showIdleStage();
  });
  hintBtn.addEventListener('click', function () {
    captionEl.textContent = HINTS[currentChallenge().id] || 'Watch how each bird copies, drops, or rearranges its arguments.';
  });
  messageAction.addEventListener('click', function () {
    const label = messageAction.textContent;
    hideMessage();
    if (label === 'Start') {
      G.mode = 'playing-ready';
      renderAll();
      return;
    }
    if (label === 'Next challenge' && G.challenge < CHALLENGES.length - 1 && unlockedIndex(G.challenge + 1)) {
      G.challenge += 1;
      G.part = 0;
      G.items = [];
      G.caret = 0;
      writeStore();
      renderAll();
      return;
    }
    if (label === 'Next part' && G.part < currentChallenge().parts.length - 1) {
      G.part += 1;
      G.items = [];
      G.caret = 0;
      writeStore();
      renderAll();
    }
  });
  openBtn.addEventListener('click', openPanel);
  exitBtn.addEventListener('click', closePanel);
  window.addEventListener('keydown', function (ev) {
    if (overlay.classList.contains('hidden')) return;
    if (ev.key === 'Escape') closePanel();
  });
})(typeof window !== 'undefined' ? window : global);
