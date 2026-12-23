// NEON VELOCITY — tuning constants for karts, track, items, fuel and AI.
// Every number the game balances lives here so gameplay files stay readable.

export const PHYSICS = {
  step: 1 / 120,              // fixed simulation timestep (s)
  maxSpeed: 34,               // kart top speed (units/s)
  boostSpeed: 46,             // top speed while boosting
  accel: 22,                  // forward acceleration
  brake: 40,                  // braking deceleration
  reverseMax: 9,              // top reverse speed
  drag: 0.9,                  // linear drag coefficient
  steerRate: 2.1,             // yaw rate at reference speed (rad/s)
  grip: 4.2,                  // lateral velocity damping (1/s) — low on purpose:
                              // the kart slides a little through every corner
  driftGrip: 1.6,             // lateral damping while drifting
  driftYawBonus: 1.55,        // yaw multiplier while drifting
  driftMinSpeed: 8,           // speed below which drifting does nothing
  driftChargeTime: 1.6,       // s of drifting for one mini-turbo charge
  miniTurboTime: 1.1,         // s of boost from one charge
  boostTime: 2.2,             // s of boost from an item
  boostAccel: 26,             // extra acceleration while boosting
  spinTime: 1.1,              // s of the spin-out after a hit
  respawnDelay: 1.4,          // s off-track before auto-respawn
  offTrackDrag: 2.6,          // extra drag off the road
  wallBounce: 0.35,           // velocity kept after a barrier hit
  kartRadius: 1.1,            // collision radius between karts
};

export const TRACK = {
  width: 14,                  // road width (units)
  shoulder: 2.2,              // shoulder strip beyond each edge
  wallHeight: 1.6,
  laps: 3,                    // rank race lap count
  checkpoints: 24,            // progress checkpoints around the loop
  gridSlots: 6,
  gridSpacing: 4.2,           // distance between grid slots
};

export const ITEMS = {
  boostChance: 0.62,          // share of item boxes holding a boost
  respawnTime: 6,             // s for a taken box to reappear
  boxCooldown: 1.2,           // s before the same kart can take another
};

export const FUEL = {
  max: 100,
  burn: 3.4,                  // units per second while driving
  burnBoost: 6.5,             // extra burn per second while boosting
  canister: 34,               // units restored by one fuel can
  startFill: 78,
};

export const AI = {
  lookAhead: [7, 13, 20],     // waypoint lookaheads by speed tier
  rubberBand: 0.06,           // catch-up/down factor toward the player
  itemUseDelay: [0.4, 1.6],   // s range before an AI fires a grabbed boost
};

export const RENDER = {
  internalHeight: 270,        // pixel-art render target height
  maxPixelRatio: 1.5,
  fov: 72,
  boostFov: 82,
  fogNear: 60,
  fogFar: 340,
};

export const DRIVE = {
  segmentLength: 60,          // infinite road segment length
  activeSegments: 14,         // segments kept alive around the player
  trafficMax: 6,
  fuelCanSpacing: [160, 260], // m between fuel canisters (range)
  boostCrystalSpacing: [220, 380],
  difficultyPerKm: 0.16,      // curve/traffic ramp per km travelled
};

export const KARTS = [
  { id: 'player',   name: 'CYAN COMET',   number: 7,  body: 0x22e6ff, trim: 0x0a5c66, driver: 0xffe0b0, speed: 1.00, grip: 1.00, player: true },
  { id: 'speedster',name: 'RED VELOCITY', number: 1,  body: 0xff3b3b, trim: 0x661111, driver: 0xf4c28a, speed: 1.04, grip: 0.92 },
  { id: 'drifter',  name: 'VIOLET VIPER', number: 4,  body: 0xb44cff, trim: 0x3d1466, driver: 0xd9a066, speed: 0.98, grip: 1.10 },
  { id: 'heavy',    name: 'AMMO BRUTE',   number: 2,  body: 0xffc93c, trim: 0x665011, driver: 0x8a5a33, speed: 0.95, grip: 1.02 },
  { id: 'aggressor',name: 'JADE JACKAL',  number: 9,  body: 0x39ff6a, trim: 0x116630, driver: 0xffd9b0, speed: 1.01, grip: 0.97 },
  { id: 'technical',name: 'EMBER EDGE',   number: 3,  body: 0xff8c1a, trim: 0x663308, driver: 0x6b4226, speed: 0.99, grip: 1.04 },
];

export const PALETTE = {
  midnight: 0x0a0e1e,
  deep: 0x141a33,
  cyan: 0x22e6ff,
  blue: 0x2f6bff,
  magenta: 0xff2fd6,
  orange: 0xff8c1a,
  amber: 0xffb347,
  road: 0x4d5878,
  shoulder: 0x323c5e,
  barrier: 0x4a5a8c,
};