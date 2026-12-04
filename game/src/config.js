// Starward Survey — config.js
// Every tuning number, colour and world definition in one place. The playfield is a
// fixed 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. The world itself is a star system measured in its own
// units (1 unit = 1 km on the minimap); the camera follows the ship.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;

/** A mission sol (day) in real seconds. The contract is 30 sols. */
export const SOL_SECONDS = 45;
export const MISSION_SOLS = 30;

/** The ship. Thrust is acceleration; drag is the gentle auto-brake that keeps the
 *  ship controllable without killing the feeling of drift. */
export const SHIP = {
  radius: 14,
  turnRate: 3.4, // rad/s
  thrust: 260, // units/s^2
  brake: 200, // units/s^2 against velocity
  drag: 0.12, // 1/s
  maxSpeed: 520,
  scanRange: 320, // base scanner reach, in world units
  scanTime: 2.5, // seconds holding still-ish to complete a scan
  mineRange: 150,
  mineRate: 3.2, // resource units per second
  dockRange: 130,
  fuelMax: 100,
  fuelBurn: 2.1, // per second at full thrust
  hullMax: 100,
  cargoMax: 40,
};

export const UPGRADES = [
  { id: 'tank', name: 'Tank Mk II', desc: '+70 fuel capacity', cost: 90, apply: (s) => { s.fuelMax += 70; } },
  { id: 'scanner', name: 'Scanner Mk II', desc: '+55% scan range', cost: 110, apply: (s) => { s.scanRange *= 1.55; } },
  { id: 'engine', name: 'Engine Mk II', desc: '+35% thrust', cost: 120, apply: (s) => { s.thrust *= 1.35; } },
  { id: 'cargo', name: 'Cargo Mk II', desc: '+35 cargo space', cost: 80, apply: (s) => { s.cargoMax += 35; } },
  { id: 'plating', name: 'Hull Plating', desc: '+60 max hull, repair full', cost: 100, apply: (s) => { s.hullMax += 60; s.hull = s.hullMax; } },
];

/** Credits per unit when sold at Virelle Station. */
export const PRICES = {
  ice: 3, silica: 5, kelp: 8, crystal: 12, spore: 10, helium: 15, metal: 9, nickel: 4, salvage: 25, data: 40,
};
export const FUEL_PRICE = 0.5; // credits per unit of fuel
export const REPAIR_PRICE = 1; // credits per hull point repaired at the station
export const REFINE_RATE = 2; // ice units refined into 1 fuel unit, done aboard the ship

export const RESOURCES = {
  ice: { name: 'Water Ice', color: '#a8d8f0' },
  silica: { name: 'Silica Glass', color: '#e8d8a8' },
  kelp: { name: 'Abyssal Kelp', color: '#5fd68a' },
  crystal: { name: 'Magma Crystal', color: '#ff7a4d' },
  spore: { name: 'Glowspore', color: '#c98cff' },
  helium: { name: 'Helium-3', color: '#ffd94d' },
  metal: { name: 'Rare Metal', color: '#b8c4d0' },
  nickel: { name: 'Nickel-Iron', color: '#9a8f7a' },
  salvage: { name: 'Salvage', color: '#ff9d5c' },
  data: { name: 'Anomaly Data', color: '#7af2e8' },
};

/**
 * The Virelle system. Orbit radius from the star, orbit angle, body radius, survey
 * value, and the resource a mining pass yields. Sites (belt, derelict, anomaly) are
 * fixed features rather than planets. Angles are degrees; bodies drift slowly along
 * their orbits so the map is alive but routes stay plannable.
 */
export const PLANETS = [
  { id: 'pyrrhos', name: 'Pyrrhos', kind: 'Lava world', orbit: 950, angle: 205, radius: 64, survey: 120, resource: 'crystal', yield: 26, color: '#e8542f', dark: '#7a2410', detail: '#ffb347', blurb: 'Rivers of molten rock under a sulphur sky.' },
  { id: 'kethra', name: 'Kethra', kind: 'Desert world', orbit: 1500, angle: 40, radius: 58, survey: 100, resource: 'silica', yield: 30, color: '#d9a45b', dark: '#8a6224', detail: '#f2e2b8', blurb: 'Dune seas that sing when the wind rises.' },
  { id: 'thale', name: 'Thale', kind: 'Ocean world', orbit: 2050, angle: 320, radius: 72, survey: 140, resource: 'kelp', yield: 24, color: '#2f7fc9', dark: '#123a5e', detail: '#7fd4ff', blurb: 'One endless ocean; something glows below.' },
  { id: 'glaciem', name: 'Glaciem', kind: 'Ice world', orbit: 2600, angle: 130, radius: 60, survey: 130, resource: 'ice', yield: 34, color: '#bfe3f2', dark: '#5e8aa0', detail: '#ffffff', blurb: 'Glaciers of pure water ice. Fuel, if you refine it.' },
  { id: 'sylva', name: 'Sylva', kind: 'Jungle world', orbit: 3200, angle: 250, radius: 78, survey: 160, resource: 'spore', yield: 22, color: '#3f9e57', dark: '#174a26', detail: '#a8f2b0', blurb: 'A canopy that breathes light back at you.' },
  { id: 'bhor', name: 'Bhor', kind: 'Gas giant', orbit: 4200, angle: 75, radius: 110, survey: 200, resource: 'helium', yield: 20, color: '#d8b06a', dark: '#7a5a28', detail: '#ffe9b0', blurb: 'Storm bands the size of moons. Scoop carefully.' },
  { id: 'rook', name: 'Rook', kind: 'Barren world', orbit: 5100, angle: 185, radius: 52, survey: 180, resource: 'metal', yield: 26, color: '#8d97a3', dark: '#4a525c', detail: '#d5dde6', blurb: 'Cratered, quiet, and rich in rare metal.' },
];

export const BELT = { id: 'belt', name: 'The Shattered Ring', orbit: 3700, width: 260, resource: 'nickel', yield: 40, survey: 90 };
export const DERELICT = { id: 'derelict', name: 'Hulk of the Meridian', orbit: 4600, angle: 300, radius: 46, resource: 'salvage', yield: 14, survey: 150 };
export const ANOMALY = { id: 'anomaly', name: 'The Whisper', orbit: 5600, angle: 10, radius: 40, resource: 'data', yield: 8, survey: 250 };

export const STATION = { name: 'Virelle Station', orbit: 560, angle: 90, radius: 54 };

export const STAR = { radius: 210, name: 'Virelle' };

/** Asteroids in the belt: count, size range, drift. */
export const ASTEROIDS = { count: 140, minR: 6, maxR: 22, damage: 9, cooldown: 0.8 };

/** Solar flare: a warning, then a radiation wave from the star. The wave expands
 *  at 620 u/s — faster than the ship's 520 — so fleeing outward is the worst
 *  response: it rides the damage band for ~7 s (~94 hull). The right counters
 *  are to dock (immune), hold still (~16 hull as the band passes), or dive
 *  toward the star, outrunning the band from the other side. */
export const FLARE = { warn: 6, intervalMin: 55, intervalMax: 110, damagePerSec: 14 };

export const PALETTE = {
  backdrop: '#05070f',
  panel: 'rgba(10, 16, 30, 0.82)',
  panelEdge: '#2a3a5c',
  text: '#e8eef7',
  muted: '#93a3bd',
  accent: '#7af2e8',
  gold: '#ffd94d',
  danger: '#ff6a5c',
  fuel: '#ffb347',
  hull: '#5fd68a',
  ship: '#e8eef7',
  shipTrim: '#ff9d5c',
  log: '#a8c8f0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'starward-survey.best';
export const SAVE_KEY = 'starward-survey.save.v1';
