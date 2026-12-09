/* ==========================================================================
   ASCII-Feld
   Ein langsam fließendes Interferenzmuster aus Zeichen. Die Maus "erhitzt"
   die Zeichen in ihrer Nähe (heller), ein Klick schickt eine Welle los.
   - Zeiger folgt mit einer kritisch gedämpften Feder (kein Nachschwingen)
   - 30 fps, pausiert im Hintergrund-Tab
   - prefers-reduced-motion: ein einziges statisches Bild
   ========================================================================== */
(() => {
  const canvas = document.getElementById("field");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Einstellungen ---------- */
  const CHARS = " .·:-=+*#%";
  const BG = "#131211";
  const COLORS = [
    "rgba(237, 232, 226, 0.08)",  // leise
    "rgba(237, 232, 226, 0.17)",  // dichter
    "rgba(237, 232, 226, 0.34)",  // heller (Nähe Zeiger)
    "rgba(237, 232, 226, 0.55)",  // am hellsten
  ];
  const FONT_SIZE = 13;
  const CELL_W = 13;
  const CELL_H = 20;
  const FPS = 30;
  const POINTER_RADIUS = 190;
  const RIPPLE_SPEED = 620;   // px/s
  const RIPPLE_LIFE = 1.7;    // s
  const RIPPLE_WIDTH = 46;    // px
  const SPRING_RESPONSE = 0.35; // s, kritisch gedämpft

  /* ---------- Zustand ---------- */
  let width = 0, height = 0, dpr = 1, cols = 0, rows = 0;
  let bucketX = [], bucketY = [], bucketC = [], bucketN = [];

  const pointer = {
    x: 0, y: 0, vx: 0, vy: 0,   // dargestellte Position + Geschwindigkeit
    tx: 0, ty: 0,               // Ziel (echter Zeiger)
    strength: 0, targetStrength: 0,
    seen: false,
  };
  const ripples = [];

  /* ---------- Größe ---------- */
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cols = Math.ceil(width / CELL_W) + 1;
    rows = Math.ceil(height / CELL_H) + 1;
    const max = cols * rows;
    for (let b = 0; b < COLORS.length; b++) {
      bucketX[b] = new Float32Array(max);
      bucketY[b] = new Float32Array(max);
      bucketC[b] = new Uint8Array(max);
    }
    if (reduceMotion) draw(8);
  }

  /* ---------- Feld ---------- */
  // Drei ineinander verschobene Sinuswellen: billig, aber organisch.
  function field(cx, cy, t) {
    const nx = cx * 0.075;
    const ny = cy * 0.11;
    const a = Math.sin(nx + t * 0.32 + Math.sin(ny * 0.7 + t * 0.21) * 1.6);
    const b = Math.sin(ny * 1.15 - t * 0.27 + Math.sin(nx * 0.55 - t * 0.17) * 1.3);
    const c = Math.sin((nx * 0.6 + ny * 0.8) * 0.7 + t * 0.12);
    const v = (a + b + c + 3) / 6; // 0..1
    return v * v;                  // Kontrast: mehr Leere, klarere Bänder
  }

  /* ---------- Zeichnen ---------- */
  function draw(t) {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, width, height);

    for (let b = 0; b < COLORS.length; b++) bucketN[b] = 0;

    const px = pointer.x, py = pointer.y, ps = pointer.strength;
    const r2 = POINTER_RADIUS * POINTER_RADIUS;
    const nChars = CHARS.length;

    for (let row = 0; row < rows; row++) {
      const y = row * CELL_H + CELL_H * 0.5;
      for (let col = 0; col < cols; col++) {
        const x = col * CELL_W + CELL_W * 0.5;
        let v = field(col, row, t);

        // Zeiger
        let heat = 0;
        if (ps > 0.001) {
          const dx = x - px, dy = y - py;
          const d2 = dx * dx + dy * dy;
          if (d2 < r2) {
            const f = 1 - Math.sqrt(d2) / POINTER_RADIUS;
            heat = f * f * ps;
          }
        }

        // Wellen
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i];
          const dx = x - rp.x, dy = y - rp.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const ring = 1 - Math.abs(d - rp.r) / RIPPLE_WIDTH;
          if (ring > 0) heat += ring * rp.a;
        }

        v += heat * 0.75;
        if (v < 0.2) continue;

        const ci = Math.min(nChars - 1, (v * nChars) | 0);
        if (ci === 0) continue;

        let bucket = v > 0.62 ? 1 : 0;
        if (heat > 0.14) bucket = 2;
        if (heat > 0.5) bucket = 3;

        const n = bucketN[bucket]++;
        bucketX[bucket][n] = x;
        bucketY[bucket][n] = y;
        bucketC[bucket][n] = ci;
      }
    }

    ctx.font = `500 ${FONT_SIZE}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let b = 0; b < COLORS.length; b++) {
      const n = bucketN[b];
      if (!n) continue;
      ctx.fillStyle = COLORS[b];
      const xs = bucketX[b], ys = bucketY[b], cs = bucketC[b];
      for (let i = 0; i < n; i++) ctx.fillText(CHARS[cs[i]], xs[i], ys[i]);
    }
  }

  /* ---------- Physik ---------- */
  const omega = (2 * Math.PI) / SPRING_RESPONSE;
  function step(dt) {
    // Kritisch gedämpfte Feder je Achse: folgt dem Zeiger weich, ohne Überschwingen
    const ax = omega * omega * (pointer.tx - pointer.x) - 2 * omega * pointer.vx;
    const ay = omega * omega * (pointer.ty - pointer.y) - 2 * omega * pointer.vy;
    pointer.vx += ax * dt; pointer.vy += ay * dt;
    pointer.x += pointer.vx * dt; pointer.y += pointer.vy * dt;

    pointer.strength += (pointer.targetStrength - pointer.strength) * Math.min(1, dt * 5);

    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.age += dt;
      rp.r = rp.age * RIPPLE_SPEED;
      rp.a = 1.1 * (1 - rp.age / RIPPLE_LIFE);
      if (rp.age >= RIPPLE_LIFE) ripples.splice(i, 1);
    }
  }

  /* ---------- Schleife ---------- */
  let last = 0, acc = 0, time = 0, rafId = 0;
  const frame = 1 / FPS;

  function loop(now) {
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    acc += dt;
    if (acc < frame) return;
    const stepDt = Math.min(acc, 0.05);
    acc = 0;
    time += stepDt;
    step(stepDt);
    draw(time);
  }

  /* ---------- Eingabe ---------- */
  function onMove(e) {
    pointer.tx = e.clientX;
    pointer.ty = e.clientY;
    if (!pointer.seen) {
      // Erster Kontakt: dort anfangen, nicht von (0,0) hereinfliegen
      pointer.x = pointer.tx; pointer.y = pointer.ty;
      pointer.seen = true;
    }
    pointer.targetStrength = e.pointerType === "touch" ? 0.7 : 1;
  }
  function onLeave() { pointer.targetStrength = 0; }
  function onDown(e) {
    if (e.target.closest("a, button, input, textarea, select")) return;
    if (ripples.length > 5) ripples.shift();
    ripples.push({ x: e.clientX, y: e.clientY, age: 0, r: 0, a: 1.1 });
  }

  /* ---------- Start ---------- */
  resize();
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });

  const start = () => {
    if (reduceMotion) { draw(8); return; }
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { cancelAnimationFrame(rafId); rafId = 0; }
      else if (!rafId) { last = 0; rafId = requestAnimationFrame(loop); }
    });
    rafId = requestAnimationFrame(loop);
  };

  // Auf die Schrift warten, damit die Zeichen gleich richtig aussehen
  if (document.fonts && document.fonts.load) {
    Promise.race([
      document.fonts.load(`500 ${FONT_SIZE}px "JetBrains Mono"`),
      new Promise((r) => setTimeout(r, 1200)),
    ]).finally(start);
  } else {
    start();
  }
})();
