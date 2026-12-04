// Starward Survey — render.js
// Canvas 2D painting only: it reads state and draws it. No simulation, no input.
// The camera follows the ship; a minimap keeps the whole Virelle system in view.
// All art is procedural (gradients, bands, craters, seeded polygons) — no image files.

import { BELT, DERELICT, ANOMALY, FIELD, FONT, PALETTE, RESOURCES, SHIP, SOL_SECONDS, STAR, STATION } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_COMPLETE = 'complete';
export const SCREEN_TIMEOUT = 'timeout';

const TAU = Math.PI * 2;
const W = FIELD.width;
const H = FIELD.height;

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fmt(n) { return Math.round(n).toLocaleString('en-US'); }

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1; let ox = 0; let oy = 0;

  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || W; const h = canvas.clientHeight || H;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    scale = Math.min(canvas.width / W, canvas.height / H);
    ox = (canvas.width - W * scale) / 2; oy = (canvas.height - H * scale) / 2;
  }
  fit();
  window.addEventListener('resize', fit);

  function panel(x, y, w, h, fill = PALETTE.panel, edge = PALETTE.panelEdge) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill(); ctx.stroke();
  }

  function bar(x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.12)') {
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fill();
    if (frac > 0) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(x, y, w * Math.max(0, Math.min(1, frac)), h, 4); ctx.fill();
    }
  }

  function draw(state, screen, best, ui) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.textBaseline = 'alphabetic';

    if (screen === SCREEN_TITLE) {
      drawSystem(state, { x: 0, y: 0 }, 0.105, state.time * 0.2, ui);
      drawTitle(state, best);
      return;
    }
    // End screens: the world stays as a dim backdrop, but its labels are hidden so
    // they never fight the centred end text (the ship sits at screen centre).
    const isEnd = screen === SCREEN_OVER || screen === SCREEN_TIMEOUT || screen === SCREEN_COMPLETE;
    const worldUi = isEnd ? { ...ui, quiet: true } : ui;
    drawSystem(state, { x: state.ship.x, y: state.ship.y }, 0.85, state.time, worldUi);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawHud(state, ui);
      if (state.docked) drawStationPanel(state, ui);
      if (screen === SCREEN_PAUSED) drawPaused();
    }
    if (screen === SCREEN_OVER) drawEnd(state, best, false, 'MISSION FAILED', 'The SS Lumen is lost. The Virelle contract goes unfulfilled.');
    if (screen === SCREEN_TIMEOUT) drawEnd(state, best, false, 'CONTRACT EXPIRED', 'Thirty sols are up. The survey is incomplete — but the log survives.');
    if (screen === SCREEN_COMPLETE) drawEnd(state, best, true, 'CONTRACT COMPLETE', 'Every site surveyed, cargo sold, crew home. The Virelle system is mapped.');
  }

  // ---- The system (world space; painters close over the camera) ----
  function drawSystem(state, cam, zoom, time, ui) {
    const cx = W / 2 - cam.x * zoom;
    const cy = H / 2 - cam.y * zoom;
    const wx = (x) => cx + x * zoom;
    const wy = (y) => cy + y * zoom;

    for (const n of state.nebulae) {
      const px = W / 2 + (n.x * 0.08 - cam.x * 0.08) * zoom;
      const py = H / 2 + (n.y * 0.08 - cam.y * 0.08) * zoom;
      const r = n.r * zoom * 0.5;
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `hsla(${n.hue}, 70%, 45%, 0.16)`);
      g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
    for (const s of state.stars) {
      const par = 0.25 + s.layer * 0.25;
      const px = W / 2 + (s.x * par - cam.x * par) * zoom;
      const py = H / 2 + (s.y * par - cam.y * par) * zoom;
      if (px < -5 || px > W + 5 || py < -5 || py > H + 5) continue;
      const tw = 0.55 + 0.45 * Math.sin(time * 1.5 + s.tw);
      ctx.fillStyle = `rgba(230, 238, 255, ${0.75 * tw})`;
      ctx.fillRect(px, py, s.size, s.size);
    }

    ctx.strokeStyle = 'rgba(140, 170, 220, 0.14)';
    ctx.lineWidth = 1;
    for (const p of state.planets) {
      ctx.beginPath(); ctx.arc(wx(0), wy(0), p.orbit * zoom, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(170, 155, 120, 0.22)';
    ctx.beginPath(); ctx.arc(wx(0), wy(0), BELT.orbit * zoom, 0, TAU); ctx.stroke();

    if (state.flare.phase === 'active') {
      ctx.strokeStyle = 'rgba(255, 90, 60, 0.5)';
      ctx.lineWidth = 26 * zoom;
      ctx.beginPath(); ctx.arc(wx(0), wy(0), state.flare.radius * zoom, 0, TAU); ctx.stroke();
    }

    const sx = wx(0); const sy = wy(0); const sr = Math.max(STAR.radius * zoom, 4);
    const glow = ctx.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 3.2);
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
    glow.addColorStop(0.35, 'rgba(255, 150, 60, 0.18)');
    glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - sr * 3.2, sy - sr * 3.2, sr * 6.4, sr * 6.4);
    const sg = ctx.createRadialGradient(sx - sr * 0.2, sy - sr * 0.2, sr * 0.1, sx, sy, sr);
    sg.addColorStop(0, '#fff3c4'); sg.addColorStop(0.6, '#ffb347'); sg.addColorStop(1, '#e8542f');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
    if (zoom > 0.3) {
      ctx.fillStyle = 'rgba(255, 240, 200, 0.9)';
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('VIRELLE', sx + sr + 10, sy - sr - 8);
    }

    for (const p of state.planets) paintPlanet(p);
    for (const a of state.asteroids) {
      const ax = wx(a.x); const ay = wy(a.y);
      if (ax < -30 || ax > W + 30 || ay < -30 || ay > H + 30) continue;
      paintRock(ax, ay, Math.max(a.r * zoom, 1.5), a.rot, hashStr(`rock${Math.round(a.x)},${Math.round(a.y)}`));
    }
    paintSite(state.derelict, '#ff9d5c', 'DERELICT');
    paintSite(state.anomaly, '#7af2e8', 'ANOMALY');
    paintStation(state);

    if (state.waypoint) {
      ctx.strokeStyle = 'rgba(122, 242, 232, 0.5)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(wx(state.ship.x), wy(state.ship.y));
      ctx.lineTo(wx(state.waypoint.x), wy(state.waypoint.y));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#7af2e8';
      ctx.beginPath(); ctx.arc(wx(state.waypoint.x), wy(state.waypoint.y), 10, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#7af2e8';
      ctx.beginPath(); ctx.arc(wx(state.waypoint.x), wy(state.waypoint.y), 3, 0, TAU); ctx.fill();
    }

    paintShip(state);
    paintParticles(state);
    paintScanRing(state);

    // ---- painters (world space) ----
    function paintPlanet(p) {
      const px = wx(p.x); const py = wy(p.y); const r = Math.max(p.radius * zoom, 3);
      if (px < -r - 80 || px > W + r + 80 || py < -r - 80 || py > H + r + 80) return;
      // Limb shading: light comes from the star.
      const la = Math.atan2(sy - py, sx - px);
      const lx = px + Math.cos(la) * r * 0.35; const ly = py + Math.sin(la) * r * 0.35;
      const g = ctx.createRadialGradient(lx, ly, r * 0.1, px, py, r);
      g.addColorStop(0, p.color); g.addColorStop(1, p.dark);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      // Surface detail, clipped to the disc.
      ctx.save();
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.clip();
      const rng = rngFrom(hashStr(p.id));
      if (p.id === 'bhor') {
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = i % 2 ? p.detail : p.dark;
          ctx.globalAlpha = 0.35;
          const by = py - r + (i * 2 * r) / 7 + rng() * 4;
          ctx.fillRect(px - r, by, r * 2, r * 0.16);
        }
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = '#ff8a5c';
        ctx.beginPath(); ctx.ellipse(px + r * 0.3, py + r * 0.25, r * 0.28, r * 0.14, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (p.id === 'pyrrhos') {
        ctx.strokeStyle = p.detail; ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(1.5, r * 0.05);
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(px + (rng() - 0.5) * r, py + (rng() - 0.5) * r, r * (0.2 + rng() * 0.35), rng() * TAU, rng() * TAU + 1.4);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (p.id === 'thale') {
        ctx.strokeStyle = p.detail; ctx.globalAlpha = 0.5; ctx.lineWidth = Math.max(1.5, r * 0.06);
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(px, py, r * (0.5 + rng() * 0.4), r * (0.2 + rng() * 0.2), rng() * TAU, 0, TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (p.id === 'glaciem') {
        ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.ellipse(px, py - r * 0.72, r * 0.55, r * 0.3, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(px, py + r * 0.72, r * 0.45, r * 0.25, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Craters / blotches for the rest.
        ctx.fillStyle = p.dark; ctx.globalAlpha = 0.55;
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(px + (rng() - 0.5) * r * 1.4, py + (rng() - 0.5) * r * 1.4, r * (0.08 + rng() * 0.12), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // Surveyed ring + label.
      if (p.surveyed) {
        ctx.strokeStyle = PALETTE.accent; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px, py, r + 6, 0, TAU); ctx.stroke();
      }
      if ((zoom > 0.3 || (ui && ui.targetId === p.id)) && !(ui && ui.quiet)) {
        ctx.textAlign = 'center';
        ctx.font = `bold ${Math.max(12, r * 0.28)}px ${FONT}`;
        ctx.fillStyle = p.surveyed ? PALETTE.accent : '#fff';
        ctx.fillText(p.surveyed ? `✓ ${p.name}` : p.name, px, py - r - 8);
        ctx.font = `11px ${FONT}`;
        ctx.fillStyle = 'rgba(232, 238, 247, 0.75)';
        const res = RESOURCES[p.resource];
        ctx.fillText(`${p.kind} · ${res.name} ${p.remaining > 0 ? `· ${Math.ceil(p.remaining)} left` : '· mined out'}`, px, py - r - 24);
      }
    }

    function paintRock(ax, ay, r, rot, seed) {
      const rng = rngFrom(seed);
      ctx.fillStyle = '#8a8378';
      ctx.beginPath();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * TAU;
        const rr = r * (0.7 + rng() * 0.5);
        const x = ax + Math.cos(a) * rr; const y = ay + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(ax - r * 0.25, ay - r * 0.3, r * 0.3, 0, TAU); ctx.fill();
    }

    function paintSite(site, color, tag) {
      const px = wx(site.x); const py = wy(site.y); const r = Math.max(site.radius * zoom, 4);
      if (px < -80 || px > W + 80 || py < -80 || py > H + 80) return;
      const pulse = 0.6 + 0.4 * Math.sin(time * 2.5);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, r + 10 + pulse * 6, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(time * 0.2);
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.25); ctx.lineTo(r * 0.6, -r * 0.25); ctx.lineTo(r * 0.4, r * 0.25); ctx.lineTo(-r * 0.4, r * 0.25);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (site.surveyed) {
        ctx.strokeStyle = PALETTE.accent; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px, py, r + 18, 0, TAU); ctx.stroke();
      }
      if ((zoom > 0.3 || (ui && ui.targetId === site.id)) && !(ui && ui.quiet)) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px ' + FONT;
        ctx.fillStyle = site.surveyed ? PALETTE.accent : color;
        ctx.fillText(site.surveyed ? `✓ ${site.name}` : site.name, px, py - r - 22);
        ctx.font = '11px ' + FONT;
        ctx.fillStyle = 'rgba(232, 238, 247, 0.75)';
        ctx.fillText(`${tag} · ${RESOURCES[site.resource].name} · ${Math.ceil(site.remaining)} left`, px, py - r - 8);
      }
    }

    function paintStation(state) {
      const px = wx(state.station.x); const py = wy(state.station.y);
      const r = Math.max(STATION.radius * zoom, 8);
      if (px < -120 || px > W + 120 || py < -120 || py > H + 120) return;
      ctx.strokeStyle = '#9fb4d8'; ctx.lineWidth = Math.max(2, r * 0.08);
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, r * 0.55, 0, TAU); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + time * 0.15;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * r * 0.55, py + Math.sin(a) * r * 0.55);
        ctx.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(px, py, r * 0.16, 0, TAU); ctx.fill();
      if (zoom > 0.3 && !(ui && ui.quiet)) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px ' + FONT;
        ctx.fillStyle = '#ffd94d';
        ctx.fillText('VIRELLE STATION', px, py - r - 10);
        ctx.font = '11px ' + FONT;
        ctx.fillStyle = 'rgba(232, 238, 247, 0.75)';
        ctx.fillText(state.docked ? 'DOCKED — sell · refuel · upgrade' : 'Dock: fly close and slow', px, py - r - 24);
      }
    }

    function paintShip(state) {
      const ship = state.ship;
      const px = wx(ship.x); const py = wy(ship.y);
      const r = Math.max(SHIP.radius * zoom, 8);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ship.angle);
      if (ship.thrusting) {
        // Flicker from the clock, not Math.random, so a frozen shot is stable.
        const fl = r * (1.1 + 0.25 * (0.5 + 0.5 * Math.sin(state.time * 31)));
        const fg = ctx.createLinearGradient(-r * 0.9, 0, -r * 0.9 - fl, 0);
        fg.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
        fg.addColorStop(1, 'rgba(255, 90, 40, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(-r * 0.9, -r * 0.35);
        ctx.lineTo(-r * 0.9 - fl, 0);
        ctx.lineTo(-r * 0.9, r * 0.35);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = PALETTE.ship;
      ctx.beginPath();
      ctx.moveTo(r * 1.3, 0);
      ctx.lineTo(-r * 0.7, -r * 0.75);
      ctx.lineTo(-r * 0.35, 0);
      ctx.lineTo(-r * 0.7, r * 0.75);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = PALETTE.shipTrim;
      ctx.beginPath();
      ctx.moveTo(r * 1.3, 0); ctx.lineTo(-r * 0.1, -r * 0.28); ctx.lineTo(-r * 0.1, r * 0.28);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7af2e8';
      ctx.beginPath(); ctx.arc(r * 0.35, 0, r * 0.22, 0, TAU); ctx.fill();
      ctx.restore();
      // Scanner range, faint, only while a scan target is chosen.
      if (ui && ui.targetId && !state.docked) {
        ctx.strokeStyle = 'rgba(122, 242, 232, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(px, py, ship.scanRange * zoom, 0, TAU); ctx.stroke();
      }
      if (zoom > 0.3 && !(ui && ui.quiet)) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 11px ' + FONT;
        ctx.fillStyle = 'rgba(232, 238, 247, 0.9)';
        ctx.fillText('SS LUMEN', px, py + r + 16);
      }
    }

    function paintParticles(state) {
      for (const p of state.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.max);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(wx(p.x), wy(p.y), p.size * zoom + 0.5, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function paintScanRing(state) {
      if (!state.scan) return;
      // The belt is a ring, not a body: its "radius" is its 3700-unit orbit,
      // so a ring around it would be a giant invisible circle with the label
      // thrown off-screen. Scan the belt around the ship instead.
      if (state.scan.id === 'belt') {
        const px = wx(state.ship.x); const py = wy(state.ship.y);
        const r = 44; // clear of the "SS LUMEN" label under the ship
        ctx.strokeStyle = 'rgba(122, 242, 232, 0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py, r, -Math.PI / 2, -Math.PI / 2 + TAU * state.scan.progress); ctx.stroke();
        ctx.strokeStyle = 'rgba(122, 242, 232, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.stroke();
        bar(px - 60, py - 58, 120, 8, state.scan.progress, '#7af2e8');
        ctx.textAlign = 'center';
        ctx.font = 'bold 12px ' + FONT;
        ctx.fillStyle = '#7af2e8';
        ctx.fillText(`SCANNING ${Math.round(state.scan.progress * 100)}%`, px, py - 64);
        return;
      }
      const body = findBody(state, state.scan.id);
      if (!body) return;
      const bx = wx(body.x); const by = wy(body.y);
      const r = (body.radius + 26) * zoom;
      ctx.strokeStyle = 'rgba(122, 242, 232, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(bx, by, r, -Math.PI / 2, -Math.PI / 2 + TAU * state.scan.progress); ctx.stroke();
      ctx.strokeStyle = 'rgba(122, 242, 232, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px ' + FONT;
      ctx.fillStyle = '#7af2e8';
      ctx.fillText(`SCANNING ${Math.round(state.scan.progress * 100)}%`, bx, by - r - 10);
    }
  }

  function findBody(state, id) {
    const p = state.planets.find((x) => x.id === id);
    if (p) return p;
    if (id === 'derelict') return state.derelict;
    if (id === 'anomaly') return state.anomaly;
    if (id === 'belt') return { x: 0, y: 0, radius: BELT.orbit };
    return null;
  }

  // ---- HUD (screen space) ----
  function drawHud(state, ui) {
    const ship = state.ship;
    const score = state.survey + state.earned;
    const used = Object.values(ship.cargo).reduce((a, b) => a + b, 0);

    // Top-left: score block.
    panel(12, 12, 300, 64);
    ctx.textAlign = 'left';
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`SCORE ${fmt(score)}`, 24, 34);
    ctx.font = '13px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Survey ${fmt(state.survey)}  ·  Credits ${fmt(state.credits)} cr`, 24, 56);
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(`Surveyed ${state.surveyedCount}/10`, 220, 56);

    // Top-center: sol clock + flare warning.
    const solW = 220;
    panel(W / 2 - solW / 2, 12, solW, 64);
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`SOL ${Math.min(state.sol, 30)} / 30`, W / 2, 34);
    bar(W / 2 - 90, 44, 180, 8, state.solTime / SOL_SECONDS, '#7af2e8');
    if (state.flare.phase === 'warn') {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = 'bold 13px ' + FONT;
      ctx.fillText('⚠ SOLAR FLARE INBOUND', W / 2, 70);
    } else if (state.flare.phase === 'active') {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = 'bold 13px ' + FONT;
      ctx.fillText('⚠ RADIATION WAVE — DOCK OR HOLD STILL', W / 2, 70);
    }
    if (state.message && state.messageTime > 0) {
      ctx.font = 'bold 16px ' + FONT;
      ctx.fillStyle = 'rgba(232, 238, 247, 0.95)';
      ctx.fillText(state.message, W / 2, 108);
    }

    // Minimap (top-right).
    drawMinimap(state);

    // Bottom-left: ship status.
    panel(12, H - 108, 300, 96);
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('FUEL', 24, H - 86);
    bar(70, H - 96, 200, 10, ship.fuel / ship.fuelMax, PALETTE.fuel);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    ctx.fillText(`${Math.ceil(ship.fuel)}/${ship.fuelMax}`, 276, H - 86);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillText('HULL', 24, H - 62);
    bar(70, H - 72, 200, 10, ship.hull / ship.hullMax, ship.hull < 30 ? PALETTE.danger : PALETTE.hull);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    ctx.fillText(`${Math.ceil(ship.hull)}/${ship.hullMax}`, 276, H - 62);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillText('CARGO', 24, H - 38);
    bar(70, H - 48, 200, 10, used / ship.cargoMax, PALETTE.gold);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    const cargoText = Object.entries(ship.cargo).map(([k, n]) => `${RESOURCES[k].name.split(' ')[0]} ${n}`).join(' · ') || 'empty';
    ctx.fillText(`${used}/${ship.cargoMax} — ${cargoText}`, 70, H - 22);

    // Bottom-right: target panel.
    const t = ui && ui.target;
    panel(W - 312, H - 108, 300, 96);
    ctx.textAlign = 'left';
    if (t) {
      const b = t.body;
      ctx.font = 'bold 14px ' + FONT;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(b.surveyed ? `✓ ${b.name}` : b.name, W - 300, H - 86);
      ctx.font = '12px ' + FONT;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`${b.kind} — ${Math.round(t.edge)} away`, W - 300, H - 66);
      ctx.fillText(`${RESOURCES[b.resource].name} · ${Math.ceil(b.remaining)} left · +${b.survey} survey`, W - 300, H - 48);
      const speed = Math.hypot(ship.vx, ship.vy);
      const inScan = t.edge <= ship.scanRange;
      const inMine = t.edge <= SHIP.mineRange;
      ctx.fillStyle = inScan ? PALETTE.accent : PALETTE.muted;
      ctx.fillText(inScan ? (speed < 90 ? 'E — SCAN (hold still)' : 'E — SCAN (slow down first)') : 'Fly closer to scan', W - 300, H - 28);
      if (inMine && b.remaining > 0) {
        ctx.fillStyle = PALETTE.gold;
        ctx.fillText('F — MINE (hold)', W - 170, H - 28);
      }
    } else {
      ctx.font = 'bold 14px ' + FONT;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText('No target in range', W - 300, H - 86);
      ctx.font = '12px ' + FONT;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('Click a planet to target it, or click', W - 300, H - 66);
      ctx.fillText('empty space to set a nav waypoint.', W - 300, H - 48);
      ctx.fillText('W thrust · A/D steer · S brake · P pause', W - 300, H - 28);
    }

    // Discovery log (left, above status).
    const log = state.log.slice(0, 6);
    if (log.length > 0) {
      panel(12, H - 108 - log.length * 20 - 28, 460, log.length * 20 + 28);
      ctx.textAlign = 'left';
      ctx.font = 'bold 12px ' + FONT;
      ctx.fillStyle = PALETTE.accent;
      ctx.fillText('DISCOVERY LOG', 24, H - 108 - log.length * 20 - 8);
      ctx.font = '12px ' + FONT;
      log.forEach((e, i) => {
        ctx.fillStyle = e.kind === 'good' ? '#b8f2c8' : e.kind === 'bad' ? '#ffb3ab' : PALETTE.log;
        ctx.fillText(`Sol ${e.sol} — ${e.text}`, 24, H - 108 - log.length * 20 + 12 + i * 20);
      });
    }
  }

  function drawMinimap(state) {
    const mx = W - 188; const my = 88; const ms = 176;
    const sc = ms / 2 / 5800;
    panel(mx - 6, my - 6, ms + 12, ms + 12);
    ctx.save();
    ctx.beginPath(); ctx.rect(mx, my, ms, ms); ctx.clip();
    const cx = mx + ms / 2; const cy = my + ms / 2;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140, 170, 220, 0.25)';
    for (const p of state.planets) {
      ctx.beginPath(); ctx.arc(cx, cy, p.orbit * sc, 0, TAU); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, BELT.orbit * sc, 0, TAU); ctx.stroke();
    for (const p of state.planets) {
      ctx.fillStyle = p.surveyed ? PALETTE.accent : p.color;
      ctx.beginPath(); ctx.arc(cx + p.x * sc, cy + p.y * sc, p.surveyed ? 4 : 3, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#ff9d5c';
    ctx.fillRect(cx + state.derelict.x * sc - 2, cy + state.derelict.y * sc - 2, 4, 4);
    ctx.fillStyle = '#7af2e8';
    ctx.beginPath(); ctx.arc(cx + state.anomaly.x * sc, cy + state.anomaly.y * sc, 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(cx + state.station.x * sc, cy + state.station.y * sc, 4, 0, TAU); ctx.stroke();
    if (state.waypoint) {
      ctx.strokeStyle = 'rgba(122, 242, 232, 0.7)';
      ctx.beginPath(); ctx.arc(cx + state.waypoint.x * sc, cy + state.waypoint.y * sc, 3, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx + state.ship.x * sc, cy + state.ship.y * sc, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = '11px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('VIRELLE SYSTEM', mx + ms / 2, my + ms + 24);
  }

  function drawStationPanel(state, ui) {
    const a = ui.stationActions;
    if (!a) return;
    const x = W / 2 - 280; const y = H / 2 - 260; const w = 560; const h = 520;
    panel(x, y, w, h, 'rgba(8, 14, 26, 0.94)');
    ctx.textAlign = 'left';
    ctx.font = 'bold 20px ' + FONT;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('VIRELLE STATION', x + 24, y + 36);
    ctx.font = '13px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Credits: ${fmt(state.credits)} cr   ·   Survey: ${fmt(state.survey)}   ·   ${state.surveyedCount}/10 surveyed`, x + 24, y + 58);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath(); ctx.moveTo(x + 24, y + 72); ctx.lineTo(x + w - 24, y + 72); ctx.stroke();

    ui.hotspots = [];
    let ry = y + 92;
    const row = (key, label, detail, enabled) => {
      const hh = 34;
      ctx.fillStyle = enabled ? 'rgba(122, 242, 232, 0.08)' : 'rgba(255,255,255,0.03)';
      ctx.beginPath(); ctx.roundRect(x + 24, ry, w - 48, hh, 6); ctx.fill();
      ctx.font = 'bold 14px ' + FONT;
      ctx.fillStyle = enabled ? PALETTE.text : PALETTE.muted;
      ctx.fillText(label, x + 36, ry + 22);
      ctx.font = '13px ' + FONT;
      ctx.fillStyle = PALETTE.muted;
      ctx.textAlign = 'right';
      ctx.fillText(detail, x + w - 36, ry + 22);
      ctx.textAlign = 'left';
      ui.hotspots.push({ x: x + 24, y: ry, w: w - 48, h: hh, action: key });
      ry += hh + 8;
    };
    row('sell', 'T — Sell all cargo', a.canSell ? `+${fmt(a.cargoValue)} cr` : 'cargo empty', a.canSell);
    row('refuel', 'R — Refuel', a.fuelNeed > 0 ? `${a.fuelNeed} fuel · ${a.fuelCost} cr` : 'tank full', a.canRefuel);
    row('refine', 'V — Refine ice into fuel', a.canRefine ? `${a.ice} ice → ${a.refineFuel} fuel` : 'no ice / tank full', a.canRefine);
    row('repair', 'H — Repair hull', a.hullNeed > 0 ? `${a.hullNeed} hull · ${a.hullCost} cr` : 'hull full', a.canRepair);
    ry += 6;
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText('UPGRADES', x + 24, ry + 10);
    ry += 22;
    a.upgrades.forEach((u, i) => {
      row(`upgrade:${u.id}`, `${i + 1} — ${u.name}`, u.owned ? 'INSTALLED' : `${u.cost} cr — ${u.desc}`, !u.owned && u.afford);
    });
    ctx.font = '13px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'center';
    ctx.fillText('D — Undock and fly on', x + w / 2, y + h - 18);
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(5, 7, 15, 0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 40px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    ctx.font = '16px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('P or click to resume', W / 2, H / 2 + 24);
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(5, 7, 15, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px ' + FONT;
    ctx.fillStyle = '#fff';
    ctx.fillText('STARWARD SURVEY', W / 2, 150);
    ctx.font = '20px ' + FONT;
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText('Map the Virelle system. Bring the log home.', W / 2, 186);
    ctx.font = '15px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    const lines = [
      'Pilot the survey ship SS Lumen across ten sites — seven planets, a shattered belt,',
      'a dead freighter and a signal with no sender. Scan each one, mine what it holds,',
      'sell at Virelle Station, and watch your fuel: the far worlds pay best.',
      '',
      'W / ↑ thrust    A D / ← → steer    S brake    E scan    F mine (hold)',
      'Click a planet to target it — click empty space to set a nav waypoint',
      'Dock at Virelle Station to sell, refuel and upgrade    P pause    M sound',
      'Solar flare warning? Dock, hold still, or dive inward — never flee outward.',
      '',
      'Survey all 10 sites and dock home before Sol 30 to complete the contract.',
    ];
    lines.forEach((l, i) => ctx.fillText(l, W / 2, 250 + i * 26));
    ctx.font = 'bold 18px ' + FONT;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('Press ENTER or click to launch', W / 2, 520);
    if (best > 0) {
      ctx.font = '14px ' + FONT;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`Best score: ${fmt(best)}`, W / 2, 552);
    }
    if (state._hasSave) {
      ctx.font = 'bold 15px ' + FONT;
      ctx.fillStyle = PALETTE.accent;
      ctx.fillText('Press C to continue your saved mission', W / 2, 580);
    }
  }

  function drawEnd(state, best, won, title, sub) {
    // Heavy dim: the world behind (ship, station, labels) must not fight the text.
    ctx.fillStyle = won ? 'rgba(6, 20, 16, 0.88)' : 'rgba(20, 6, 6, 0.88)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 52px ' + FONT;
    ctx.fillStyle = won ? PALETTE.accent : PALETTE.danger;
    ctx.fillText(title, W / 2, 210);
    ctx.font = '17px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(sub, W / 2, 248);
    const score = state.survey + state.earned;
    ctx.font = 'bold 24px ' + FONT;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`FINAL SCORE ${fmt(score)}`, W / 2, 310);
    ctx.font = '16px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Survey ${fmt(state.survey)}  ·  Credits earned ${fmt(state.earned)}  ·  Sites ${state.surveyedCount}/10  ·  Sol ${Math.min(state.sol, 30)}`, W / 2, 344);
    if (score > best) {
      ctx.fillStyle = PALETTE.accent;
      ctx.fillText('New best score!', W / 2, 376);
    }
    ctx.font = '15px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    const log = state.log.slice(0, 5);
    ctx.fillText('— Final log —', W / 2, 420);
    ctx.font = '13px ' + FONT;
    log.forEach((e, i) => {
      ctx.fillStyle = PALETTE.log;
      ctx.fillText(`Sol ${e.sol} — ${e.text}`, W / 2, 446 + i * 22);
    });
    ctx.font = 'bold 17px ' + FONT;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('Press ENTER to fly again', W / 2, 590);
  }

  return { draw, fit };
}
