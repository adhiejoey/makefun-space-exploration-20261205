// config.js — every tuning number, the world map and the story lines.
// One system, one job: nothing here plays the game, it only describes it.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export function createConfig() {
  return {
    gameTitle: 'STARLIGHT SALVAGE',
    gameSubtitle: "The Kestrel's Last Survey",
    shipName: 'KESTREL',
    captain: 'Capt. Mara Voss',
    dt: 1 / 60,

    // --- flight ---
    thrustAccel: 72,
    brakeAccel: 90,
    turnRate: 2.7,
    maxSpeed: 150,
    softDrag: 0.12,
    gravityFalloff: 40,          // planet.mass = radius^2 * gravityFalloff
    gravityRadiusMul: 7,         // gravity reaches radius * this
    slingRadiusMul: 2.1,         // slingshot triggers inside radius * this
    slingMinSpeed: 55,
    slingBoostMul: 1.32,
    slingBoostAdd: 26,
    slingMaxSpeed: 230,

    // --- life support & economy ---
    fuelMax: 100,
    fuelBurnThrust: 2.2,         // per second of thrust
    fuelBurnBrake: 0.8,
    fuelBurnMine: 0.6,
    oxygenMax: 100,
    oxygenDrain: 0.10,           // per second, ~16 minutes of air
    cargoMax: 60,
    mineRate: 6,                 // resource units per second
    mineRadiusPad: 30,
    scanRadiusMul: 4.5,
    dockRadius: 62,
    dockMaxSpeed: 9,
    fuelPrice: 0.5,              // credits per unit of fuel
    oxygenPrice: 15,             // credits for a full refill

    // --- prices (credits per unit) and the market's memory ---
    resources: {
      ferrite: { name: 'Ferrite', base: 6, color: '#e07840' },
      helium: { name: 'Helium-3', base: 11, color: '#8fd8e8' },
      xeno: { name: 'Xenocrystal', base: 22, color: '#b48ae0' },
    },
    priceDipPerSale: 0.02,       // each sale pushes that price down 2%
    priceFloorMul: 0.7,
    priceRecover: 0.0015,        // per second back toward base

    // --- scoring ---
    pointsScan: 100,
    pointsSlingshot: 75,
    pointsFirstMine: 50,
    pointsBeacon: 300,
    pointsHollow: 200,
    pointsPerCredit: 1,
    gradeS: 1600, gradeA: 1100, gradeB: 650,

    // --- the map: Port Veyl station + five worlds + one hidden world ---
    station: { name: 'Port Veyl', x: 0, z: 0, radius: 20 },
    planets: [
      {
        id: 'cinder', name: 'Cinder', x: 270, z: -150, radius: 26,
        color: 0xc65a2e, resource: 'ferrite', deposit: 140, ring: false,
        blurb: 'Rust-red canyons, ferrite veins glittering in the cuts.',
        discovery: 'Cinder’s canyons glitter with ferrite veins — the first hold fills fast, and the rock hums under the drill.',
      },
      {
        id: 'thale', name: 'Thale', x: -340, z: 190, radius: 30,
        color: 0x9fd8e8, resource: 'helium', deposit: 110, ring: true,
        blurb: 'An ice world ringed in frozen spray, rich in helium-3.',
        discovery: 'Thale’s ice hides helium-3 pockets that vent like sighs. The scanner calls them “breath”. Voss calls them payday.',
      },
      {
        id: 'mire', name: 'Mire', x: 540, z: 330, radius: 24,
        color: 0x7ec850, resource: 'xeno', deposit: 80, ring: false,
        blurb: 'A spore-green world. The crystals here grow like teeth.',
        discovery: 'Mire’s spores glow violet at dusk and the xenocrystals grow like teeth. Beautiful. Probably poisonous. Definitely valuable.',
      },
      {
        id: 'veylprime', name: 'Veyl Prime', x: -640, z: -430, radius: 34,
        color: 0xb48ae0, resource: 'xeno', deposit: 60, ring: true,
        blurb: 'The far violet giant. Something on it is singing.',
        discovery: 'THE BEACON: a machine older than the Reach, still singing on a dead frequency. Its star-chart points somewhere the maps leave blank — a hollow world, unlisted, unclaimed.',
      },
      {
        id: 'hollow', name: 'The Hollow', x: 860, z: -580, radius: 28,
        color: 0x2e4a6b, resource: 'xeno', deposit: 160, ring: false, hidden: true,
        blurb: 'Unlisted. Unclaimed. Hollow, and rich beyond measure.',
        discovery: 'THE HOLLOW: a world scooped out like a bowl, xenocrystals lining the pit like a crown. Voss laughs out loud — the first time in weeks.',
      },
    ],

    // --- the captain's log: the story the screenshots must show ---
    logOpening: [
      'Sol 1, 06:00 — Kestrel clears Port Veyl. The Reach is unmapped, the holds are empty, and Mara Voss intends to fix both.',
      'Sol 1, 06:04 — Long-range sweep: five worlds, one of them singing on a dead frequency. Nobody knows why. Voss is going to find out.',
    ],
    logSlingshot: (name) => `Slingshot off ${name} — the planet throws Kestrel like a stone from a sling. Free speed, free story.`,
    logFirstMine: (res) => `First ${res} in the hold. It clinks like loose change. It spends like it too.`,
    logSale: (cr) => `Sold the haul at Port Veyl for ${cr} cr. The quartermaster pretends not to smile.`,
    logDocked: 'Docked at Port Veyl. Fuel, air, and a hot meal — in that order.',
    logFuelLow: 'Fuel gauge in the red. Thrust is a luxury now; gravity is free. Voss starts doing maths.',
    logOxygenLow: 'Oxygen under a quarter. The ship starts smelling like recycled breath and bad decisions.',
    logBeaconHint: 'Veyl Prime keeps singing. Whatever it is, it wants to be found.',
  };
}
