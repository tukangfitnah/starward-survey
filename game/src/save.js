// Starward Survey — save.js
// Best score plus a versioned autosave of the mission, both in localStorage.
// The save holds plain numbers and strings only — no functions, no RNG state —
// so a load rebuilds the world from its seed and re-applies the saved progress.

import { BEST_KEY, SAVE_KEY } from './config.js';

export function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; }
  catch { return 0; }
}

export function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); }
  catch { /* storage off: the best score lasts this visit only */ }
}

export function readSave() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.seed !== 'number' || data.version !== 1) return null;
    return data;
  } catch { return null; }
}

export function writeSave(state) {
  try {
    const data = {
      version: 1,
      seed: state.seed,
      time: state.time, sol: state.sol, solTime: state.solTime,
      credits: state.credits, earned: state.earned, survey: state.survey,
      surveyedCount: state.surveyedCount,
      ship: {
        x: state.ship.x, y: state.ship.y, vx: state.ship.vx, vy: state.ship.vy,
        angle: state.ship.angle, fuel: state.ship.fuel, fuelMax: state.ship.fuelMax,
        thrust: state.ship.thrust, hull: state.ship.hull, hullMax: state.ship.hullMax,
        scanRange: state.ship.scanRange, cargoMax: state.ship.cargoMax,
        cargo: state.ship.cargo, upgrades: state.ship.upgrades,
      },
      surveyed: state.planets.filter((p) => p.surveyed).map((p) => p.id)
        .concat(state.belt.surveyed ? ['belt'] : [])
        .concat(state.derelict.surveyed ? ['derelict'] : [])
        .concat(state.anomaly.surveyed ? ['anomaly'] : []),
      remaining: Object.fromEntries([
        ...state.planets.map((p) => [p.id, p.remaining]),
        ['belt', state.belt.remaining],
        ['derelict', state.derelict.remaining],
        ['anomaly', state.anomaly.remaining],
      ]),
      log: state.log.slice(0, 12),
      // Where the mission left off: docked state, current target and
      // waypoint, and the flare's phase/timer/radius, so a continue resumes
      // the same situation instead of a fresh undocked ship. (The flare RNG
      // stream itself is not saved — it replays from the seed — so the next
      // flare's exact timing after a load may differ by one interval draw.)
      docked: state.docked,
      targetId: state.targetId,
      waypoint: state.waypoint ? { x: state.waypoint.x, y: state.waypoint.y } : null,
      flare: { phase: state.flare.phase, timer: state.flare.timer, radius: state.flare.radius },
    };
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch { /* storage off: no save */ }
}

export function clearSave() {
  try { window.localStorage.removeItem(SAVE_KEY); }
  catch { /* ignore */ }
}

export function applySave(state, data) {
  state.time = data.time; state.sol = data.sol; state.solTime = data.solTime;
  state.credits = data.credits; state.earned = data.earned; state.survey = data.survey;
  state.surveyedCount = data.surveyedCount;
  Object.assign(state.ship, data.ship);
  state.ship.cargo = { ...data.ship.cargo };
  state.ship.upgrades = [...data.ship.upgrades];
  for (const p of state.planets) {
    p.surveyed = data.surveyed.includes(p.id);
    if (data.remaining && p.id in data.remaining) p.remaining = data.remaining[p.id];
  }
  state.belt.surveyed = data.surveyed.includes('belt');
  state.derelict.surveyed = data.surveyed.includes('derelict');
  state.anomaly.surveyed = data.surveyed.includes('anomaly');
  if (data.remaining) {
    state.belt.remaining = data.remaining.belt ?? state.belt.remaining;
    state.derelict.remaining = data.remaining.derelict ?? state.derelict.remaining;
    state.anomaly.remaining = data.remaining.anomaly ?? state.anomaly.remaining;
  }
  state.log = (data.log || []).map((e) => ({ ...e }));
  if (typeof data.docked === 'boolean') state.docked = data.docked;
  if (data.targetId === null || typeof data.targetId === 'string') state.targetId = data.targetId;
  if (data.waypoint === null || (data.waypoint && typeof data.waypoint.x === 'number' && typeof data.waypoint.y === 'number')) {
    state.waypoint = data.waypoint ? { x: data.waypoint.x, y: data.waypoint.y } : null;
  }
  if (data.flare && typeof data.flare.phase === 'string') {
    state.flare.phase = data.flare.phase;
    if (typeof data.flare.timer === 'number') state.flare.timer = data.flare.timer;
    if (typeof data.flare.radius === 'number') state.flare.radius = data.flare.radius;
  }
}
