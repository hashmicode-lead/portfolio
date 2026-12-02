/* Loop — a Slitherlink puzzle.
   Draw one closed loop through the dots. Every number counts how many of its
   sides the loop runs along. Three stages of five puzzles, unlocked by progress.

   The board is generated from a random connected block of cells: its boundary
   is a single rectilinear loop, and the clue numbers are read off that loop.
   Any loop that satisfies every number and closes on itself is accepted. */
(function () {
  "use strict";

  var LEVELS = 5;
  var STORE_KEY = "loop.progress.v1";
  var COACH_KEY = "loop.coach.v1";

  var STAGES = [
    {
      id: "easy", name: "Easy", cells: 3, time: 210,
      sub: "3 \u00d7 3 grid \u00b7 every number shown",
      reveal: [1, 0.92, 0.84, 0.76, 0.7]
    },
    {
      id: "medium", name: "Medium", cells: 4, time: 360,
      sub: "4 \u00d7 4 grid \u00b7 a few numbers hidden",
      reveal: [0.9, 0.82, 0.74, 0.66, 0.58]
    },
    {
      id: "hard", name: "Hard", cells: 5, time: 540,
      sub: "5 \u00d7 5 grid \u00b7 sparse clues",
      reveal: [0.84, 0.76, 0.66, 0.58, 0.5]
    }
  ];

  var ICONS = [
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M12 3.6v16.8"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="1"/><path d="M3.6 12h16.8M12 3.6v16.8"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.4" y="2.4" width="19.2" height="19.2" rx="1"/><path d="M8.4 2.4v19.2M15.6 2.4v19.2M2.4 8.4h19.2M2.4 15.6h19.2"/></svg>'
  ];
  var LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';

  var COACH = [
    {
      t: "Tap between the dots",
      p: "Tap any gap between two dots to run a line through it. Tap it again to cross that gap out, and a third time to clear it."
    },
    {
      t: "Numbers count sides",
      p: "A number says how many of its four sides the loop runs along. A 3 means every side but one; a 2 means two of the four."
    },
    {
      t: "Close one loop",
      p: "Every dot is used by exactly two lines and the whole thing joins into one closed loop \u2014 no dead ends, no second loop."
    }
  ];

  /* ---------- tiny helpers ---------- */

  var el = function (id) { return document.getElementById(id); };

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function clock(seconds) {
    var s = Math.max(0, Math.round(seconds));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  function starRow(stars) {
    var out = "";
    for (var i = 0; i < 3; i++) out += i < stars ? "\u2605" : '<span class="off">\u2605</span>';
    return out;
  }

  /* ---------- puzzle model ---------- */

  function sideIds(x, y) {
    return ["h" + x + "," + y, "h" + x + "," + (y + 1), "v" + x + "," + y, "v" + (x + 1) + "," + y];
  }

  function buildGraph(cols, rows) {
    var segs = new Map();
    var stride = cols + 1;
    for (var y = 0; y <= rows; y++) {
      for (var x = 0; x < cols; x++) {
        segs.set("h" + x + "," + y, { k: "h", x: x, y: y, a: y * stride + x, b: y * stride + x + 1 });
      }
    }
    for (y = 0; y < rows; y++) {
      for (x = 0; x <= cols; x++) {
        segs.set("v" + x + "," + y, { k: "v", x: x, y: y, a: y * stride + x, b: (y + 1) * stride + x });
      }
    }
    return segs;
  }

  function growRegion(rng, cols, rows, min, max) {
    var target = min + Math.floor(rng() * (max - min + 1));
    var cells = new Set();
    var frontier = [];
    var key = function (x, y) { return y * cols + x; };
    var neighbours = function (x, y) {
      var out = [];
      if (x > 0) out.push([x - 1, y]);
      if (y > 0) out.push([x, y - 1]);
      if (x < cols - 1) out.push([x + 1, y]);
      if (y < rows - 1) out.push([x, y + 1]);
      return out;
    };
    var add = function (x, y) {
      cells.add(key(x, y));
      neighbours(x, y).forEach(function (n) {
        if (!cells.has(key(n[0], n[1]))) frontier.push(n);
      });
    };
    add(Math.floor(rng() * cols), Math.floor(rng() * rows));
    while (cells.size < target && frontier.length) {
      var pick = Math.floor(rng() * frontier.length);
      var cell = frontier.splice(pick, 1)[0];
      if (!cells.has(key(cell[0], cell[1]))) add(cell[0], cell[1]);
    }
    return cells;
  }

  function regionBoundary(cells, cols, rows) {
    var edges = [];
    cells.forEach(function (k) {
      var x = k % cols;
      var y = (k - x) / cols;
      if (y === 0 || !cells.has((y - 1) * cols + x)) edges.push("h" + x + "," + y);
      if (y === rows - 1 || !cells.has((y + 1) * cols + x)) edges.push("h" + x + "," + (y + 1));
      if (x === 0 || !cells.has(y * cols + x - 1)) edges.push("v" + x + "," + y);
      if (x === cols - 1 || !cells.has(y * cols + x + 1)) edges.push("v" + (x + 1) + "," + y);
    });
    return edges;
  }

  function singleLoop(ids, segs) {
    if (!ids || ids.length < 4) return false;
    var degree = new Map();
    var adj = new Map();
    for (var i = 0; i < ids.length; i++) {
      var seg = segs.get(ids[i]);
      if (!seg) return false;
      degree.set(seg.a, (degree.get(seg.a) || 0) + 1);
      degree.set(seg.b, (degree.get(seg.b) || 0) + 1);
      if (!adj.has(seg.a)) adj.set(seg.a, []);
      if (!adj.has(seg.b)) adj.set(seg.b, []);
      adj.get(seg.a).push(seg.b);
      adj.get(seg.b).push(seg.a);
    }
    var ok = true;
    degree.forEach(function (d) { if (d !== 2) ok = false; });
    if (!ok) return false;
    var start = degree.keys().next().value;
    var seen = new Set([start]);
    var stack = [start];
    while (stack.length) {
      var p = stack.pop();
      var next = adj.get(p) || [];
      for (var j = 0; j < next.length; j++) {
        if (!seen.has(next[j])) {
          seen.add(next[j]);
          stack.push(next[j]);
        }
      }
    }
    return seen.size === degree.size;
  }

  function makePuzzle(cols, rows, reveal, seed) {
    var rng = mulberry32(seed);
    var segs = buildGraph(cols, rows);
    var nCells = cols * rows;
    var min = Math.max(4, Math.round(nCells * 0.32));
    var max = Math.max(min + 1, Math.round(nCells * 0.6));

    var cells = null;
    var edges = null;
    for (var attempt = 0; attempt < 800; attempt++) {
      var candidate = growRegion(rng, cols, rows, min, max);
      var border = regionBoundary(candidate, cols, rows);
      if (singleLoop(border, segs)) {
        cells = candidate;
        edges = border;
        break;
      }
    }
    if (!cells) {
      cells = new Set();
      var w = Math.max(2, cols - 1);
      var h = Math.max(2, rows - 1);
      for (var cy = 0; cy < h; cy++) for (var cx = 0; cx < w; cx++) cells.add(cy * cols + cx);
      edges = regionBoundary(cells, cols, rows);
    }

    var sol = new Set(edges);
    var nums = new Array(nCells).fill(0);
    var clues = [];
    var hidden = [];

    for (cy = 0; cy < rows; cy++) {
      for (cx = 0; cx < cols; cx++) {
        var sides = sideIds(cx, cy);
        var n = 0;
        for (var s = 0; s < sides.length; s++) if (sol.has(sides[s])) n++;
        nums[cy * cols + cx] = n;
        if (n > 0) {
          var clue = { x: cx, y: cy, n: n, shown: n === 3 || rng() < reveal };
          clues.push(clue);
          if (!clue.shown) hidden.push(clue);
        }
      }
    }

    var shownCount = clues.filter(function (c) { return c.shown; }).length;
    while (shownCount < Math.min(4, clues.length) && hidden.length) {
      hidden.pop().shown = true;
      shownCount++;
    }

    return { cols: cols, rows: rows, segs: segs, clues: clues, sol: sol, nums: nums };
  }

  /* ---------- progress ---------- */

  var progress = loadProgress();

  function loadProgress() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (err) {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(progress));
    } catch (err) {
      /* private mode — keep playing, just do not remember */
    }
  }

  function best(stageId, level) {
    var record = progress[stageId];
    return record ? record[level] || null : null;
  }

  function countSolved(stageId) {
    var out = 0;
    for (var i = 1; i <= LEVELS; i++) if (best(stageId, i)) out++;
    return out;
  }

  function stageIndex(stageId) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === stageId) return i;
    return -1;
  }

  function stageOpen(index) {
    if (index <= 0) return true;
    return countSolved(STAGES[index - 1].id) === LEVELS;
  }

  function levelOpen(stageId, level) {
    var index = stageIndex(stageId);
    if (index < 0 || !stageOpen(index)) return false;
    return level === 1 || Boolean(best(stageId, level - 1));
  }

  /* ---------- views ---------- */

  var puzzle = null;
  var play = null;

  function showHome() {
    stopTimer();
    closeSheet();
    hideCoach();
    renderHome();
    el("home").hidden = false;
    el("game").hidden = true;
    window.scrollTo(0, 0);
  }

  function showGame() {
    el("home").hidden = true;
    el("game").hidden = false;
    window.scrollTo(0, 0);
  }

  function startLevel(stageId, level) {
    var stage = STAGES[stageIndex(stageId)];
    if (!stage || level < 1 || level > LEVELS) return;
    if (!levelOpen(stageId, level)) return;

    puzzle = makePuzzle(stage.cells, stage.cells, stage.reveal[level - 1], hash(stageId + ":" + level));
    play = {
      stage: stage,
      level: level,
      on: new Set(),
      cross: new Set(),
      undo: [],
      hints: 0,
      autoCheck: false,
      done: false,
      remaining: stage.time,
      tick: null
    };

    el("gStage").textContent = stage.name;
    el("gLevel").textContent = "Level " + level;
    el("checkBtn").setAttribute("aria-pressed", "false");

    closeSheet();
    showGame();
    renderBoard();
    updateTools();
    startTimer();
    maybeCoach();
  }

  /* ---------- home ---------- */

  function ringSvg() {
    var radii = [46, 33, 20];
    var opacities = [1, 0.55, 0.28];
    var out = "";
    STAGES.forEach(function (stage, i) {
      var p = countSolved(stage.id) / LEVELS;
      var r = radii[i];
      var c = 2 * Math.PI * r;
      out += '<circle class="ring-track" cx="52" cy="52" r="' + r + '"/>';
      out += '<circle class="ring-fill" cx="52" cy="52" r="' + r + '" stroke-opacity="' + opacities[i] +
        '" stroke-dasharray="' + c + '" stroke-dashoffset="' + c * (1 - p) + '"/>';
    });
    return out;
  }

  function legendHtml() {
    var opacities = [1, 0.55, 0.28];
    return STAGES.map(function (stage, i) {
      var n = countSolved(stage.id);
      return '<li class="' + (n === LEVELS ? "show-check" : "") + '">' +
        '<i style="opacity:' + opacities[i] + '"></i>' +
        '<span class="lg-name">' + stage.name + "</span>" +
        '<span class="lg-val"><b>' + n + "</b> / " + LEVELS + "</span>" +
        '<svg class="lg-check" viewBox="0 0 18 18" aria-hidden="true"><path d="m3 9.5 4 4 8-8"/></svg>' +
        "</li>";
    }).join("");
  }

  function stageHtml(stage, index) {
    var open = stageOpen(index);
    var done = countSolved(stage.id);
    var head =
      '<div class="stage-top">' +
        '<span class="badge">' + ICONS[index % ICONS.length] + "</span>" +
        '<div class="stage-meta">' +
          '<h2 class="stage-name">' + stage.name + "</h2>" +
          '<p class="stage-sub">' + stage.sub + "</p>" +
        "</div>" +
        '<span class="stage-status ' + (done === LEVELS ? "done" : "") + '">' +
          (open ? done + " / " + LEVELS : "Locked") +
        "</span>" +
      "</div>";

    if (!open) {
      return '<article class="stage locked">' + head +
        '<p class="lock-note">' + LOCK_ICON +
        "<span>Finish " + STAGES[index - 1].name + " to open this stage.</span></p></article>";
    }

    var nextLevel = 0;
    var buttons = "";
    for (var l = 1; l <= LEVELS; l++) {
      var rec = best(stage.id, l);
      var unlocked = l === 1 || Boolean(best(stage.id, l - 1));
      if (!rec && unlocked && !nextLevel) nextLevel = l;
      var cls = rec ? "level done" : unlocked && nextLevel === l ? "level next" : "level";
      buttons += '<button class="' + cls + '" type="button" data-stage="' + stage.id +
        '" data-level="' + l + '"' + (unlocked ? "" : " disabled") + ">" +
        "<span>" + l + "</span>" +
        "<small>" + (rec ? starRow(rec.stars) : unlocked ? "Play" : "Locked") + "</small>" +
        "</button>";
    }

    var continueBtn = nextLevel
      ? '<button class="continue" type="button" data-stage="' + stage.id + '" data-level="' + nextLevel + '">' +
        (done ? "Continue" : "Start") + " \u00b7 Level " + nextLevel + "</button>"
      : "";

    return '<article class="stage">' + head + '<div class="levels">' + buttons + "</div>" + continueBtn + "</article>";
  }

  function renderHome() {
    var solved = STAGES.reduce(function (n, s) { return n + countSolved(s.id); }, 0);
    el("progTotal").innerHTML = "<b>" + solved + "</b> of " + STAGES.length * LEVELS + " puzzles solved";
    el("rings").innerHTML = ringSvg();
    el("legend").innerHTML = legendHtml();
    el("stages").innerHTML = STAGES.map(stageHtml).join("");

    var buttons = el("stages").querySelectorAll("[data-level]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        startLevel(this.dataset.stage, Number(this.dataset.level));
      });
    }
  }

  /* ---------- board ---------- */

  function renderBoard() {
    if (!puzzle) return;
    var cols = puzzle.cols;
    var rows = puzzle.rows;
    var wrapWidth = el("boardWrap").clientWidth || 560;
    var avail = Math.min(wrapWidth, 600);
    var cell = Math.max(40, Math.min(96, Math.round(avail / (cols + 0.55))));
    var pad = Math.round(cell * 0.52);
    var thick = Math.max(6, Math.round(cell * 0.115));
    var width = pad * 2 + cols * cell;
    var height = pad * 2 + rows * cell;
    var at = function (v) { return pad + v * cell; };
    var out = "";

    out += '<rect class="board-card" x="0.5" y="0.5" width="' + (width - 1) + '" height="' + (height - 1) +
      '" rx="' + Math.round(cell * 0.35) + '"/>';

    out += '<g class="tints">';
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        out += '<rect class="cell-tint" data-c="' + x + "," + y + '" x="' + at(x) + '" y="' + at(y) +
          '" width="' + cell + '" height="' + cell + '" rx="' + Math.round(cell * 0.1) + '"/>';
      }
    }
    out += "</g>";

    out += '<g class="grid">';
    puzzle.segs.forEach(function (seg) {
      var x1 = at(seg.x);
      var y1 = at(seg.y);
      var x2 = seg.k === "h" ? at(seg.x + 1) : x1;
      var y2 = seg.k === "h" ? y1 : at(seg.y + 1);
      out += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>';
    });
    out += "</g>";

    out += '<g class="segs">';
    puzzle.segs.forEach(function (seg, id) {
      var cx = at(seg.x) + (seg.k === "h" ? cell / 2 : 0);
      var cy = at(seg.y) + (seg.k === "h" ? 0 : cell / 2);
      var hitLong = cell;
      var hitShort = Math.max(30, thick * 2.8);
      var hitW = seg.k === "h" ? hitLong : hitShort;
      var hitH = seg.k === "h" ? hitShort : hitLong;
      out += '<g class="seg" data-e="' + id + '">';
      out += '<rect class="hit" x="' + (cx - hitW / 2) + '" y="' + (cy - hitH / 2) +
        '" width="' + hitW + '" height="' + hitH + '"/>';
      if (seg.k === "h") {
        out += '<rect class="edge" x="' + at(seg.x) + '" y="' + (cy - thick / 2) + '" width="' + cell +
          '" height="' + thick + '" rx="' + thick / 2 + '"/>';
      } else {
        out += '<rect class="edge" x="' + (cx - thick / 2) + '" y="' + at(seg.y) + '" width="' + thick +
          '" height="' + cell + '" rx="' + thick / 2 + '"/>';
      }
      var arm = thick * 1.35;
      out += '<path class="cross" d="M' + (cx - arm) + " " + (cy - arm) + "L" + (cx + arm) + " " + (cy + arm) +
        "M" + (cx + arm) + " " + (cy - arm) + "L" + (cx - arm) + " " + (cy + arm) + '"/>';
      out += "</g>";
    });
    out += "</g>";

    out += '<g class="dots">';
    for (y = 0; y <= rows; y++) {
      for (x = 0; x <= cols; x++) {
        out += '<circle class="dot" cx="' + at(x) + '" cy="' + at(y) + '" r="' +
          Math.max(2.2, thick * 0.33) + '"/>';
      }
    }
    out += "</g>";

    out += '<g class="clues">';
    puzzle.clues.forEach(function (clue) {
      if (!clue.shown) return;
      out += '<text class="clue" data-c="' + clue.x + "," + clue.y + '" x="' + (at(clue.x) + cell / 2) +
        '" y="' + (at(clue.y) + cell / 2) + '" style="font-size:' + Math.round(cell * 0.44) + 'px">' +
        clue.n + "</text>";
    });
    out += "</g>";

    var board = el("board");
    board.setAttribute("viewBox", "0 0 " + width + " " + height);
    board.setAttribute("aria-label", "Puzzle board, " + cols + " by " + rows);
    board.style.width = width + "px";
    board.innerHTML = out;
    paint();
  }

  function countAround(x, y) {
    var sides = sideIds(x, y);
    var n = 0;
    for (var i = 0; i < sides.length; i++) if (play.on.has(sides[i])) n++;
    return n;
  }

  function overfull(id) {
    var seg = puzzle.segs.get(id);
    var a = 0;
    var b = 0;
    play.on.forEach(function (other) {
      var o = puzzle.segs.get(other);
      if (o.a === seg.a || o.b === seg.a) a++;
      if (o.a === seg.b || o.b === seg.b) b++;
    });
    return a > 2 || b > 2;
  }

  function paint() {
    var board = el("board");
    if (!play) return;
    board.classList.toggle("solved", play.done);
    var segEls = board.querySelectorAll(".seg");
    for (var i = 0; i < segEls.length; i++) {
      var group = segEls[i];
      var id = group.dataset.e;
      var edge = group.querySelector(".edge");
      var cross = group.querySelector(".cross");
      var on = play.on.has(id);
      edge.classList.toggle("on", on);
      cross.classList.toggle("on", play.cross.has(id));
      edge.classList.toggle("bad", play.autoCheck && !play.done && on && overfull(id));
    }
    var clueEls = board.querySelectorAll(".clue");
    for (i = 0; i < clueEls.length; i++) {
      var text = clueEls[i];
      var parts = text.dataset.c.split(",");
      var cx = Number(parts[0]);
      var cy = Number(parts[1]);
      var need = Number(text.textContent);
      var have = countAround(cx, cy);
      text.classList.toggle("ok", have === need);
      text.classList.toggle("over", play.autoCheck && have > need);
    }
    if (play.done) {
      var tints = board.querySelectorAll(".cell-tint");
      for (i = 0; i < tints.length; i++) {
        var xy = tints[i].dataset.c.split(",");
        tints[i].classList.toggle("in", insideAt(Number(xy[0]), Number(xy[1])));
      }
    }
  }

  function insideAt(x, y) {
    var crossings = 0;
    for (var vx = 0; vx <= x; vx++) if (play.on.has("v" + vx + "," + y)) crossings++;
    return crossings % 2 === 1;
  }

  /* ---------- play ---------- */

  function toggle(id) {
    if (!play || play.done) return;
    var previous = play.on.has(id) ? "on" : play.cross.has(id) ? "cross" : "off";
    if (previous === "off") {
      play.on.add(id);
    } else if (previous === "on") {
      play.on.delete(id);
      play.cross.add(id);
    } else {
      play.cross.delete(id);
    }
    play.undo.push({ id: id, previous: previous });
    paint();
    if (play.on.size >= 4 && isWin()) finish();
  }

  function undo() {
    if (!play || !play.undo.length) return;
    var last = play.undo.pop();
    play.on.delete(last.id);
    play.cross.delete(last.id);
    if (last.previous === "on") play.on.add(last.id);
    if (last.previous === "cross") play.cross.add(last.id);
    paint();
  }

  function clearBoard() {
    if (!play) return;
    play.on.clear();
    play.cross.clear();
    play.undo = [];
    paint();
    toast("Board cleared.");
  }

  function isWin() {
    if (play.on.size < 4) return false;
    for (var y = 0; y < puzzle.rows; y++) {
      for (var x = 0; x < puzzle.cols; x++) {
        if (countAround(x, y) !== puzzle.nums[y * puzzle.cols + x]) return false;
      }
    }
    return singleLoop(Array.from(play.on), puzzle.segs);
  }

  function finish() {
    play.done = true;
    stopTimer();
    paint();
    var elapsed = play.stage.time - play.remaining;
    var stars = 3;
    if (play.hints > 0) stars -= 1;
    if (elapsed > play.stage.time * 0.7) stars -= 1;
    if (stars < 1) stars = 1;

    var record = progress[play.stage.id] || (progress[play.stage.id] = {});
    var previous = record[play.level];
    if (!previous || stars > previous.stars) {
      record[play.level] = { stars: stars, time: elapsed };
      saveProgress();
    }

    window.setTimeout(function () {
      winSheet(stars, elapsed);
    }, 650);
  }

  /* ---------- timer ---------- */

  function startTimer() {
    stopTimer();
    updateTimer();
    play.tick = window.setInterval(function () {
      if (!play || play.done) return;
      play.remaining -= 1;
      updateTimer();
      if (play.remaining <= 0) timeUp();
    }, 1000);
  }

  function stopTimer() {
    if (play && play.tick) {
      window.clearInterval(play.tick);
      play.tick = null;
    }
  }

  function updateTimer() {
    var timer = el("timer");
    timer.textContent = clock(play.remaining);
    timer.classList.toggle("warn", play.remaining <= 30 && play.remaining > 10);
    timer.classList.toggle("danger", play.remaining <= 10);
  }

  function timeUp() {
    play.remaining = 0;
    play.done = true;
    stopTimer();
    updateTimer();
    openSheet({
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M12 8v4.6l3 1.8"/></svg>',
      title: "Out of time",
      text: "The clock ran the loop. Same puzzle, fresh clock?",
      actions: [
        { label: "Try again", primary: true, onClick: function () { startLevel(play.stage.id, play.level); } },
        { label: "Back to levels", onClick: showHome }
      ]
    });
  }

  /* ---------- sheets ---------- */

  function openSheet(opt) {
    var scrim = el("scrim");
    el("sheetIcon").innerHTML = opt.icon || "";
    el("sheetTitle").textContent = opt.title || "";
    el("sheetText").textContent = opt.text || "";
    el("sheetBody").innerHTML = opt.body || "";
    var actions = el("sheetActions");
    actions.innerHTML = "";
    (opt.actions || []).forEach(function (action) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "sheet-btn" + (action.primary ? " primary" : "");
      button.textContent = action.label;
      button.addEventListener("click", action.onClick);
      actions.appendChild(button);
    });
    scrim.hidden = false;
    window.requestAnimationFrame(function () { scrim.classList.add("open"); });
  }

  function closeSheet() {
    var scrim = el("scrim");
    if (!scrim) return;
    scrim.classList.remove("open");
    scrim.hidden = true;
  }

  function nextUp(afterStageId, afterLevel) {
    var index = stageIndex(afterStageId);
    var nextLevel = afterLevel + 1;
    if (nextLevel <= LEVELS && levelOpen(afterStageId, nextLevel)) {
      return { stage: afterStageId, level: nextLevel };
    }
    for (var i = index + 1; i < STAGES.length; i++) {
      if (stageOpen(i)) return { stage: STAGES[i].id, level: 1 };
    }
    return null;
  }

  function winSheet(stars, elapsed) {
    var stage = play.stage;
    var level = play.level;
    var next = nextUp(stage.id, level);
    var body =
      '<div class="big-stars">' + starRow(stars) + "</div>" +
      '<div class="stats">' +
        '<div class="stat"><b>' + clock(elapsed) + "</b><span>Time</span></div>" +
        '<div class="stat"><b>' + play.on.size + "</b><span>Segments</span></div>" +
        '<div class="stat"><b>' + play.hints + "</b><span>Hints</span></div>" +
      "</div>";

    var actions = [];
    if (next) {
      actions.push({
        label: "Next \u00b7 " + stageName(next.stage) + " " + next.level,
        primary: true,
        onClick: function () { startLevel(next.stage, next.level); }
      });
    }
    actions.push({
      label: "Play again",
      onClick: function () { startLevel(stage.id, level); }
    });
    actions.push({ label: "Back to levels", onClick: showHome });

    openSheet({
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12.6 5.4 5.4L20 6"/></svg>',
      title: "Loop closed",
      text: stage.name + " \u00b7 Level " + level + " solved.",
      body: body,
      actions: actions
    });
  }

  function stageName(id) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i].name;
    return "";
  }

  /* ---------- toast + coach ---------- */

  var toastTimer = null;

  function toast(message) {
    var node = el("toast");
    node.textContent = message;
    node.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { node.classList.remove("show"); }, 2200);
  }

  var coachStep = 0;

  function maybeCoach() {
    var seen = false;
    try { seen = localStorage.getItem(COACH_KEY) === "1"; } catch (err) { seen = false; }
    if (seen || play.stage.id !== "easy" || play.level !== 1) return;
    coachStep = 0;
    paintCoach();
    el("coach").hidden = false;
  }

  function paintCoach() {
    var steps = el("coachSteps").children;
    for (var i = 0; i < steps.length; i++) steps[i].classList.toggle("on", i <= coachStep);
    el("coachTitle").textContent = COACH[coachStep].t;
    el("coachText").textContent = COACH[coachStep].p;
    el("coachNext").textContent = coachStep === COACH.length - 1 ? "Got it" : "Next";
  }

  function hideCoach() {
    var coach = el("coach");
    if (!coach) return;
    coach.hidden = true;
    try { localStorage.setItem(COACH_KEY, "1"); } catch (err) { /* ignore */ }
  }

  /* ---------- hints ---------- */

  function hint() {
    if (!play || play.done) return;
    var missing = Array.from(puzzle.sol).filter(function (id) { return !play.on.has(id); });
    if (!missing.length) {
      toast("Every side is already in place.");
      return;
    }
    var id = missing[Math.floor(Math.random() * missing.length)];

    var misread = Array.from(play.cross).filter(function (cid) { return puzzle.sol.has(cid); });
    if (misread.length) play.cross.delete(misread[0]);

    var group = null;
    var segEls = el("board").querySelectorAll(".seg");
    for (var i = 0; i < segEls.length; i++) if (segEls[i].dataset.e === id) group = segEls[i];
    if (group) {
      var edge = group.querySelector(".edge");
      edge.classList.add("target");
      window.setTimeout(function () {
        edge.classList.remove("target");
        paint();
      }, 2600);
    }

    play.hints++;
    play.remaining = Math.max(6, play.remaining - 15);
    updateTimer();
    var timer = el("timer");
    timer.classList.add("penalty");
    window.setTimeout(function () { timer.classList.remove("penalty"); }, 700);
    toast("This side is part of the loop.");
  }

  /* ---------- wiring ---------- */

  function updateTools() {
    var undoBtn = el("undoBtn");
    if (undoBtn) undoBtn.disabled = !play || !play.undo.length;
    var hintBtn = el("hintBtn");
    if (hintBtn) hintBtn.disabled = !play || play.done;
    var checkBtn = el("checkBtn");
    if (checkBtn) checkBtn.disabled = !play || play.done;
    var clearBtn = el("clearBtn");
    if (clearBtn) clearBtn.disabled = !play || play.done;
  }

  var resizeTimer = null;

  function boot() {
    el("board").addEventListener("click", function (event) {
      var target = event.target;
      while (target && target !== this && !(target.dataset && target.dataset.e)) target = target.parentNode;
      if (!target || target === this || !target.dataset.e) return;
      toggle(target.dataset.e);
    });

    el("backBtn").addEventListener("click", function (event) {
      event.preventDefault();
      showHome();
    });

    el("undoBtn").addEventListener("click", function () { undo(); updateTools(); });
    el("hintBtn").addEventListener("click", hint);
    el("clearBtn").addEventListener("click", function () { clearBoard(); updateTools(); });

    el("checkBtn").addEventListener("click", function () {
      if (!play) return;
      play.autoCheck = !play.autoCheck;
      this.setAttribute("aria-pressed", play.autoCheck ? "true" : "false");
      paint();
      toast(play.autoCheck ? "Watching for mistakes." : "Mistakes hidden.");
    });

    el("coachNext").addEventListener("click", function () {
      if (coachStep < COACH.length - 1) {
        coachStep++;
        paintCoach();
      } else {
        hideCoach();
      }
    });

    el("scrim").addEventListener("click", function (event) {
      if (event.target === this) closeSheet();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (!el("scrim").hidden) closeSheet();
      }
      if (!play || play.done || el("game").hidden) return;
      if (event.key === "z" || event.key === "Z") { undo(); updateTools(); }
      if (event.key === "h" || event.key === "H") hint();
    });

    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (play && !el("game").hidden && !el("home").hidden === false) renderBoard();
        if (play && !el("game").hidden) renderBoard();
      }, 160);
    });

    el("checkBtn").setAttribute("aria-pressed", "false");
    renderHome();
    showHome();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
