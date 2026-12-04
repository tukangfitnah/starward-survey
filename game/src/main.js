// Starward Survey — main.js
// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints
// what is there. The game moves between title, play, paused and the three end screens.
// Autosaves at each sol change; the best score is kept between visits.
//
// ?seed=N fixes the Virelle system. ?shot=title|survey|belt|complete (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { STEP } from './config.js';
import { createWorld, EVENT_COMPLETE, EVENT_DOCK, EVENT_FAILED, EVENT_FLARE, EVENT_FLARE_WARN, EVENT_HIT, EVENT_REFUEL, EVENT_SCAN, EVENT_SELL, EVENT_SOL, EVENT_TIMEOUT, EVENT_UNDOCK, EVENT_UPGRADE } from './world.js';
import { ACTION_CONFIRM, ACTION_CONTINUE, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { applySave, clearSave, readBest, readSave, saveBest, writeSave } from './save.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TIMEOUT, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function scoreOf(state) { return state.survey + state.earned; }

// Screen-to-world for clicks: the play camera follows the ship at zoom 0.85;
// the title camera sits over the star at zoom 0.105.
function toWorld(sx, sy, screen) {
  if (screen === SCREEN_TITLE) {
    return { x: (sx - 640) / 0.105, y: (sy - 360) / 0.105 };
  }
  const ship = world.state.ship;
  return { x: ship.x + (sx - 640) / 0.85, y: ship.y + (sy - 360) / 0.85 };
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Show the staged target in the HUD panel, as a player would see it.
  const ui = { target: null, targetId: null, hotspots: [], stationActions: null };
  if (world.state.docked) ui.stationActions = world.dockActions();
  if (name === 'survey') {
    const p = world.state.planets.find((x) => x.id === 'kethra');
    if (p) {
      const s = world.state.ship;
      ui.target = { body: p, edge: Math.hypot(s.x - p.x, s.y - p.y) - p.radius };
      ui.targetId = 'kethra';
    }
  } else if (name === 'belt') {
    const s = world.state.ship;
    ui.target = { body: { id: 'belt', name: 'The Shattered Ring', kind: 'Asteroid belt', x: 0, y: 0, radius: 370, surveyed: world.state.belt.surveyed, remaining: world.state.belt.remaining, resource: 'nickel', survey: 90, isBelt: true }, edge: Math.abs(Math.hypot(s.x, s.y) - 3700) };
    ui.targetId = 'belt';
  }
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (sx, sy) => toWorld(sx, sy, screen));
  let screen = SCREEN_TITLE;
  // Debug handle for play-testing (read-only state inspection from the console).
  window.__starward = { world, screen: () => screen };
  let best = readBest();
  let saved = readSave();
  world.state._hasSave = !!saved && saved.seed === seed;
  let accumulator = 0;
  let last = performance.now();
  let endSaved = false;

  function announce(message) { status.textContent = message; }

  function startGame(fromSave) {
    world.reset();
    if (fromSave && saved) {
      applySave(world.state, saved);
      saved = null;
    }
    world.state._hasSave = false;
    accumulator = 0;
    endSaved = false;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Survey the Virelle system, mind your fuel.');
  }

  function endGame(nextScreen) {
    screen = nextScreen;
    const score = scoreOf(world.state);
    if (score > best) { best = score; saveBest(best); }
    clearSave();
    endSaved = true;
    if (nextScreen === SCREEN_COMPLETE) audio.complete();
    announce(`${nextScreen === SCREEN_COMPLETE ? 'Contract complete' : 'Mission over'}. Final score ${score}. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN) audio.discovery();
    if (events & EVENT_SELL) audio.sell();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_FLARE_WARN) audio.flare();
    if (events & EVENT_SOL) writeSave(world.state);
    if (events & (EVENT_COMPLETE | EVENT_FAILED | EVENT_TIMEOUT)) {
      endGame(events & EVENT_COMPLETE ? SCREEN_COMPLETE : events & EVENT_FAILED ? SCREEN_OVER : SCREEN_TIMEOUT);
    }
  }

  function uiForFrame() {
    const state = world.state;
    const ui = { target: null, targetId: state.targetId, hotspots: [] };
    if (state.targetId) {
      const near = world.nearestSurveyable();
      // Prefer the selected body; fall back to the nearest unscanned one.
      const sel = state.targetId === 'station' ? null : findTargetBody(state.targetId);
      if (sel) {
        ui.target = { body: sel, edge: edgeTo(state, sel) };
      } else if (near) {
        ui.target = near;
        ui.targetId = near.body.id;
      }
    } else {
      const near = world.nearestSurveyable();
      if (near && near.edge < 1400) ui.target = near;
    }
    if (state.docked) ui.stationActions = world.dockActions();
    return ui;
  }

  function findTargetBody(id) {
    const state = world.state;
    const p = state.planets.find((x) => x.id === id);
    if (p) return p;
    if (id === 'belt') return { id: 'belt', name: 'The Shattered Ring', kind: 'Asteroid belt', x: 0, y: 0, radius: 370, surveyed: state.belt.surveyed, remaining: state.belt.remaining, resource: 'nickel', survey: 90, isBelt: true };
    if (id === 'derelict') return state.derelict;
    if (id === 'anomaly') return state.anomaly;
    return null;
  }

  function edgeTo(state, b) {
    const s = state.ship;
    if (b.isBelt) return Math.abs(Math.hypot(s.x, s.y) - 3700);
    return Math.hypot(s.x - b.x, s.y - b.y) - b.radius;
  }

  function handleClick(click) {
    if (!click) return;
    const state = world.state;
    if (screen === SCREEN_TITLE) { audio.unlock(); startGame(false); return; }
    if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; return; }
    if (screen !== SCREEN_PLAY) return;
    // Station panel rows first, when docked.
    if (state.docked && ui.hotspots) {
      for (const h of ui.hotspots) {
        if (click.screen.x >= h.x && click.screen.x <= h.x + h.w && click.screen.y >= h.y && click.screen.y <= h.y + h.h) {
          stationAction(h.action);
          return;
        }
      }
    }
    world.selectAt(click.world.x, click.world.y);
    audio.unlock();
  }

  function stationAction(action) {
    const state = world.state;
    if (!state.docked) return;
    const ctl = { sell: false, refuel: false, refine: false, repair: false, upgrade: null };
    if (action === 'sell') ctl.sell = true;
    else if (action === 'refuel') ctl.refuel = true;
    else if (action === 'refine') ctl.refine = true;
    else if (action === 'repair') ctl.repair = true;
    else if (action.startsWith('upgrade:')) ctl.upgrade = action.slice(8);
    else if (action === 'undock') ctl.undock = true;
    const events = world.step(STEP, ctl);
    handleEvents(events);
  }

  let ui = { target: null, targetId: null, hotspots: [] };

  function handleInput() {
    const { actions, keys } = input.takeActions();
    const state = world.state;
    if (actions & ACTION_MUTE) audio.setMuted(!audio.isMuted());
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) { audio.unlock(); startGame(false); }
      else if (actions & ACTION_CONTINUE && saved) { audio.unlock(); startGame(true); }
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) screen = SCREEN_PLAY;
      return;
    }
    if (screen !== SCREEN_PLAY) {
      if (actions & ACTION_CONFIRM) startGame(false);
      return;
    }
    if (actions & ACTION_PAUSE) { screen = SCREEN_PAUSED; announce('Paused.'); return; }
    if (state.docked) {
      for (const k of keys) {
        if (k === 'KeyT') stationAction('sell');
        else if (k === 'KeyR') stationAction('refuel');
        else if (k === 'KeyV') stationAction('refine');
        else if (k === 'KeyH') stationAction('repair');
        // Undock is D only: Escape is the pause key (input.js maps it to
        // ACTION_PAUSE, handled above), so it must never reach undock here.
        else if (k === 'KeyD') stationAction('undock');
        else if (/^Digit[1-5]$/.test(k)) {
          const ups = world.dockActions().upgrades;
          const u = ups[Number(k.slice(5)) - 1];
          if (u) stationAction(`upgrade:${u.id}`);
        }
      }
    }
  }

  function step() {
    const state = world.state;
    if (screen === SCREEN_TITLE) return;
    if (screen !== SCREEN_PLAY) return;
    const ctl = input.controls();
    ctl.sell = false; ctl.refuel = false; ctl.refine = false; ctl.upgrade = null; ctl.undock = false;
    const events = world.step(STEP, ctl);
    audio.setThrust(state.ship.thrusting && screen === SCREEN_PLAY);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleInput();
    const click = input.takeClick();
    if (click) handleClick(click);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // After stepping: docking may have flipped this frame, so the station actions
    // (and the target panel) must be read after the step, never before it.
    ui = uiForFrame();
    // Keep the title's backdrop drifting.
    if (screen === SCREEN_TITLE) world.state.time += STEP;
    if (!endSaved && (screen === SCREEN_OVER || screen === SCREEN_COMPLETE || screen === SCREEN_TIMEOUT)) {
      endGame(screen);
    }
    renderer.draw(world.state, screen, best, ui);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Starward Survey. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
