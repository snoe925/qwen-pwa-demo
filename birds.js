(function (root) {
  'use strict';

  /* Birds — combinatory-logic puzzles.
     Normal-order reduction (leftmost outermost). Player expressions are
     left-associative lists of birds and packed groups. */

  const BIRDS = {
    S: { name: 'Starling', rule: 'S x y z → x z (y z)', blurb: 'Copies the third argument and hands it to both of the first two.', example: 'S K K x → K x (K x) → x' },
    K: { name: 'Kestrel', rule: 'K x y → x', blurb: 'Keeps the first argument and discards the second.', example: 'K red blue → red' },
    I: { name: 'Identity', rule: 'I x → x', blurb: 'Returns its argument unchanged.', example: 'I apple → apple' },
    C: { name: 'Cardinal', rule: 'C x y z → x z y', blurb: 'Swaps the last two arguments.', example: 'C I left right → right left' },
    B: { name: 'Bluebird', rule: 'B x y z → x (y z)', blurb: 'Composes: applies y to z, then x to that result.', example: 'B f g x → f (g x)' },
    W: { name: 'Warbler', rule: 'W x y → x y y', blurb: 'Duplicates its second argument.', example: 'W I x → x x' },
    M: { name: 'Mockingbird', rule: 'M x → x x', blurb: 'Feeds an argument to itself.', example: 'M x → x x' }
  };

  const SHORT_TITLES = {
    identity: 'Identity',
    reverse: 'Reverse',
    duplicate: 'Duplicate',
    booleans: 'Booleans',
    logic: 'Logic',
    numerals: 'Numerals',
    addition: 'Addition',
    recursion: 'Recursion',
    fixedpoint: 'Fixed point'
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

  function termTooLarge(term, limit) {
    if (!term) return false;
    let count = 0;
    const stack = [term];
    while (stack.length) {
      const cur = stack.pop();
      count += 1;
      if (count > limit) return true;
      if (cur.t === 'app') {
        stack.push(cur.fn);
        stack.push(cur.arg);
      }
    }
    return false;
  }

  function reduceFully(term, limit, nodeLimit) {
    let cur = cloneKeep(term);
    const steps = [cloneKeep(cur)];
    const cap = limit || 400;
    for (let i = 0; i < cap; i++) {
      if (nodeLimit && termTooLarge(cur, nodeLimit)) {
        return { term: cur, steps: steps, done: false };
      }
      const next = reduceOnce(cur);
      if (!next) return { term: cur, steps: steps, done: true };
      cur = next;
      steps.push(cloneKeep(cur));
    }
    return { term: cur, steps: steps, done: false };
  }

  function traceTerm(term, limit, stopAtDepth, nodeLimit) {
    let cur = cloneKeep(term);
    const steps = [];
    const cap = limit || 120;
    for (let i = 0; i <= cap; i++) {
      const reached = stopAtDepth && churchDepth(cur, 'step') >= stopAtDepth;
      const found = locate(cur);
      if (reached || !found) {
        steps.push(cloneKeep(cur));
        return { steps: steps, done: true };
      }
      if (i === cap || (nodeLimit && termTooLarge(cur, nodeLimit))) {
        steps.push(cloneKeep(cur));
        return { steps: steps, done: false };
      }
      steps.push(cloneKeep(cur));
      cur = reduceOnce(cur);
      if (!cur) return { steps: steps, done: true };
    }
    return { steps: steps, done: false };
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
      if (termTooLarge(cur, 20000)) break;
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
    identity: 'S K K is the classic identity bird. The Starling shares the seed with two Kestrels; the outer Kestrel keeps the seed and drops the spare.',
    reverse: 'C I reverses two arguments. The Cardinal swaps them and Identity passes the result through unchanged.',
    duplicate: 'W I repeats one argument twice. The Warbler duplicates the seed and Identity keeps each copy intact.',
    booleans: 'True is K. False is K I: it discards the first choice and keeps the second.',
    logic: 'NOT is C. For AND, try S S K. For OR, try S I I.',
    numerals: 'Zero is K I, one is I, and two is S B I. For three, group S B I, then put S and B in front of that group.',
    addition: 'Build C I (S B): group S B, then put C and I in front of that group.',
    recursion: 'S I I takes one argument and applies it to itself.',
    fixedpoint: 'Build from the inside out. Group S I I first. A compact Y is S (K (S I I)) (S (S (K S) K) (K (S I I))). Select neighbouring pieces and Group them at each level.'
  };

  function runTest(player, test) {
    if (test.fixedPoint) return checkFixedPoint(player, 90);
    const applied = applyArgs(player, test.args);
    const reduced = reduceFully(applied, 240, 4000);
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
    SHORT_TITLES: SHORT_TITLES,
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
    traceTerm: traceTerm,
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
  const MAX_LEAVES = 32;
  const PLAY_SPEEDS = [
    { label: '0.5×', delay: 900 },
    { label: '1×', delay: 450 },
    { label: '2×', delay: 225 }
  ];

  const openBtn = document.getElementById('open-birds');
  const exitBtn = document.getElementById('birds-exit');
  const guideBtn = document.getElementById('birds-guide-btn');
  const guidePanel = document.getElementById('birds-guide-panel');
  const guideClose = document.getElementById('birds-guide-close');
  const guideBody = document.getElementById('birds-guide-body');
  const progressEl = document.getElementById('birds-progress');
  const titleEl = document.getElementById('birds-title');
  const goalEl = document.getElementById('birds-goal');
  const promptEl = document.getElementById('birds-prompt');
  const partsEl = document.getElementById('birds-parts');
  const mapEl = document.getElementById('birds-map');
  const stageLabelEl = document.getElementById('birds-stage-label');
  const caseEl = document.getElementById('birds-case');
  const exprEl = document.getElementById('birds-expr');
  const testbarEl = document.getElementById('birds-testbar');
  const selectionBarEl = document.getElementById('birds-selection-bar');
  const selectNoteEl = document.getElementById('birds-select-note');
  const selectActionsEl = document.getElementById('birds-select-actions');
  const moveLeftBtn = document.getElementById('birds-move-left');
  const moveRightBtn = document.getElementById('birds-move-right');
  const groupBtn = document.getElementById('birds-group');
  const ungroupBtn = document.getElementById('birds-ungroup');
  const deleteBtn = document.getElementById('birds-delete');
  const ruleEl = document.getElementById('birds-rule');
  const captionEl = document.getElementById('birds-caption');
  const hintEl = document.getElementById('birds-hint');
  const verdictEl = document.getElementById('birds-verdict');
  const verdictTitleEl = document.getElementById('birds-verdict-title');
  const verdictTextEl = document.getElementById('birds-verdict-text');
  const verdictEditBtn = document.getElementById('birds-verdict-edit');
  const verdictReplayBtn = document.getElementById('birds-verdict-replay');
  const verdictNextBtn = document.getElementById('birds-verdict-next');
  const paletteWrapEl = document.getElementById('birds-palette-wrap');
  const paletteEl = document.getElementById('birds-palette');
  const editControlsEl = document.getElementById('birds-edit-controls');
  const playControlsEl = document.getElementById('birds-play-controls');
  const undoBtn = document.getElementById('birds-undo');
  const redoBtn = document.getElementById('birds-redo');
  const hintBtn = document.getElementById('birds-hint-btn');
  const clearBtn = document.getElementById('birds-clear');
  const playBtn = document.getElementById('birds-play');
  const backStepBtn = document.getElementById('birds-back-step');
  const toggleBtn = document.getElementById('birds-toggle');
  const nextStepBtn = document.getElementById('birds-next-step');
  const speedBtn = document.getElementById('birds-speed');
  const resultBtn = document.getElementById('birds-result-btn');
  const editsBtn = document.getElementById('birds-edit');
  const confettiEl = document.getElementById('birds-confetti');

  const G = {
    mode: 'edit',
    challenge: 0,
    part: 0,
    items: [],
    caret: 0,
    selected: [],
    solved: {},
    undo: [],
    redo: [],
    hintOpen: false,
    guideOpen: false,
    judge: null,
    playback: null,
    speed: 1,
    timeoutId: 0,
    timerToken: 0,
    reduceMotion: false,
    confettiRaf: 0
  };

  function clampCaret() {
    if (G.caret < 0) G.caret = 0;
    if (G.caret > G.items.length) G.caret = G.items.length;
  }

  function cloneItems(items) {
    return items.map(function (item) {
      if (item.kind === 'group') {
        return { kind: 'group', id: item.id, items: cloneItems(item.items) };
      }
      return { kind: 'bird', name: item.name, id: item.id };
    });
  }

  function snapshotItems() {
    return cloneItems(G.items);
  }

  function pushUndo() {
    G.undo.push(snapshotItems());
    if (G.undo.length > 40) G.undo.shift();
    G.redo = [];
  }

  function resetHistory() {
    G.undo = [];
    G.redo = [];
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

  function groupLabel(item) {
    if (item.kind === 'bird') return item.name;
    return '(' + item.items.map(groupLabel).join(' ') + ')';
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

  function testSummary(test) {
    if (test.fixedPoint) return test.args.map(givenLabel).join(' ') + ' keeps unrolling';
    const args = test.args.map(givenLabel).join(' ');
    return (args ? args + ' → ' : '') + givenLabel(test.expect);
  }

  function selectionRange() {
    if (!G.selected.length) return null;
    const sel = G.selected.slice().sort(function (a, b) { return a - b; });
    let contiguous = true;
    for (let i = 1; i < sel.length; i++) {
      if (sel[i] !== sel[i - 1] + 1) {
        contiguous = false;
        break;
      }
    }
    return { sel: sel, start: sel[0], end: sel[sel.length - 1], contiguous: contiguous };
  }

  function nextTarget() {
    if (G.part < currentChallenge().parts.length - 1) {
      return { kind: 'part', label: 'Next part' };
    }
    if (G.challenge < CHALLENGES.length - 1 && unlockedIndex(G.challenge + 1)) {
      return { kind: 'challenge', label: 'Next challenge' };
    }
    return null;
  }

  function stopPlaybackTimer() {
    if (G.timeoutId) {
      window.clearTimeout(G.timeoutId);
      G.timeoutId = 0;
    }
    G.timerToken += 1;
    if (G.playback) G.playback.playing = false;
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
    if (!ctx) return;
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

  function renderHud() {
    const solvedCount = CHALLENGES.filter(challengeSolved).length;
    progressEl.textContent = solvedCount + ' / ' + CHALLENGES.length + ' solved';
    titleEl.textContent = currentChallenge().title;
    goalEl.textContent = currentChallenge().goal;
    promptEl.textContent = currentPart().prompt;
  }

  function renderMap() {
    mapEl.innerHTML = '';
    let currentBtn = null;
    CHALLENGES.forEach(function (challenge, index) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'birds-map-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', index === G.challenge ? 'true' : 'false');
      btn.textContent = (index + 1) + ' · ' + (SHORT_TITLES[challenge.id] || challenge.title);
      btn.setAttribute('aria-label', (challengeSolved(challenge) ? 'Solved. ' : '') + challenge.title + (unlockedIndex(index) ? '' : ' (locked)'));
      if (index === G.challenge) {
        btn.classList.add('is-current');
        currentBtn = btn;
      }
      if (challengeSolved(challenge)) btn.classList.add('is-solved');
      if (!unlockedIndex(index)) {
        btn.disabled = true;
        btn.classList.add('is-locked');
      }
      btn.addEventListener('click', function () {
        if (!unlockedIndex(index)) return;
        if (index === G.challenge) {
          if (G.mode === 'play') returnToEdit();
          return;
        }
        loadChallenge(index);
      });
      mapEl.append(btn);
    });
    if (currentBtn) {
      const center = currentBtn.offsetLeft - mapEl.offsetLeft - (mapEl.clientWidth - currentBtn.offsetWidth) / 2;
      mapEl.scrollLeft = Math.max(0, center);
    }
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
      btn.setAttribute('aria-pressed', index === G.part ? 'true' : 'false');
      if (index === G.part) btn.classList.add('is-current');
      if (G.solved[partKey(challenge, part)]) btn.classList.add('is-solved');
      btn.addEventListener('click', function () {
        if (index === G.part) {
          if (G.mode === 'play') returnToEdit();
          return;
        }
        G.part = index;
        resetWorkspace();
        writeStore();
        renderAll();
      });
      partsEl.append(btn);
    });
  }

  function renderPalette() {
    const challenge = currentChallenge();
    paletteEl.innerHTML = '';
    challenge.birds.forEach(function (letter) {
      const bird = BIRDS[letter];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'birds-bird bird-' + letter;
      btn.innerHTML = '<span class="birds-bird-head"><span class="birds-letter bird-' + letter + '">' + letter +
        '</span><span class="birds-name">' + bird.name + '</span></span>' +
        '<span class="birds-bird-rule">' + bird.rule + '</span>';
      btn.setAttribute('aria-label', bird.name + ' (' + letter + '). ' + bird.rule + '. ' + bird.blurb);
      btn.addEventListener('click', function () {
        insertBird(letter);
      });
      paletteEl.append(btn);
    });
  }

  function renderTests() {
    testbarEl.innerHTML = '';
    const inPlay = G.mode === 'play' && G.judge && G.playback;
    const part = currentPart();
    part.tests.forEach(function (test, index) {
      const chip = document.createElement(inPlay ? 'button' : 'span');
      chip.className = 'birds-test-chip';
      if (inPlay) {
        chip.type = 'button';
        const result = G.judge.results[index];
        const good = !!(result && result.ok);
        chip.classList.add(good ? 'is-ok' : 'is-bad');
        if (index === G.playback.testIndex) {
          chip.classList.add('is-active');
          chip.setAttribute('aria-current', 'true');
        }
        chip.setAttribute('aria-label', 'Test ' + (index + 1) + ', ' + (good ? 'passes' : 'fails') + '. ' + testSummary(test));
        chip.addEventListener('click', function () {
          inspectTest(index);
        });
      } else {
        chip.setAttribute('aria-label', 'Test ' + (index + 1) + '. ' + testSummary(test));
      }
      const num = document.createElement('span');
      num.className = 'birds-test-mark';
      if (inPlay) {
        const result = G.judge.results[index];
        num.textContent = (result && result.ok ? '✓' : '✗') + ' ' + (index + 1);
      } else {
        num.textContent = 'Test ' + (index + 1);
      }
      const sum = document.createElement('span');
      sum.textContent = testSummary(test);
      chip.append(num, sum);
      testbarEl.append(chip);
    });
  }

  function renderSelectionBar() {
    G.selected = G.selected.filter(function (i) {
      return i >= 0 && i < G.items.length;
    });
    const range = selectionRange();
    const count = range ? range.sel.length : 0;
    selectActionsEl.classList.toggle('hidden', count === 0);
    if (!count) {
      selectNoteEl.textContent = 'Tap a gap to move the cursor · tap a placed bird to select it.';
      return;
    }
    if (!range.contiguous) {
      selectNoteEl.textContent = selectActionCount(count) + ' Select neighbouring birds to group or move them together.';
    } else if (count === 1) {
      const item = G.items[range.start];
      if (item && item.kind === 'group') {
        selectNoteEl.textContent = 'Group selected. Ungroup opens it; arrows move it.';
      } else {
        selectNoteEl.textContent = '1 bird selected. Arrows move it; Delete removes it.';
      }
    } else {
      selectNoteEl.textContent = count + ' birds selected. Group keeps them together as one argument.';
    }
    moveLeftBtn.disabled = !range.contiguous || range.start <= 0;
    moveRightBtn.disabled = !range.contiguous || range.end >= G.items.length - 1;
    groupBtn.disabled = !range.contiguous || count < 2;
    ungroupBtn.disabled = !(count === 1 && G.items[range.start] && G.items[range.start].kind === 'group');
    deleteBtn.disabled = false;
  }

  function selectActionCount(count) {
    return count + ' selected.';
  }

  function renderEditCaption() {
    if (!G.items.length) {
      captionEl.textContent = 'Tap a bird below to start. Then press Play to test your expression.';
      return;
    }
    if (G.selected.length) {
      captionEl.textContent = 'Tap Group to make selected neighbours act as one argument, or Delete to remove them.';
      return;
    }
    const n = currentPart().tests.length;
    captionEl.textContent = 'Press Play to test ' + n + ' case' + (n === 1 ? '' : 's') + '. Expressions apply from left to right.';
  }

  function renderHint() {
    if (!G.hintOpen) {
      hintEl.classList.add('hidden');
      hintBtn.textContent = 'Hint';
      hintBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    hintBtn.textContent = 'Hide';
    hintBtn.setAttribute('aria-expanded', 'true');
    hintEl.innerHTML = '';
    const label = document.createElement('strong');
    label.textContent = 'Hint';
    const text = document.createElement('span');
    text.textContent = HINTS[currentChallenge().id] || 'Watch how each bird copies, drops, or rearranges its arguments.';
    hintEl.append(label, text);
    hintEl.classList.remove('hidden');
  }

  function caretButton(index) {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'birds-caret' + (G.caret === index ? ' is-active' : '');
    slot.dataset.caret = String(index);
    slot.textContent = G.caret === index ? '+' : '';
    slot.setAttribute('aria-label', index === 0 ? 'Insert at start' : index === G.items.length ? 'Insert at end' : 'Insert here');
    slot.addEventListener('click', function () {
      if (G.mode !== 'edit') return;
      G.caret = index;
      G.selected = [];
      renderEditStage();
    });
    return slot;
  }

  function renderEditStage() {
    clampCaret();
    G.selected = G.selected.filter(function (i) {
      return i >= 0 && i < G.items.length;
    });
    const keepTop = exprEl.scrollTop;
    const keepLeft = exprEl.scrollLeft;
    exprEl.innerHTML = '';
    if (!G.items.length) {
      const empty = document.createElement('span');
      empty.className = 'birds-empty';
      empty.textContent = 'Your expression is empty. Tap a bird below to add one.';
      exprEl.append(empty);
    }
    exprEl.append(caretButton(0));
    G.items.forEach(function (item, index) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'birds-chip' + (item.kind === 'group' ? ' is-group' : ' bird-' + item.name);
      chip.textContent = groupLabel(item);
      chip.dataset.index = String(index);
      const isSelected = G.selected.indexOf(index) !== -1;
      if (isSelected) chip.classList.add('is-selected');
      chip.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      chip.setAttribute('aria-label', item.kind === 'group'
        ? 'Group ' + groupLabel(item) + '. Tap to select.'
        : BIRDS[item.name].name + ' ' + item.name + '. Tap to select.');
      chip.addEventListener('click', function () {
        toggleSelect(index);
      });
      exprEl.append(chip, caretButton(index + 1));
    });
    exprEl.scrollTop = keepTop;
    exprEl.scrollLeft = keepLeft;
    stageLabelEl.textContent = 'Your expression';
    caseEl.textContent = currentPart().tests.length === 1 ? '1 test case' : currentPart().tests.length + ' test cases';
    renderTests();
    renderSelectionBar();
    renderEditCaption();
    renderHint();
    ruleEl.innerHTML = '';
    ruleEl.classList.add('hidden');
    verdictEl.classList.add('hidden');
    promptEl.classList.remove('hidden');
    selectionBarEl.classList.remove('hidden');
    paletteWrapEl.classList.remove('hidden');
    editControlsEl.classList.remove('hidden');
    playControlsEl.classList.add('hidden');
    undoBtn.disabled = G.undo.length === 0;
    redoBtn.disabled = G.redo.length === 0;
  }

  function paintTerm(host, term, redexIds) {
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
      }
      host.append(el);
    });
  }

  function flatten(term, out) {
    if (term.t !== 'app') {
      out.push(term);
      return;
    }
    flatten(term.fn, out);
    out.push({ kind: 'gap' });
    if (term.arg.t === 'app') {
      out.push({ kind: 'paren', text: '(' });
      flatten(term.arg, out);
      out.push({ kind: 'paren', text: ')' });
    } else {
      flatten(term.arg, out);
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

  function renderRule(info) {
    ruleEl.innerHTML = '';
    const badge = document.createElement('span');
    badge.className = 'birds-rule-letter bird-' + info.bird;
    badge.textContent = info.bird;
    const code = document.createElement('span');
    code.className = 'birds-rule-code';
    code.textContent = BIRDS[info.bird].name + ' · ' + BIRDS[info.bird].rule;
    const plain = document.createElement('span');
    plain.className = 'birds-rule-plain';
    plain.textContent = CAPTION[info.bird] || '';
    ruleEl.append(badge, code, plain);
    ruleEl.classList.remove('hidden');
  }

  function failureMessage(result, test, index) {
    if (result && result.reason === 'diverge') {
      return 'Test ' + (index + 1) + ' kept reducing and did not settle.';
    }
    if (test.fixedPoint) {
      return 'Test ' + (index + 1) + ': step stopped before it could unroll three times.';
    }
    return 'Test ' + (index + 1) + ': got ' + ((result && result.got) || '?') + ', expected ' + test.expect + '.';
  }

  function renderVerdict() {
    if (!G.judge || G.mode !== 'play') {
      verdictEl.classList.add('hidden');
      return;
    }
    const ok = G.judge.ok;
    verdictEl.classList.remove('hidden');
    verdictEl.classList.toggle('is-ok', ok);
    verdictEl.classList.toggle('is-bad', !ok);
    if (ok) {
      const n = currentPart().tests.length;
      verdictTitleEl.textContent = 'Solved';
      verdictTextEl.textContent = n === 1
        ? 'The expression reduces to the expected result.'
        : 'All ' + n + ' tests reduce to their expected results.';
    } else {
      const index = G.judge.firstFail;
      verdictTitleEl.textContent = 'Not quite yet';
      verdictTextEl.textContent = failureMessage(G.judge.results[index], currentPart().tests[index], index);
    }
    const target = nextTarget();
    verdictNextBtn.classList.toggle('hidden', !(ok && target));
    verdictNextBtn.textContent = target ? target.label : 'Next';
    verdictReplayBtn.classList.remove('hidden');
    verdictEditBtn.classList.remove('hidden');
  }

  function renderPlayback() {
    if (!G.judge || !G.playback) {
      renderEditStage();
      return;
    }
    const pb = G.playback;
    const part = currentPart();
    const test = part.tests[pb.testIndex];
    const result = G.judge.results[pb.testIndex];
    const steps = pb.trace.steps;
    const atEnd = pb.step === steps.length - 1;
    const term = steps[pb.step];
    const info = redexIdMap(term);
    const keepTop = exprEl.scrollTop;
    const keepLeft = exprEl.scrollLeft;
    exprEl.innerHTML = '';
    const line = document.createElement('div');
    line.className = 'birds-term';
    exprEl.append(line);
    paintTerm(line, term, info && !(atEnd && pb.trace.done) ? info.ids : null);
    exprEl.scrollTop = keepTop;
    exprEl.scrollLeft = keepLeft;
    stageLabelEl.textContent = 'Reduction';
    caseEl.textContent = 'Test ' + (pb.testIndex + 1) + ' of ' + part.tests.length + ' · step ' + pb.step + ' of ' + (steps.length - 1);
    renderTests();
    ruleEl.innerHTML = '';
    ruleEl.classList.add('hidden');
    if (atEnd && pb.trace.done) {
      if (test.fixedPoint) {
        captionEl.textContent = result.ok
          ? 'step now nests three deep and keeps unrolling. Fixed point found.'
          : 'This stopped before step could unroll three times.';
      } else if (result.ok) {
        captionEl.textContent = 'Reduces to ' + show(term) + '. Test ' + (pb.testIndex + 1) + ' passes.';
      } else {
        captionEl.textContent = 'Reduces to ' + show(term) + '. Expected ' + test.expect + '.';
      }
    } else if (atEnd && !pb.trace.done) {
      captionEl.textContent = 'Still reducing after ' + (steps.length - 1) + ' steps. This expression has not settled.';
      if (info) renderRule(info);
    } else if (info) {
      renderRule(info);
      captionEl.textContent = 'Step ' + (pb.step + 1) + ' of ' + (steps.length - 1) + '. ' + (CAPTION[info.bird] || 'Reducing…');
    } else {
      captionEl.textContent = 'The expression cannot reduce further.';
    }
    promptEl.classList.add('hidden');
    selectionBarEl.classList.add('hidden');
    paletteWrapEl.classList.add('hidden');
    hintEl.classList.add('hidden');
    editControlsEl.classList.add('hidden');
    playControlsEl.classList.remove('hidden');
    backStepBtn.disabled = pb.step <= 0;
    nextStepBtn.disabled = atEnd;
    resultBtn.disabled = atEnd;
    toggleBtn.textContent = pb.playing ? 'Pause' : (atEnd ? 'Replay' : 'Play');
    speedBtn.textContent = PLAY_SPEEDS[G.speed].label;
    speedBtn.setAttribute('aria-label', 'Playback speed ' + PLAY_SPEEDS[G.speed].label + '. Tap to change.');
    renderVerdict();
  }

  function renderAll() {
    renderHud();
    renderMap();
    renderParts();
    renderPalette();
    if (G.mode === 'play' && G.judge) renderPlayback();
    else renderEditStage();
  }


  function toggleSelect(index) {
    if (G.mode !== 'edit') return;
    const pos = G.selected.indexOf(index);
    if (pos >= 0) G.selected.splice(pos, 1);
    else G.selected.push(index);
    G.selected.sort(function (a, b) { return a - b; });
    renderEditStage();
  }

  function insertBird(letter) {
    if (G.mode !== 'edit' || !BIRDS[letter]) return;
    if (leafCount(G.items) >= MAX_LEAVES) {
      captionEl.textContent = 'This expression is full (' + MAX_LEAVES + ' birds max). Delete a bird to add another.';
      return;
    }
    pushUndo();
    clampCaret();
    G.items.splice(G.caret, 0, newBird(letter));
    G.caret += 1;
    G.selected = [];
    renderEditStage();
  }

  function deleteSelected() {
    if (G.mode !== 'edit' || !G.selected.length) return;
    pushUndo();
    const sel = G.selected.slice().sort(function (a, b) { return b - a; });
    const first = sel[sel.length - 1];
    sel.forEach(function (index) {
      G.items.splice(index, 1);
    });
    G.caret = Math.min(first, G.items.length);
    G.selected = [];
    renderEditStage();
  }

  function deleteBackward() {
    if (G.mode !== 'edit') return;
    if (G.selected.length) {
      deleteSelected();
      return;
    }
    if (G.caret <= 0) return;
    pushUndo();
    G.items.splice(G.caret - 1, 1);
    G.caret -= 1;
    renderEditStage();
  }

  function doUndo() {
    if (G.mode !== 'edit' || !G.undo.length) return;
    G.redo.push(snapshotItems());
    G.items = G.undo.pop();
    G.selected = [];
    clampCaret();
    renderEditStage();
  }

  function doRedo() {
    if (G.mode !== 'edit' || !G.redo.length) return;
    G.undo.push(snapshotItems());
    G.items = G.redo.pop();
    G.selected = [];
    clampCaret();
    renderEditStage();
  }

  function clearAll() {
    if (G.mode !== 'edit' || !G.items.length) return;
    pushUndo();
    G.items = [];
    G.caret = 0;
    G.selected = [];
    renderEditStage();
  }

  function moveSelected(delta) {
    if (G.mode !== 'edit') return;
    const range = selectionRange();
    if (!range || !range.contiguous) return;
    const to = range.start + delta;
    if (to < 0 || range.end + delta >= G.items.length) return;
    pushUndo();
    const block = G.items.splice(range.start, range.sel.length);
    G.items.splice.apply(G.items, [to, 0].concat(block));
    G.selected = range.sel.map(function (_, i) { return to + i; });
    G.caret = to + range.sel.length;
    renderEditStage();
  }

  function groupSelected() {
    if (G.mode !== 'edit') return;
    const range = selectionRange();
    if (!range || !range.contiguous || range.sel.length < 2) return;
    pushUndo();
    const wrapped = G.items.slice(range.start, range.end + 1);
    G.items.splice.apply(G.items, [range.start, wrapped.length].concat([{ kind: 'group', id: nid(), items: wrapped }]));
    G.selected = [range.start];
    G.caret = range.start + 1;
    renderEditStage();
  }

  function ungroupSelected() {
    if (G.mode !== 'edit') return;
    const range = selectionRange();
    if (!range || range.sel.length !== 1) return;
    const item = G.items[range.start];
    if (!item || item.kind !== 'group') return;
    pushUndo();
    G.items.splice.apply(G.items, [range.start, 1].concat(item.items));
    G.selected = [];
    G.caret = range.start + item.items.length;
    renderEditStage();
  }

  function toggleHint() {
    if (G.mode !== 'edit') return;
    G.hintOpen = !G.hintOpen;
    renderHint();
  }

  function buildGuide() {
    const available = currentChallenge().birds;
    let html = '<section class="birds-guide-intro">' +
      '<p>Birds are tiny functions. Each takes the arguments to its right, then copies, drops, or rearranges them. Your expression is applied to the fixed test inputs, then reduced one step at a time.</p>' +
      '<ol class="birds-guide-steps">' +
      '<li>Tap a combinator card to insert it at the <strong>+</strong> cursor. Tap a gap to move the cursor.</li>' +
      '<li>Tap a placed bird to select it. Select neighbours, then tap <strong>Group</strong> when they must act as one argument; <strong>Ungroup</strong> opens a group again.</li>' +
      '<li>Press <strong>Play</strong>. Every test is checked immediately. Tap any test pill to inspect it, and use Back, Next, Result, and speed while watching the reduction.</li>' +
      '</ol></section>' +
      '<p class="birds-guide-subhead">Combinator reference</p>' +
      '<div class="birds-guide-grid">';
    Object.keys(BIRDS).forEach(function (letter) {
      const bird = BIRDS[letter];
      const inSet = available.indexOf(letter) !== -1;
      html += '<article class="birds-guide-card' + (inSet ? ' is-available' : '') + '">' +
        '<div class="birds-guide-card-head"><span class="birds-letter bird-' + letter + '">' + letter + '</span><strong>' + bird.name + '</strong>' +
        (inSet ? '<span class="birds-guide-badge">In this puzzle</span>' : '') + '</div>' +
        '<code class="birds-guide-rule">' + bird.rule + '</code>' +
        '<p>' + bird.blurb + '</p>' +
        '<p class="birds-guide-example"><span>Example</span>' + bird.example + '</p>' +
        '</article>';
    });
    html += '</div>' +
      '<p class="birds-guide-foot">Expressions are left-associative: <code>S K K x</code> means <code>((S K) K) x</code>. Reductions always take the leftmost, outermost bird first.</p>';
    guideBody.innerHTML = html;
  }

  function openGuide() {
    buildGuide();
    if (G.mode === 'play' && G.playback && G.playback.playing) {
      stopPlaybackTimer();
      renderPlayback();
    }
    G.guideOpen = true;
    guidePanel.classList.remove('hidden');
    guideBtn.setAttribute('aria-expanded', 'true');
  }

  function hideGuide() {
    G.guideOpen = false;
    guidePanel.classList.add('hidden');
    guideBtn.setAttribute('aria-expanded', 'false');
  }

  function resetWorkspace() {
    stopPlaybackTimer();
    G.mode = 'edit';
    G.items = [];
    G.caret = 0;
    G.selected = [];
    G.judge = null;
    G.playback = null;
    G.hintOpen = false;
    resetHistory();
    stopConfetti();
    hideGuide();
    verdictEl.classList.add('hidden');
  }

  function loadChallenge(index) {
    G.challenge = index;
    G.part = 0;
    resetWorkspace();
    writeStore();
    renderAll();
  }

  function returnToEdit() {
    stopPlaybackTimer();
    stopConfetti();
    G.mode = 'edit';
    G.judge = null;
    G.playback = null;
    G.selected = [];
    renderAll();
  }

  function advanceAfterWin() {
    if (!G.judge || !G.judge.ok) return;
    const target = nextTarget();
    if (!target) return;
    if (target.kind === 'part') {
      G.part += 1;
    } else {
      G.challenge += 1;
      G.part = 0;
    }
    resetWorkspace();
    writeStore();
    renderAll();
  }

  function traceForCase(compiled, test, result) {
    if (!test.fixedPoint && result && result.steps && result.steps.length) {
      if (result.reason === 'diverge') {
        return { steps: result.steps.slice(0, 81), done: false };
      }
      return { steps: result.steps, done: true };
    }
    return traceTerm(applyArgs(compiled, test.args), 120, test.fixedPoint ? 3 : 0, 12000);
  }

  function scheduleTick() {
    if (!G.playback || !G.playback.playing) return;
    if (G.timeoutId) window.clearTimeout(G.timeoutId);
    const token = ++G.timerToken;
    G.timeoutId = window.setTimeout(function () {
      if (token !== G.timerToken) return;
      G.timeoutId = 0;
      stepForward(true);
    }, PLAY_SPEEDS[G.speed].delay);
  }

  function showCase(index, autoplay) {
    stopPlaybackTimer();
    const test = currentPart().tests[index];
    const result = G.judge.results[index];
    const trace = traceForCase(G.judge.compiled, test, result);
    G.playback = {
      testIndex: index,
      trace: trace,
      step: 0,
      playing: false
    };
    G.mode = 'play';
    if (autoplay && trace.steps.length > 1 && trace.steps.length <= 30) {
      G.playback.playing = true;
    }
    renderPlayback();
    if (G.playback.playing) scheduleTick();
  }

  function inspectTest(index) {
    if (!G.judge) return;
    showCase(index, true);
  }

  function stepForward(auto) {
    if (!G.playback) return;
    if (G.timeoutId) {
      window.clearTimeout(G.timeoutId);
      G.timeoutId = 0;
    }
    G.timerToken += 1;
    const pb = G.playback;
    if (pb.step >= pb.trace.steps.length - 1) {
      pb.playing = false;
      renderPlayback();
      return;
    }
    pb.step += 1;
    if (pb.step >= pb.trace.steps.length - 1) pb.playing = false;
    if (!auto) pb.playing = false;
    renderPlayback();
    if (pb.playing) scheduleTick();
  }

  function stepBack() {
    if (!G.playback) return;
    stopPlaybackTimer();
    if (G.playback.step > 0) G.playback.step -= 1;
    renderPlayback();
  }

  function jumpToResult() {
    if (!G.playback) return;
    stopPlaybackTimer();
    G.playback.step = G.playback.trace.steps.length - 1;
    renderPlayback();
  }

  function togglePlayback() {
    if (!G.playback) return;
    const pb = G.playback;
    if (pb.playing) {
      stopPlaybackTimer();
      renderPlayback();
      return;
    }
    if (pb.step >= pb.trace.steps.length - 1) pb.step = 0;
    pb.playing = true;
    renderPlayback();
    scheduleTick();
  }

  function cycleSpeed() {
    G.speed = (G.speed + 1) % PLAY_SPEEDS.length;
    if (G.playback && G.playback.playing) {
      if (G.timeoutId) {
        window.clearTimeout(G.timeoutId);
        G.timeoutId = 0;
      }
      G.timerToken += 1;
      scheduleTick();
    }
    if (G.playback) renderPlayback();
  }

  function onPlay() {
    if (G.mode !== 'edit') return;
    const compiled = compileItems(G.items);
    if (!compiled) {
      captionEl.textContent = 'Add at least one bird before pressing Play.';
      return;
    }
    stopPlaybackTimer();
    stopConfetti();
    const part = currentPart();
    const results = part.tests.map(function (test) {
      return runTest(compiled, test);
    });
    let firstFail = -1;
    for (let i = 0; i < results.length; i++) {
      if (!results[i].ok) {
        firstFail = i;
        break;
      }
    }
    const allOk = firstFail < 0;
    G.judge = {
      compiled: compiled,
      results: results,
      ok: allOk,
      firstFail: firstFail
    };
    if (allOk) {
      G.solved[partKey(currentChallenge(), part)] = true;
      writeStore();
      renderHud();
      renderMap();
      renderParts();
      renderPalette();
      burstConfetti();
    }
    showCase(allOk ? 0 : firstFail, true);
  }

  function replayCurrent() {
    if (!G.judge) return;
    stopConfetti();
    showCase(G.judge.ok ? 0 : G.judge.firstFail, true);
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
    G.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    resetWorkspace();
    overlay.classList.remove('hidden');
    document.body.classList.add('game-open');
    renderAll();
  }

  function closePanel() {
    stopPlaybackTimer();
    stopConfetti();
    hideGuide();
    G.mode = 'edit';
    G.judge = null;
    G.playback = null;
    overlay.classList.add('hidden');
    document.body.classList.remove('game-open');
  }

  playBtn.addEventListener('click', onPlay);
  undoBtn.addEventListener('click', doUndo);
  redoBtn.addEventListener('click', doRedo);
  hintBtn.addEventListener('click', toggleHint);
  clearBtn.addEventListener('click', clearAll);
  moveLeftBtn.addEventListener('click', function () { moveSelected(-1); });
  moveRightBtn.addEventListener('click', function () { moveSelected(1); });
  groupBtn.addEventListener('click', groupSelected);
  ungroupBtn.addEventListener('click', ungroupSelected);
  deleteBtn.addEventListener('click', deleteSelected);
  backStepBtn.addEventListener('click', stepBack);
  toggleBtn.addEventListener('click', togglePlayback);
  nextStepBtn.addEventListener('click', function () { stepForward(false); });
  speedBtn.addEventListener('click', cycleSpeed);
  resultBtn.addEventListener('click', jumpToResult);
  editsBtn.addEventListener('click', returnToEdit);
  verdictEditBtn.addEventListener('click', returnToEdit);
  verdictReplayBtn.addEventListener('click', replayCurrent);
  verdictNextBtn.addEventListener('click', advanceAfterWin);
  guideBtn.addEventListener('click', openGuide);
  guideClose.addEventListener('click', hideGuide);
  openBtn.addEventListener('click', openPanel);
  exitBtn.addEventListener('click', closePanel);

  window.addEventListener('keydown', function (ev) {
    if (overlay.classList.contains('hidden')) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (G.guideOpen) hideGuide();
      else if (G.mode === 'play') returnToEdit();
      else closePanel();
      return;
    }
    if (G.guideOpen) return;
    const onButton = !!(ev.target && ev.target.closest && ev.target.closest('button'));
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (G.mode !== 'edit') return;
      ev.preventDefault();
      if (ev.shiftKey) doRedo();
      else doUndo();
      return;
    }
    if (G.mode === 'edit') {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const letter = ev.key.toUpperCase();
      if (letter.length === 1 && currentChallenge().birds.indexOf(letter) !== -1) {
        ev.preventDefault();
        insertBird(letter);
        return;
      }
      if (ev.key === 'Backspace') {
        ev.preventDefault();
        deleteBackward();
        return;
      }
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        G.caret = Math.max(0, G.caret - 1);
        G.selected = [];
        renderEditStage();
        return;
      }
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        G.caret = Math.min(G.items.length, G.caret + 1);
        G.selected = [];
        renderEditStage();
        return;
      }
      if (ev.key === 'Enter' && !onButton) {
        ev.preventDefault();
        onPlay();
      }
      return;
    }
    if (G.mode === 'play') {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        stepBack();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        stepForward(false);
      } else if (ev.key === ' ' && !onButton) {
        ev.preventDefault();
        togglePlayback();
      }
    }
  });
})(typeof window !== 'undefined' ? window : global);
