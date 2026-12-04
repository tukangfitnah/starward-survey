// Starward Survey — shots.js
// The screenshot scenes behind ?shot=title|survey|belt|complete (with &seed=N).
// Each one plays the real rules forward from a fresh world, steered by a simple
// autopilot (steer toward the target, brake when close, then scan or mine), so the
// frame is what a short game really looks like and the same seed always gives the
// same frame. The 'complete' scene stages the real end state — every site surveyed,
// docked home, log full — and renders it through the same end screen a player sees.

import { BELT, SHIP, STEP } from './config.js';
import { EVENT_SCAN } from './world.js';
import { SCREEN_COMPLETE, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SURVEY_TARGET = 'kethra';
const MAX_STEPS = 60 * 90; // 90 simulated seconds at most per scene

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Steer toward (tx, ty): turn, thrust when aligned, brake when close and fast. */
function flyTo(state, tx, ty, ctl) {
  const ship = state.ship;
  const dx = tx - ship.x; const dy = ty - ship.y;
  const d = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);
  const want = Math.atan2(dy, dx);
  const diff = angleDiff(ship.angle, want);
  ctl.turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  // Brake early enough to stop short of the point; thrust only while the
  // stopping distance still fits inside the remaining distance.
  const stopDist = (speed * speed) / (2 * SHIP.brake);
  ctl.brake = speed > 60 && stopDist > Math.max(0, d - 80);
  ctl.thrust = Math.abs(diff) < 0.6 && d > 200 && stopDist < Math.max(0, d - 80);
  ctl.scan = false; ctl.mine = false;
  return d;
}

function findBody(state, id) {
  const p = state.planets.find((x) => x.id === id);
  if (p) return p;
  if (id === 'belt') return { x: 0, y: 0, radius: BELT.orbit };
  return null;
}

function stageSurvey(world) {
  const state = world.state;
  const target = findBody(state, SURVEY_TARGET);
  const ctl = { turn: 0, thrust: false, brake: false, scan: false, mine: false };
  for (let i = 0; i < MAX_STEPS; i++) {
    const ship = state.ship;
    const d = Math.hypot(target.x - ship.x, target.y - ship.y) - target.radius;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (d <= SHIP.scanRange && speed < 85) {
      ctl.turn = 0; ctl.thrust = false; ctl.brake = false; ctl.scan = true; ctl.mine = false;
    } else {
      // Aim at a point just off the planet so the approach stops outside it.
      const ax = target.x - ((target.x - ship.x) / Math.max(1, d + target.radius)) * (target.radius + 180);
      const ay = target.y - ((target.y - ship.y) / Math.max(1, d + target.radius)) * (target.radius + 180);
      flyTo(state, ax, ay, ctl);
    }
    const events = world.step(STEP, ctl);
    if (events & EVENT_SCAN) break;
    if (state.status !== 'playing') break;
  }
  state.frozen = true;
  state.message = null; state.messageTime = 0;
  return { screen: SCREEN_PLAY, best: 0 };
}

function stageBelt(world) {
  const state = world.state;
  const ctl = { turn: 0, thrust: false, brake: false, scan: false, mine: false };
  // A point inside the belt ring, on the far side from the station.
  const tx = Math.cos((130 * Math.PI) / 180) * BELT.orbit;
  const ty = Math.sin((130 * Math.PI) / 180) * BELT.orbit;
  let mined = 0;
  for (let i = 0; i < MAX_STEPS; i++) {
    const ship = state.ship;
    const d = Math.hypot(tx - ship.x, ty - ship.y);
    const speed = Math.hypot(ship.vx, ship.vy);
    if (d < 200 && speed < 60) {
      ctl.turn = 0; ctl.thrust = false; ctl.brake = false; ctl.scan = false; ctl.mine = true;
      mined = Object.values(ship.cargo).reduce((a, b) => a + b, 0);
      if (mined >= 12) break;
    } else {
      flyTo(state, tx, ty, ctl);
    }
    const events = world.step(STEP, ctl);
    if (state.status !== 'playing') break;
    void events;
  }
  state.frozen = true;
  state.message = null; state.messageTime = 0;
  return { screen: SCREEN_PLAY, best: 0 };
}

function stageComplete(world) {
  // The real end state, as a finished mission leaves it: every site surveyed, a
  // full log, cargo sold, docked at Virelle Station on Sol 12.
  const state = world.state;
  for (const p of state.planets) p.surveyed = true;
  state.belt.surveyed = true;
  state.derelict.surveyed = true;
  state.anomaly.surveyed = true;
  state.surveyedCount = 10;
  state.survey = 1720; // 1520 from all ten sites + 200 completion bonus
  state.earned = 486;
  state.credits = 412;
  state.sol = 12; state.solTime = 20;
  state.time = 11 * 45 + 20;
  state.ship.fuel = 62;
  state.ship.hull = 88;
  state.ship.cargo = { helium: 4, crystal: 6 };
  state.ship.upgrades = ['tank', 'scanner'];
  state.ship.fuelMax = 170; state.ship.scanRange = SHIP.scanRange * 1.55;
  state.ship.x = state.station.x;
  state.ship.y = state.station.y - 54 - 260;
  state.docked = true;
  state.status = 'complete';
  state.log = [
    { sol: 12, text: 'CONTRACT COMPLETE — the Virelle system is fully surveyed. +200 bonus.', kind: 'good' },
    { sol: 12, text: 'SURVEYED The Whisper (Anomaly) — A signal with no sender. It answers back. +250 survey.', kind: 'good' },
    { sol: 11, text: 'SURVEYED Rook (Barren world) — Cratered, quiet, and rich in rare metal. +180 survey.', kind: 'good' },
    { sol: 10, text: 'Sold cargo at Virelle Station for 214 cr.', kind: 'good' },
    { sol: 9, text: 'SURVEYED Bhor (Gas giant) — Storm bands the size of moons. Scoop carefully. +200 survey.', kind: 'good' },
    { sol: 8, text: 'Installed Scanner Mk II (110 cr).', kind: 'good' },
  ];
  state.frozen = true;
  state.message = null; state.messageTime = 0;
  return { screen: SCREEN_COMPLETE, best: 0 };
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best score to show. Any other name stages the title.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'survey') return stageSurvey(world);
  if (name === 'belt') return stageBelt(world);
  if (name === 'complete') return stageComplete(world);
  return { screen: SCREEN_TITLE, best: 0 };
}
