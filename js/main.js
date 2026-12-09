/* ==========================================================================
   Links an einer Stelle pflegen.
   Alles mit data-link="…" bekommt hier seine URL.
   Projekt-Buttons (data-optional) werden ausgeblendet, solange der Link leer ist.
   ========================================================================== */
const LINKS = {
  github: "https://github.com/DEIN-USERNAME",            // TODO
  linkedin: "https://www.linkedin.com/in/DEIN-PROFIL",   // TODO
  media: "https://DEINE-MEDIA-PORTFOLIO-SEITE.de",       // TODO

  // Projekte
  roblox: "",        // TODO: Link zum Roblox-Game
  kunde: "",         // TODO: Link zur Kunden-Website
  ichbinchrist: "",  // TODO: Link zu „Ich bin Christ“
  klein: "",         // TODO: Link zur Klein-App (z. B. GitHub oder Download)
  videospiel: "",    // TODO: Devlog, Steam- oder itch.io-Seite
};

const ROLES = ["developer", "web & games", "ki & automation", "creative technologist"];

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Links ---------- */
document.querySelectorAll("[data-link]").forEach((a) => {
  const url = LINKS[a.dataset.link];
  if (url) a.href = url;
  else if (a.hasAttribute("data-optional")) a.hidden = true;
});

/* ---------- Jahr ---------- */
const yearEl = document.querySelector("[data-year]");
if (yearEl) yearEl.textContent = new Date().getFullYear();

/* ---------- Tipp-Effekt in der Hero ---------- */
const typer = document.querySelector("[data-typer]");
if (typer && !reduceMotion) {
  let roleIndex = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const run = async () => {
    await wait(2400);
    while (true) {
      const current = ROLES[roleIndex];
      for (let i = current.length; i >= 0; i--) {
        typer.textContent = current.slice(0, i);
        await wait(28);
      }
      roleIndex = (roleIndex + 1) % ROLES.length;
      const next = ROLES[roleIndex];
      await wait(220);
      for (let i = 1; i <= next.length; i++) {
        typer.textContent = next.slice(0, i);
        await wait(55 + Math.random() * 45);
      }
      await wait(2600);
    }
  };
  run();
}

/* ---------- Navigation: Material ab dem ersten Scroll ---------- */
const onScroll = () => {
  document.body.classList.toggle("is-scrolled", window.scrollY > 40);
};
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

/* ---------- Aktive Sektion in der Navigation ---------- */
const navLinks = [...document.querySelectorAll(".nav__links a")];
const sections = navLinks
  .map((a) => document.querySelector(a.getAttribute("href")))
  .filter(Boolean);

// Aktiv ist die letzte Sektion, deren Oberkante die Bildschirmmitte passiert hat.
// Ganz unten gewinnt immer die letzte Sektion.
let activeId = null;
const updateActive = () => {
  const line = window.innerHeight * 0.45;
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  let id = "";
  for (const s of sections) if (s.getBoundingClientRect().top <= line) id = s.id;
  if (atBottom && sections.length) id = sections[sections.length - 1].id;
  if (id === activeId) return;
  activeId = id;
  navLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === `#${id}`));
};
let navTicking = false;
window.addEventListener("scroll", () => {
  if (navTicking) return;
  navTicking = true;
  requestAnimationFrame(() => { updateActive(); navTicking = false; });
}, { passive: true });
window.addEventListener("resize", updateActive);
updateActive();

/* ==========================================================================
   Porträt als verschiebbares Mac-Fenster
   - Ziehen an der Titelleiste, 1:1 am Zeiger (Greifpunkt bleibt erhalten)
   - Loslassen: Schwung wird mitgenommen, kritisch gedämpfte Feder ohne Überschwingen
   - Über den Bildschirmrand hinaus: elastischer Widerstand, danach zurück in den Rand
   - Doppelklick auf die Titelleiste: zurück an den Ausgangsplatz
   - Jede Bewegung lässt sich mitten im Flug wieder greifen
   ========================================================================== */
(() => {
  const win = document.querySelector("[data-window]");
  const handle = win && win.querySelector("[data-window-handle]");
  if (!win || !handle) return;

  const MARGIN = 12;          // Abstand zum Bildschirmrand
  const TOP_SAFE = 64;        // nicht unter die Navigation schieben
  const RESPONSE = 0.4;       // s, Federantwort (Apple: 0.4 für Verschieben)
  const DECELERATION = 0.99;  // Schwung-Projektion, eher knackig

  let x = 0, y = 0;           // aktuelle Verschiebung
  let vx = 0, vy = 0;         // Geschwindigkeit (px/s)
  let raf = 0;
  let drag = null;
  let samples = [];

  const render = () => { win.style.transform = `translate3d(${x}px, ${y}px, 0)`; };

  // Erlaubter Bereich für die Verschiebung, damit das Fenster ganz sichtbar bleibt
  const bounds = () => {
    const r = win.getBoundingClientRect();
    const homeLeft = r.left - x, homeTop = r.top - y;
    let minX = MARGIN - homeLeft;
    let maxX = window.innerWidth - MARGIN - (homeLeft + r.width);
    let minY = TOP_SAFE - homeTop;
    let maxY = window.innerHeight - MARGIN - (homeTop + r.height);
    if (minX > maxX) [minX, maxX] = [maxX, minX];
    if (minY > maxY) [minY, maxY] = [maxY, minY];
    return { minX, maxX, minY, maxY, w: r.width, h: r.height };
  };

  // Je weiter über den Rand, desto weniger folgt das Fenster
  const rubber = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));
  const soft = (v, min, max, dim) =>
    v < min ? min - rubber(min - v, dim) : v > max ? max + rubber(v - max, dim) : v;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const project = (v) => ((v / 1000) * DECELERATION) / (1 - DECELERATION);

  // Kritisch gedämpfte Feder je Achse, startet mit der aktuellen Geschwindigkeit
  const springTo = (tx, ty, onDone) => {
    cancelAnimationFrame(raf);
    if (reduceMotion) {
      x = tx; y = ty; vx = vy = 0; render(); onDone && onDone();
      return;
    }
    const w = (2 * Math.PI) / RESPONSE;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      vx += (w * w * (tx - x) - 2 * w * vx) * dt;
      vy += (w * w * (ty - y) - 2 * w * vy) * dt;
      x += vx * dt;
      y += vy * dt;
      if (Math.abs(tx - x) < 0.3 && Math.abs(ty - y) < 0.3 && Math.hypot(vx, vy) < 8) {
        x = tx; y = ty; vx = vy = 0; render(); onDone && onDone();
        return;
      }
      render();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(raf);          // laufende Bewegung greifen: ab der aktuellen Position
    handle.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x, y, b: bounds() };
    samples = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    win.classList.add("is-dragging", "is-moved");
  });

  handle.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { b } = drag;
    x = soft(drag.x + e.clientX - drag.px, b.minX, b.maxX, b.w);
    y = soft(drag.y + e.clientY - drag.py, b.minY, b.maxY, b.h);
    render();
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (samples.length > 2 && e.timeStamp - samples[0].t > 100) samples.shift();
  });

  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const first = samples[0], lastS = samples[samples.length - 1];
    const dt = (lastS.t - first.t) / 1000;
    vx = dt > 0 ? (lastS.x - first.x) / dt : 0;
    vy = dt > 0 ? (lastS.y - first.y) / dt : 0;
    // Wenn der Zeiger vor dem Loslassen stillstand, kein Schwung
    if (e.timeStamp - lastS.t > 80) vx = vy = 0;
    const { b } = drag;
    drag = null;
    win.classList.remove("is-dragging");
    springTo(clamp(x + project(vx), b.minX, b.maxX), clamp(y + project(vy), b.minY, b.maxY));
  };
  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);

  handle.addEventListener("dblclick", () => {
    vx = vy = 0;
    springTo(0, 0, () => win.classList.remove("is-moved"));
  });

  // Nach einer Größenänderung wieder in den sichtbaren Bereich holen
  window.addEventListener("resize", () => {
    if (!win.classList.contains("is-moved") || drag) return;
    const b = bounds();
    springTo(clamp(x, b.minX, b.maxX), clamp(y, b.minY, b.maxY));
  });
})();

/* ==========================================================================
   Projekt-Videos: Poster zuerst, stumm abspielen beim Drüberfahren,
   Klick startet/pausiert (auch auf Touch). Lädt erst bei Bedarf.
   ========================================================================== */
document.querySelectorAll("[data-video]").forEach((box) => {
  const video = box.querySelector("video");
  const toggle = box.querySelector(".video-toggle");
  const label = box.querySelector(".video-toggle__label");
  if (!video || !toggle) return;
  const idleLabel = label ? label.textContent : "";
  let pinned = false; // per Klick gestartet: läuft weiter, auch ohne Hover

  const sync = () => {
    const playing = !video.paused;
    box.classList.toggle("is-playing", playing);
    toggle.setAttribute("aria-label", playing ? "Video pausieren" : "Video abspielen");
    if (label) label.textContent = playing ? "pause" : idleLabel;
  };
  const play = () => { video.play().catch(() => {}); };
  video.addEventListener("play", sync);
  video.addEventListener("pause", sync);

  toggle.addEventListener("click", () => {
    if (video.paused) { pinned = true; play(); }
    else if (!pinned) { pinned = true; }          // läuft schon per Hover: festhalten
    else { pinned = false; video.pause(); }
  });

  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (canHover && !reduceMotion) {
    const card = box.closest(".project") || box;
    card.addEventListener("pointerenter", () => { if (!pinned) play(); });
    card.addEventListener("pointerleave", () => { if (!pinned) video.pause(); });
  }

  // Aus dem Bild gescrollt: anhalten
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && !video.paused) { pinned = false; video.pause(); }
  }, { threshold: 0.2 }).observe(box);
});
