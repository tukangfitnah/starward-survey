// Starward Survey — world.js
// The simulation: one survey ship, the SS Lumen, flying Newtonian-ish flight through
// the Virelle system. Fixed-step, seeded, no DOM, no rendering here: step() takes the
// controls for one step and returns an event bitmask; render.js paints state.
//
// The loop of play: fly to a planet (thrust, or click to set a nav waypoint), scan it
// (E, hold still inside scanner range), mine it (hold F), haul the cargo home to
// Virelle Station, sell, refuel, buy upgrades, and push further out — the far bodies
// pay more but cost more fuel to reach. Solar flares and the asteroid belt punish
// careless routes. Survey all ten sites and dock home to complete the contract.

import {
  ANOMALY, ASTEROIDS, BELT, DERELICT, FLARE, MISSION_SOLS, PLANETS, PRICES,
  FUEL_PRICE, REFINE_RATE, REPAIR_PRICE, SHIP, SOL_SECONDS, STATION, STAR, UPGRADES,
} from './config.js';
import { makeStreams, range, rollRange } from './random.js';

export const EVENT_SCAN = 1 << 0;
export const EVENT_DEPLETED = 1 << 1;
export const EVENT_DOCK = 1 << 2;
export const EVENT_COMPLETE = 1 << 3;
export const EVENT_FAILED = 1 << 4;
export const EVENT_FLARE_WARN = 1 << 5;
export const EVENT_FLARE = 1 << 6;
export const EVENT_SOL = 1 << 7;
export const EVENT_HIT = 1 << 8;
export const EVENT_SELL = 1 << 9;
export const EVENT_REFUEL = 1 << 10;
export const EVENT_UPGRADE = 1 << 11;
export const EVENT_REFINE = 1 << 12;
export const EVENT_TIMEOUT = 1 << 13;
export const EVENT_UNDOCK = 1 << 14;
export const EVENT_REPAIR = 1 << 15;

const TAU = Math.PI * 2;

function bodyPosition(def, time) {
  const a = (def.angle * Math.PI) / 180 + time * def.orbitSpeed;
  return { x: Math.cos(a) * def.orbit, y: Math.sin(a) * def.orbit };
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

export function createWorld(seed) {
  const streams = makeStreams(seed);
  // Particle randomness comes from this seeded stream, never Math.random, so a
  // staged screenshot replays byte-identically from the same seed.
  let fxRng = streams.fx;
  const state = freshState(streams);
  return { state, reset, step, dockActions, selectAt, nearestSurveyable };

  function freshState(s) {
    // Orbit speeds: slow drift, outer bodies slower (Kepler-ish flavour).
    const planets = PLANETS.map((p) => ({
      ...p,
      orbitSpeed: (0.004 * 1000) / p.orbit,
      surveyed: false,
      remaining: p.yield,
      x: 0, y: 0,
    }));
    const station = { ...STATION, orbitSpeed: (0.004 * 1000) / STATION.orbit, x: 0, y: 0 };
    const belt = { ...BELT, surveyed: false, remaining: BELT.yield };
    const derelict = {
      ...DERELICT, orbitSpeed: (0.004 * 1000) / DERELICT.orbit,
      surveyed: false, remaining: DERELICT.yield, x: 0, y: 0,
    };
    const anomaly = {
      ...ANOMALY, orbitSpeed: (0.004 * 1000) / ANOMALY.orbit,
      surveyed: false, remaining: ANOMALY.yield, x: 0, y: 0,
    };
    // Initial positions at t=0, so the ship spawns beside the station, not at 0,0.
    const st0 = bodyPosition(station, 0); station.x = st0.x; station.y = st0.y;
    const d0 = bodyPosition(derelict, 0); derelict.x = d0.x; derelict.y = d0.y;
    const a0 = bodyPosition(anomaly, 0); anomaly.x = a0.x; anomaly.y = a0.y;
    for (const p of planets) { const pp = bodyPosition(p, 0); p.x = pp.x; p.y = pp.y; }
    const asteroids = [];
    for (let i = 0; i < ASTEROIDS.count; i++) {
      const orbit = range(s.rocks, BELT.orbit - BELT.width / 2, BELT.orbit + BELT.width / 2);
      const a = range(s.rocks, 0, TAU);
      asteroids.push({
        x: Math.cos(a) * orbit, y: Math.sin(a) * orbit,
        r: range(s.rocks, ASTEROIDS.minR, ASTEROIDS.maxR),
        spin: range(s.rocks, -0.6, 0.6), rot: range(s.rocks, 0, TAU),
        drift: range(s.rocks, 4, 14) * (s.rocks() < 0.5 ? -1 : 1),
      });
    }
    // A fixed starfield: three parallax layers of seeded points.
    const stars = [];
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 130; i++) {
        stars.push({
          x: range(s.layout, -7000, 7000), y: range(s.layout, -7000, 7000),
          layer, size: range(s.layout, 0.6, 1.8 + layer * 0.5),
          tw: range(s.layout, 0, TAU),
        });
      }
    }
    const nebulae = [];
    for (let i = 0; i < 14; i++) {
      nebulae.push({
        x: range(s.layout, -6000, 6000), y: range(s.layout, -6000, 6000),
        r: range(s.layout, 500, 1400),
        hue: [265, 200, 320, 20][i % 4],
      });
    }
    return {
      seed, time: 0, sol: 1, solTime: 0,
      ship: {
        x: station.x, y: station.y - STATION.radius - 260, vx: 0, vy: 0, angle: -Math.PI / 2,
        fuel: SHIP.fuelMax, fuelMax: SHIP.fuelMax, thrust: SHIP.thrust,
        hull: SHIP.hullMax, hullMax: SHIP.hullMax,
        scanRange: SHIP.scanRange, cargoMax: SHIP.cargoMax, cargo: {},
        upgrades: [], thrusting: false,
      },
      station, planets, belt, derelict, anomaly, asteroids, stars, nebulae,
      credits: 40, earned: 0, survey: 0, surveyedCount: 0,
      log: [],
      particles: [],
      scan: null, mine: null,
      docked: false, targetId: null, waypoint: null,
      flare: { phase: 'none', timer: range(s.flare, FLARE.intervalMin, FLARE.intervalMax), radius: 0 },
      hitCooldown: 0, status: 'playing', frozen: false,
      message: null, messageTime: 0,
    };
  }

  function reset() {
    // Rebuild from the same seed: a reset replays identically. One streams
    // object feeds both the fresh state and the flare RNG, so the first flare
    // interval after a reset matches a fresh world (the flare stream has had
    // exactly one draw — the initial timer — in both cases).
    const streams2 = makeStreams(seed);
    const next = freshState(streams2);
    for (const k of Object.keys(next)) state[k] = next[k];
    state._flareRng = streams2.flare;
    fxRng = streams2.fx;
  }

  function log(text, kind = 'info') {
    state.log.unshift({ sol: state.sol, text, kind });
    if (state.log.length > 40) state.log.length = 40;
  }

  function flash(text) {
    state.message = text;
    state.messageTime = 3;
  }

  function cargoUsed() {
    return Object.values(state.ship.cargo).reduce((a, b) => a + b, 0);
  }

  function surveyables() {
    const list = state.planets.map((p) => ({ id: p.id, name: p.name, kind: p.kind, x: p.x, y: p.y, radius: p.radius, surveyed: p.surveyed, remaining: p.remaining, resource: p.resource, survey: p.survey, blurb: p.blurb }));
    list.push({ id: 'belt', name: BELT.name, kind: 'Asteroid belt', x: 0, y: 0, radius: BELT.width / 2, surveyed: state.belt.surveyed, remaining: state.belt.remaining, resource: BELT.resource, survey: BELT.survey, blurb: 'Shattered rock, rich in nickel-iron.', isBelt: true });
    list.push({ id: 'derelict', name: DERELICT.name, kind: 'Derelict station', x: state.derelict.x, y: state.derelict.y, radius: DERELICT.radius, surveyed: state.derelict.surveyed, remaining: state.derelict.remaining, resource: DERELICT.resource, survey: DERELICT.survey, blurb: 'A dead freighter. Its holds may still pay.' });
    list.push({ id: 'anomaly', name: ANOMALY.name, kind: 'Anomaly', x: state.anomaly.x, y: state.anomaly.y, radius: ANOMALY.radius, surveyed: state.anomaly.surveyed, remaining: state.anomaly.remaining, resource: ANOMALY.resource, survey: ANOMALY.survey, blurb: 'A signal with no sender. It answers back.' });
    return list;
  }

  function nearestSurveyable() {
    const s = state.ship;
    let best = null; let bestD = Infinity;
    for (const b of surveyables()) {
      if (b.surveyed) continue;
      const d = b.isBelt ? Math.abs(Math.hypot(s.x, s.y) - BELT.orbit) : dist(s.x, s.y, b.x, b.y) - b.radius;
      if (d < bestD) { bestD = d; best = b; }
    }
    return best ? { body: best, edge: bestD } : null;
  }

  function selectAt(wx, wy) {
    // Clicking a body targets it; clicking empty space sets a nav waypoint.
    // Planets (and sites) win over the belt: the belt's radial distance is
    // not comparable to a planet's centre distance, so compare each kind
    // against its own tolerance and let the nearer planet win first.
    let best = null; let bestD = Infinity;
    for (const b of surveyables()) {
      if (b.isBelt) continue;
      const d = dist(wx, wy, b.x, b.y);
      const tol = b.radius + 60;
      if (d < tol && d < bestD) { best = b; bestD = d; }
    }
    if (!best) {
      const d = Math.abs(Math.hypot(wx, wy) - BELT.orbit);
      if (d < BELT.width / 2 + 60) {
        best = surveyables().find((b) => b.isBelt);
        bestD = d;
      }
    }
    const sd = dist(wx, wy, state.station.x, state.station.y);
    if (sd < STATION.radius + 80) {
      state.targetId = 'station';
      state.waypoint = { x: state.station.x, y: state.station.y - STATION.radius - 90 };
      return 'station';
    }
    if (best) {
      state.targetId = best.id;
      state.waypoint = { x: best.x, y: best.y };
      return best.id;
    }
    state.targetId = null;
    state.waypoint = { x: wx, y: wy };
    return 'waypoint';
  }

  function dockActions() {
    // What the station panel offers right now; the UI calls these by id.
    const ship = state.ship;
    const used = cargoUsed();
    const cargoValue = Object.entries(ship.cargo).reduce((sum, [k, n]) => sum + (PRICES[k] || 0) * n, 0);
    const fuelNeed = Math.ceil(ship.fuelMax - ship.fuel);
    const fuelCost = Math.ceil(fuelNeed * FUEL_PRICE);
    const ice = ship.cargo.ice || 0;
    const refineFuel = Math.floor(ice / REFINE_RATE);
    const hullNeed = Math.ceil(ship.hullMax - ship.hull);
    const hullCost = Math.ceil(hullNeed * REPAIR_PRICE);
    return {
      cargoValue, fuelNeed, fuelCost, ice, refineFuel,
      hullNeed, hullCost,
      canSell: used > 0, canRefuel: fuelNeed > 0 && state.credits >= 1,
      canRefine: refineFuel > 0 && ship.fuel < ship.fuelMax,
      canRepair: hullNeed > 0 && state.credits >= 1,
      upgrades: UPGRADES.map((u) => ({ ...u, owned: ship.upgrades.includes(u.id), afford: state.credits >= u.cost })),
    };
  }

  function sellAll() {
    const ship = state.ship;
    const value = Object.entries(ship.cargo).reduce((sum, [k, n]) => sum + (PRICES[k] || 0) * n, 0);
    if (value <= 0) return 0;
    ship.cargo = {};
    state.credits += value;
    state.earned += value;
    log(`Sold cargo at Virelle Station for ${value} cr.`, 'good');
    return value;
  }

  function refuel() {
    const ship = state.ship;
    const need = ship.fuelMax - ship.fuel;
    if (need <= 0) return 0;
    const affordable = Math.floor(state.credits / FUEL_PRICE);
    const bought = Math.min(need, affordable);
    if (bought <= 0) { flash('Not enough credits for fuel.'); return 0; }
    const cost = Math.ceil(bought * FUEL_PRICE);
    state.credits -= cost;
    ship.fuel += bought;
    log(`Refuelled ${bought} fuel for ${cost} cr.`, 'good');
    return bought;
  }

  function refine() {
    const ship = state.ship;
    const ice = ship.cargo.ice || 0;
    const fuel = Math.min(Math.floor(ice / REFINE_RATE), Math.floor(ship.fuelMax - ship.fuel));
    if (fuel <= 0) return 0;
    ship.cargo.ice = ice - fuel * REFINE_RATE;
    if (ship.cargo.ice <= 0) delete ship.cargo.ice;
    ship.fuel += fuel;
    log(`Refined ${fuel * REFINE_RATE} ice into ${fuel} fuel.`, 'good');
    return fuel;
  }

  function repair() {
    // Hull repair at the station: 1 cr per hull point (a full repair of a
    // battered hull costs up to ~100–160 cr — a real sink next to refuel at
    // 0.5 cr/unit and upgrades at 80–120 cr, cheap against a full hold worth
    // up to ~2,340 cr). Buys as much as the credits cover.
    const ship = state.ship;
    const need = ship.hullMax - ship.hull;
    if (need <= 0) return 0;
    const affordable = Math.floor(state.credits / REPAIR_PRICE);
    const fixed = Math.min(Math.floor(need), affordable);
    if (fixed <= 0) { flash('Not enough credits for hull repair.'); return 0; }
    const cost = Math.ceil(fixed * REPAIR_PRICE);
    state.credits -= cost;
    ship.hull += fixed;
    log(`Repaired ${fixed} hull for ${cost} cr.`, 'good');
    return fixed;
  }

  function buyUpgrade(id) {
    const ship = state.ship;
    const up = UPGRADES.find((u) => u.id === id);
    if (!up || ship.upgrades.includes(id) || state.credits < up.cost) return false;
    state.credits -= up.cost;
    ship.upgrades.push(id);
    up.apply(ship);
    log(`Installed ${up.name} (${up.cost} cr).`, 'good');
    return true;
  }

  function undock() {
    state.docked = false;
    // Clear of the dock ring, or the ship re-docks at once.
    state.ship.y = state.station.y - STATION.radius - 260;
    state.ship.vy = -40;
  }

  function spawnParticles(x, y, vx, vy, n, color, life) {
    for (let i = 0; i < n && state.particles.length < 300; i++) {
      state.particles.push({
        x, y,
        vx: vx + (fxRng() - 0.5) * 60, vy: vy + (fxRng() - 0.5) * 60,
        life: life * (0.5 + fxRng() * 0.5), max: life, color, size: 1 + fxRng() * 2,
      });
    }
  }

  function step(dt, ctl) {
    if (state.frozen) return 0;
    let events = 0;
    const ship = state.ship;
    state.time += dt;

    // Mission clock.
    state.solTime += dt;
    if (state.solTime >= SOL_SECONDS) {
      state.solTime -= SOL_SECONDS;
      state.sol += 1;
      events |= EVENT_SOL;
      log(`Sol ${state.sol} begins. ${MISSION_SOLS - state.sol + 1} sols left on the contract.`, 'info');
      if (state.sol > MISSION_SOLS && state.status === 'playing') {
        state.status = 'timeout';
        events |= EVENT_TIMEOUT;
      }
    }

    // Bodies drift along their orbits.
    for (const p of state.planets) { const pos = bodyPosition(p, state.time); p.x = pos.x; p.y = pos.y; }
    const stPos = bodyPosition(state.station, state.time); state.station.x = stPos.x; state.station.y = stPos.y;
    const dPos = bodyPosition(state.derelict, state.time); state.derelict.x = dPos.x; state.derelict.y = dPos.y;
    const aPos = bodyPosition(state.anomaly, state.time); state.anomaly.x = aPos.x; state.anomaly.y = aPos.y;
    for (const a of state.asteroids) {
      a.rot += a.spin * dt;
      const ang = Math.atan2(a.y, a.x) + (a.drift / Math.hypot(a.x, a.y)) * dt;
      const r = Math.hypot(a.x, a.y);
      a.x = Math.cos(ang) * r; a.y = Math.sin(ang) * r;
    }

    // Solar flares.
    const fl = state.flare;
    if (fl.phase === 'none') {
      fl.timer -= dt;
      if (fl.timer <= 0) {
        fl.phase = 'warn'; fl.timer = FLARE.warn;
        events |= EVENT_FLARE_WARN;
        log('SOLAR FLARE WARNING — radiation wave inbound. Dock, hold still, or dive toward the star — fleeing outward is the worst move!', 'bad');
        flash('SOLAR FLARE INBOUND');
      }
    } else if (fl.phase === 'warn') {
      fl.timer -= dt;
      if (fl.timer <= 0) { fl.phase = 'active'; fl.timer = 10; fl.radius = STAR.radius + 60; events |= EVENT_FLARE; }
    } else if (fl.phase === 'active') {
      fl.timer -= dt;
      fl.radius += 620 * dt;
      const sd = Math.hypot(ship.x, ship.y);
      if (Math.abs(sd - fl.radius) < 350 && !state.docked) {
        ship.hull -= FLARE.damagePerSec * dt;
        if (ship.hull <= 0) { ship.hull = 0; state.status = 'failed'; events |= EVENT_FAILED; }
      }
      if (fl.timer <= 0 || fl.radius > 7200) {
        fl.phase = 'none'; fl.timer = rollRange(state._flareRng, FLARE.intervalMin, FLARE.intervalMax);
      }
    }

    if (state.status !== 'playing') return events;

    // ---- Flight ----
    const speed = Math.hypot(ship.vx, ship.vy);
    let thrusting = false;
    if (!state.docked) {
      // Autopilot: a waypoint steers the ship when the pilot is not flying by hand.
      let turn = ctl.turn || 0;
      let thrust = !!ctl.thrust;
      if (state.waypoint && turn === 0 && !thrust && !ctl.brake) {
        const d = dist(ship.x, ship.y, state.waypoint.x, state.waypoint.y);
        if (d < 70) { state.waypoint = null; }
        else {
          const want = angleTo(ship.x, ship.y, state.waypoint.x, state.waypoint.y);
          const diff = angleDiff(ship.angle, want);
          turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
          thrust = Math.abs(diff) < 0.7 && d > 120;
        }
      }
      ship.angle += turn * SHIP.turnRate * dt;
      if (thrust && ship.fuel > 0) {
        ship.vx += Math.cos(ship.angle) * ship.thrust * dt;
        ship.vy += Math.sin(ship.angle) * ship.thrust * dt;
        ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
        thrusting = true;
        const bx = ship.x - Math.cos(ship.angle) * 18;
        const by = ship.y - Math.sin(ship.angle) * 18;
        spawnParticles(bx, by, -ship.vx * 0.1, -ship.vy * 0.1, 2, '#ffb347', 0.4);
        if (ship.fuel <= 0) flash('FUEL EMPTY — drifting. Ice refines into fuel (dock or refine).');
      }
      if (ctl.brake) {
        const sp = Math.hypot(ship.vx, ship.vy);
        if (sp > 0) {
          const cut = Math.min(sp, SHIP.brake * dt);
          ship.vx -= (ship.vx / sp) * cut;
          ship.vy -= (ship.vy / sp) * cut;
        }
      }
      ship.vx *= 1 - SHIP.drag * dt;
      ship.vy *= 1 - SHIP.drag * dt;
      const sp2 = Math.hypot(ship.vx, ship.vy);
      if (sp2 > SHIP.maxSpeed) { ship.vx *= SHIP.maxSpeed / sp2; ship.vy *= SHIP.maxSpeed / sp2; }
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
    }
    ship.thrusting = thrusting;

    // Docked: the ship rides with the station along its orbit.
    if (state.docked) {
      ship.x = state.station.x;
      ship.y = state.station.y - STATION.radius - 260;
      ship.vx = 0; ship.vy = 0;
    }

    // Star heat: too close and the hull cooks.
    const starD = Math.hypot(ship.x, ship.y);
    if (starD < STAR.radius + 60 && !state.docked) {
      ship.hull -= 12 * dt;
      // Guard the divide: a ship exactly on the star (0,0) has no direction
      // to push out along, so place it on the heat boundary instead of NaN.
      if (starD > 0.01) {
        ship.x = (ship.x / starD) * (STAR.radius + 60);
        ship.y = (ship.y / starD) * (STAR.radius + 60);
      } else {
        ship.x = STAR.radius + 60;
        ship.y = 0;
      }
      if (ship.hull <= 0) { ship.hull = 0; state.status = 'failed'; return events | EVENT_FAILED; }
    }

    // Collisions with planets and the station: a soft bounce, damage only when fast.
    state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    const solids = [...state.planets, { x: state.station.x, y: state.station.y, radius: STATION.radius }];
    for (const b of solids) {
      const d = dist(ship.x, ship.y, b.x, b.y);
      const min = b.radius + SHIP.radius;
      if (d < min && d > 0.01) {
        const nx = (ship.x - b.x) / d; const ny = (ship.y - b.y) / d;
        ship.x = b.x + nx * min; ship.y = b.y + ny * min;
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= 1.6 * into * nx; ship.vy -= 1.6 * into * ny;
          if (-into > 120 && state.hitCooldown <= 0) {
            ship.hull -= 6; state.hitCooldown = ASTEROIDS.cooldown;
            events |= EVENT_HIT;
            spawnParticles(ship.x, ship.y, 0, 0, 10, '#ff6a5c', 0.5);
            log('Hull scrape — mind the approach speed.', 'bad');
            if (ship.hull <= 0) { ship.hull = 0; state.status = 'failed'; return events | EVENT_FAILED; }
          }
        }
      }
    }
    // Asteroid hits in the belt.
    if (state.hitCooldown <= 0) {
      for (const a of state.asteroids) {
        if (dist(ship.x, ship.y, a.x, a.y) < a.r + SHIP.radius) {
          ship.hull -= ASTEROIDS.damage; state.hitCooldown = ASTEROIDS.cooldown;
          events |= EVENT_HIT;
          const sp = Math.hypot(ship.vx, ship.vy) || 1;
          ship.vx = (ship.vx / sp) * -80; ship.vy = (ship.vy / sp) * -80;
          spawnParticles(ship.x, ship.y, 0, 0, 12, '#ff9d5c', 0.6);
          log('Asteroid strike! Hull down.', 'bad');
          if (ship.hull <= 0) { ship.hull = 0; state.status = 'failed'; return events | EVENT_FAILED; }
          break;
        }
      }
    }

    // ---- Scan ----
    const near = nearestSurveyable();
    if (ctl.scan && near && near.edge <= ship.scanRange && speed < 90 && !state.docked) {
      if (!state.scan || state.scan.id !== near.body.id) state.scan = { id: near.body.id, progress: 0 };
      state.scan.progress += dt / SHIP.scanTime;
      if (fxRng() < dt * 6) {
        spawnParticles(near.body.x, near.body.y, 0, 0, 1, '#7af2e8', 0.7);
      }
      if (state.scan.progress >= 1) {
        const b = near.body;
        state.scan = null;
        state.survey += b.survey;
        state.surveyedCount += 1;
        markSurveyed(b.id);
        events |= EVENT_SCAN;
        log(`SURVEYED ${b.name} (${b.kind}) — ${b.blurb} +${b.survey} survey.`, 'good');
        flash(`DISCOVERY: ${b.name} surveyed +${b.survey}`);
      }
    } else if (state.scan) {
      state.scan.progress = Math.max(0, state.scan.progress - dt * 0.5);
      if (state.scan.progress <= 0) state.scan = null;
    }

    // ---- Mine ----
    // surveyables() returns view copies; the real yield lives on the planet / site
    // record, so mining decrements the real record, never the copy.
    const target = state.targetId ? surveyables().find((b) => b.id === state.targetId) : null;
    const mineBody = target || (near && near.edge <= SHIP.mineRange + 40 ? near.body : null);
    if (ctl.mine && mineBody && !state.docked) {
      const real = realRecord(mineBody.id);
      const d = mineBody.isBelt
        ? Math.abs(Math.hypot(ship.x, ship.y) - BELT.orbit)
        : dist(ship.x, ship.y, mineBody.x, mineBody.y) - mineBody.radius;
      if (d <= SHIP.mineRange && real.remaining > 0 && cargoUsed() < ship.cargoMax) {
        const rate = SHIP.mineRate * dt;
        const got = Math.min(rate, real.remaining, ship.cargoMax - cargoUsed());
        real.remaining -= got;
        // Keep the fractional flow honest: bank whole units, carry the fraction.
        if (!state.mine || state.mine.id !== mineBody.id) state.mine = { id: mineBody.id, frac: 0 };
        state.mine.frac += got;
        const whole = Math.floor(state.mine.frac);
        if (whole > 0) {
          state.mine.frac -= whole;
          ship.cargo[mineBody.resource] = (ship.cargo[mineBody.resource] || 0) + whole;
          if (fxRng() < dt * 8) spawnParticles(ship.x, ship.y, 0, 0, 1, '#ffd94d', 0.4);
        }
        if (real.remaining <= 0) {
          events |= EVENT_DEPLETED;
          log(`${mineBody.name} mined out.`, 'info');
          flash(`${mineBody.name} mined out`);
        }
      }
    } else if (state.mine) {
      // Keep the banked fraction when mining pauses (drift, re-aim, a knock):
      // resetting it here threw away up to a whole unit per interruption and
      // silently over-mined the body (the belt read 26 left for 12 banked).
      // The fraction resets only when a different body is mined (above).
    }

    // ---- Docking ----
    const stationD = dist(ship.x, ship.y, state.station.x, state.station.y);
    if (!state.docked && stationD < STATION.radius + SHIP.dockRange && speed < 90) {
      state.docked = true;
      state.waypoint = null;
      events |= EVENT_DOCK;
      log('Docked at Virelle Station. Sell, refuel, upgrade.', 'good');
    }
    if (ctl.undock && state.docked) {
      undock();
      events |= EVENT_UNDOCK;
    }

    // Station actions (only while docked).
    if (state.docked) {
      if (ctl.sell) { if (sellAll() > 0) events |= EVENT_SELL; }
      if (ctl.refuel) { if (refuel() > 0) events |= EVENT_REFUEL; }
      if (ctl.refine) { if (refine() > 0) events |= EVENT_REFINE; }
      if (ctl.repair) { if (repair() > 0) events |= EVENT_REPAIR; }
      if (ctl.upgrade) { if (buyUpgrade(ctl.upgrade)) events |= EVENT_UPGRADE; }
    }

    // Mission complete: every site surveyed and back home.
    if (state.surveyedCount >= 10 && state.docked) {
      state.status = 'complete';
      state.survey += 200;
      events |= EVENT_COMPLETE;
      log('CONTRACT COMPLETE — the Virelle system is fully surveyed. +200 bonus.', 'good');
    }

    // Particles age.
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    if (state.messageTime > 0) state.messageTime -= dt;

    return events;
  }

  function markSurveyed(id) {
    const p = state.planets.find((x) => x.id === id);
    if (p) { p.surveyed = true; return; }
    if (id === 'belt') state.belt.surveyed = true;
    if (id === 'derelict') state.derelict.surveyed = true;
    if (id === 'anomaly') state.anomaly.surveyed = true;
  }

  /** The live record behind a surveyable id: planets by id, sites by name. */
  function realRecord(id) {
    const p = state.planets.find((x) => x.id === id);
    if (p) return p;
    if (id === 'belt') return state.belt;
    if (id === 'derelict') return state.derelict;
    if (id === 'anomaly') return state.anomaly;
    return { remaining: 0 };
  }

  // The world is built once with streams; reset rebuilds from the same seed.
  state._flareRng = streams.flare;
}
