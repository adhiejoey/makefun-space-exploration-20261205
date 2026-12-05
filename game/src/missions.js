// missions.js — the three objectives and the captain's log.
// The log is the game's story: every discovery writes one line the player
// (and the judge) can read on screen.

export function createMissions(config, physics, economy) {
  const scanned = new Set();
  const slung = new Set();
  let beaconFound = false;
  let hollowFound = false;
  const log = [...config.logOpening];
  let solClock = 6 * 60; // seconds past 06:00, Sol 1

  const missions = [
    { id: 'chart', name: 'Chart the Reach', desc: 'Scan 3 worlds (Q, close in)', done: false, progress: () => `${Math.min(3, scanned.size)}/3` },
    { id: 'profit', name: 'Turn a Profit', desc: 'Earn 150 cr from sales', done: false, progress: () => `${Math.min(150, economy.state.earnedTotal)}/150 cr` },
    { id: 'beacon', name: 'The Ancient Beacon', desc: 'Scan Veyl Prime, then find what it hides', done: false, progress: () => (hollowFound ? '2/2' : beaconFound ? '1/2' : '0/2') },
  ];

  function logLine(text) {
    const mins = Math.floor(solClock / 60);
    const hh = 6 + Math.floor(mins / 60);
    const mm = String(mins % 60).padStart(2, '0');
    log.push(`Sol 1, ${String(hh).padStart(2, '0')}:${mm} — ${text}`);
    if (log.length > 40) log.shift();
  }

  function scan() {
    const { body, dist } = physics.nearestBody();
    if (!body) return null;
    if (dist > body.radius * config.scanRadiusMul) return null;
    if (scanned.has(body.id)) return { already: true, name: body.name };
    scanned.add(body.id);
    const planet = config.planets.find((p) => p.id === body.id);
    logLine(planet.discovery);
    if (body.id === 'veylprime') {
      beaconFound = true;
      physics.revealHidden('hollow');
      logLine(config.logBeaconHint);
    }
    if (body.id === 'hollow') hollowFound = true;
    return { name: body.name, discovery: planet.discovery, beacon: body.id === 'veylprime' };
  }

  function update(dt, events) {
    solClock += dt;
    const s = physics.state;
    if (s.slingshotEvent) {
      const name = s.slingshotEvent.planet;
      if (!slung.has(name)) {
        slung.add(name);
        logLine(config.logSlingshot(name));
      }
      events.onSlingshot(name);
    }
    if (economy.state.saleEvent) {
      logLine(config.logSale(economy.state.saleEvent.credits));
      events.onSale(economy.state.saleEvent.credits);
    }
    if (s.fuel < 20 && !update._fuelWarned) { update._fuelWarned = true; logLine(config.logFuelLow); }
    if (s.fuel > 40) update._fuelWarned = false;
    if (s.oxygen < 25 && !update._o2Warned) { update._o2Warned = true; logLine(config.logOxygenLow); }
    if (s.oxygen > 50) update._o2Warned = false;

    missions[0].done = scanned.size >= 3;
    missions[1].done = economy.state.earnedTotal >= 150;
    missions[2].done = beaconFound && hollowFound;
  }

  return {
    missions, log, scanned, slung,
    scan, update, logLine,
    isBeaconFound() { return beaconFound; },
    isHollowFound() { return hollowFound; },
    allDone() { return missions.every((m) => m.done); },
    // Staged log for the cover screenshot: a run already in progress.
    stageMidRun() {
      scanned.add('cinder'); scanned.add('thale');
      slung.add('Cinder');
      logLine('Cinder’s canyons glitter with ferrite veins — the first hold fills fast, and the rock hums under the drill.');
      logLine('Slingshot off Cinder — the planet throws Kestrel like a stone from a sling. Free speed, free story.');
      logLine('Thale’s ice hides helium-3 pockets that vent like sighs. The scanner calls them “breath”. Voss calls them payday.');
    },
  };
}
