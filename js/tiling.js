/*
 * Wave function collapse for the hero background.
 * Same five tiles as https://github.com/AlessandroBruseghini/wave_collapse_funtion:
 * a blank one and four T-junctions. Cells behind the text are fixed to blank and
 * the ones next to them can't be blank, so the pattern always frames the text.
 */
(function () {
  "use strict";

  // Which sides each tile connects to: [up, right, down, left]
  const TILES = [
    [0, 0, 0, 0], // blank
    [1, 1, 0, 1], // up
    [1, 1, 1, 0], // right
    [1, 0, 1, 1], // left
    [0, 1, 1, 1], // down
  ];
  const BLANK = 0;
  const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const ALL = (1 << TILES.length) - 1;
  const MAX_ATTEMPTS = 200;

  // A cell's options are a bitmask of tiles. NEIGHBOURS[options][side] holds
  // every tile that can sit on that side of a cell with those options.
  const NEIGHBOURS = [];
  const COUNT = [];
  for (let options = 0; options <= ALL; options++) {
    const tiles = TILES.map((_, i) => i).filter((i) => options & (1 << i));
    COUNT[options] = tiles.length;
    NEIGHBOURS[options] = STEPS.map((_, side) => {
      let mask = 0;
      TILES.forEach((other, i) => {
        if (tiles.some((t) => TILES[t][side] === other[(side + 2) % 4])) mask |= 1 << i;
      });
      return mask;
    });
  }

  // One attempt. Returns null when some cell is left without options.
  // hole: { left, right, top, bottom }, the cells behind the text (inclusive).
  function attempt(cols, rows, hole, random) {
    const options = new Uint8Array(cols * rows).fill(ALL);
    const done = new Uint8Array(cols * rows);
    const order = [];

    function propagate(start) {
      const queue = [start];
      while (queue.length) {
        const cell = queue.pop();
        const x = cell % cols;
        const y = (cell - x) / cols;
        for (let side = 0; side < 4; side++) {
          const nx = x + STEPS[side][0];
          const ny = y + STEPS[side][1];
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const next = ny * cols + nx;
          const left = options[next] & NEIGHBOURS[options[cell]][side];
          if (left === 0) return false;
          if (left !== options[next]) {
            options[next] = left;
            queue.push(next);
          }
        }
      }
      return true;
    }

    const fixed = [];
    for (let cell = 0; cell < options.length; cell++) {
      const x = cell % cols;
      const y = Math.floor(cell / cols);
      const dx = Math.max(hole.left - x, x - hole.right, 0);
      const dy = Math.max(hole.top - y, y - hole.bottom, 0);
      if (dx + dy > 1) continue;
      const behindText = dx + dy === 0;
      options[cell] = behindText ? 1 << BLANK : ALL & ~(1 << BLANK);
      done[cell] = behindText ? 1 : 0;
      fixed.push(cell);
    }
    if (!fixed.every(propagate)) return null;

    for (;;) {
      let fewest = Infinity;
      let candidates = [];
      for (let cell = 0; cell < options.length; cell++) {
        if (done[cell]) continue;
        const count = COUNT[options[cell]];
        if (count < fewest) {
          fewest = count;
          candidates = [];
        }
        if (count === fewest) candidates.push(cell);
      }
      if (!candidates.length) break;

      const cell = candidates[Math.floor(random() * candidates.length)];
      const tiles = TILES.map((_, i) => i).filter((i) => options[cell] & (1 << i));
      options[cell] = 1 << tiles[Math.floor(random() * tiles.length)];
      done[cell] = 1;
      order.push(cell);
      if (!propagate(cell)) return null;
    }

    return { cols, rows, order, tiles: Array.from(options, (o) => Math.log2(o)) };
  }

  function solve(cols, rows, hole, random = Math.random) {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const solution = attempt(cols, rows, hole, random);
      if (solution) return solution;
    }
    return null;
  }

  if (typeof document === "undefined") {
    globalThis.tiling = { solve, attempt, TILES, STEPS };
    return;
  }

  const DURATION = 2400; // ms to reveal the whole pattern
  const FLASH = 220; // ms a new tile stays highlighted

  const hero = document.querySelector("[data-tiling]");
  const canvas = hero.querySelector("canvas");
  const text = hero.querySelector(".hero-text");
  const note = document.querySelector(".hero-note");
  const context = canvas.getContext("2d");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let solution = null;
  let layoutKey = "";
  let frame = 0;

  function measure() {
    const area = hero.getBoundingClientRect();
    const box = text.getBoundingClientRect();
    const cols = Math.max(1, Math.round(area.width / (area.width < 640 ? 36 : 48)));
    const size = area.width / cols;
    const rows = Math.ceil(area.height / size);
    return {
      cols,
      rows,
      size,
      width: area.width,
      height: area.height,
      // First and last column and row covered by the text
      hole: {
        left: Math.floor((box.left - area.left) / size),
        right: Math.floor((box.right - area.left) / size),
        top: Math.floor((box.top - area.top) / size),
        bottom: Math.floor((box.bottom - area.top) / size),
      },
    };
  }

  function draw(layout, elapsed) {
    const scale = canvas.width / layout.width;
    const cell = layout.size * scale;
    const half = Math.max(1, Math.round(cell * 0.1));
    const style = getComputedStyle(hero);
    const lineColour = style.getPropertyValue("--tile-line");
    const newColour = style.getPropertyValue("--tile-new");
    const { order, tiles, cols } = solution;

    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < order.length; i++) {
      const shownAt = (i / order.length) * DURATION;
      if (shownAt > elapsed) break;
      const [up, right, down, left] = TILES[tiles[order[i]]];
      const x = order[i] % cols;
      const y = Math.floor(order[i] / cols);
      const x0 = Math.round(x * cell);
      const x1 = Math.round((x + 1) * cell);
      const y0 = Math.round(y * cell);
      const y1 = Math.round((y + 1) * cell);
      const cx = Math.round((x0 + x1) / 2);
      const cy = Math.round((y0 + y1) / 2);

      context.fillStyle = elapsed - shownAt < FLASH ? newColour : lineColour;
      if (up) context.fillRect(cx - half, y0, half * 2, cy + half - y0);
      if (down) context.fillRect(cx - half, cy - half, half * 2, y1 - cy + half);
      if (left) context.fillRect(x0, cy - half, cx + half - x0, half * 2);
      if (right) context.fillRect(cx - half, cy - half, x1 - cx + half, half * 2);
    }
  }

  function render({ fresh, animate }) {
    cancelAnimationFrame(frame);
    const layout = measure();
    const { cols, rows, hole } = layout;
    const key = [cols, rows, ...Object.values(hole)].join();

    if (fresh || key !== layoutKey) {
      solution = solve(cols, rows, hole);
      layoutKey = key;
    }

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(layout.width * ratio);
    canvas.height = Math.round(layout.height * ratio);
    if (!solution) return;

    if (!animate || reducedMotion.matches) {
      draw(layout, Infinity);
      return;
    }
    let start;
    frame = requestAnimationFrame(function step(now) {
      start ??= now;
      const elapsed = now - start;
      draw(layout, elapsed);
      if (elapsed < DURATION + FLASH) frame = requestAnimationFrame(step);
    });
  }

  document.fonts.ready.then(() => {
    render({ fresh: true, animate: true });
    note.hidden = false;
    note.querySelector("[data-regenerate]").addEventListener("click", () => {
      render({ fresh: true, animate: true });
    });

    let width = hero.clientWidth;
    let height = hero.clientHeight;
    new ResizeObserver(() => {
      if (hero.clientWidth === width && hero.clientHeight === height) return;
      width = hero.clientWidth;
      height = hero.clientHeight;
      render({ fresh: false, animate: false });
    }).observe(hero);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      render({ fresh: false, animate: false });
    });
  });
})();
