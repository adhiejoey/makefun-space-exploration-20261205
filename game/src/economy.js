// economy.js — mining, cargo, the living market and trading at Port Veyl.
// Prices dip when you flood the market and recover over time, so the route
// you fly next depends on what you just sold.

export function createEconomy(config, physics) {
  const deposits = new Map();
  for (const p of config.planets) deposits.set(p.id, p.deposit);
  const priceMul = new Map();
  for (const key of Object.keys(config.resources)) priceMul.set(key, 1);

  const state = {
    cargo: { ferrite: 0, helium: 0, xeno: 0 },
    cargoUsed: 0,
    credits: 20,
    earnedTotal: 0,
    minedTotal: 0,
    minedKinds: new Set(),
    miningTarget: null, // planet body being mined, or null
    saleEvent: null,    // { credits } set for one step when a sale lands
  };

  function priceOf(key) {
    const res = config.resources[key];
    return Math.max(1, Math.round(res.base * priceMul.get(key)));
  }

  function update(input, dt, events) {
    state.saleEvent = null;
    state.miningTarget = null;
    // Prices drift back toward base.
    for (const key of priceMul.keys()) {
      const m = priceMul.get(key);
      if (m < 1) priceMul.set(key, Math.min(1, m + config.priceRecover * dt));
    }
    // Mining: hold E inside a planet's mining radius.
    if (input.isHeld('mine')) {
      const { body, dist } = physics.nearestBody();
      if (body && dist < body.radius + config.mineRadiusPad && state.cargoUsed < config.cargoMax) {
        const planet = config.planets.find((p) => p.id === body.id);
        const left = deposits.get(body.id);
        if (left > 0) {
          const take = Math.min(config.mineRate * dt, left, config.cargoMax - state.cargoUsed);
          deposits.set(body.id, left - take);
          state.cargo[planet.resource] += take;
          state.cargoUsed += take;
          state.minedTotal += take;
          state.miningTarget = { x: body.x, z: body.z, id: body.id, resource: planet.resource };
          if (!state.minedKinds.has(planet.resource)) {
            state.minedKinds.add(planet.resource);
            events.onFirstMine(planet.resource);
          }
          physics.state.mining = true;
        }
      }
    }
    if (!state.miningTarget) physics.state.mining = false;
  }

  function sellAll() {
    let total = 0;
    for (const key of Object.keys(state.cargo)) {
      const amount = Math.floor(state.cargo[key]);
      if (amount <= 0) continue;
      total += amount * priceOf(key);
      priceMul.set(key, Math.max(config.priceFloorMul, priceMul.get(key) - config.priceDipPerSale));
      state.cargo[key] = 0;
    }
    state.cargoUsed = 0;
    if (total > 0) {
      state.credits += total;
      state.earnedTotal += total;
      state.saleEvent = { credits: total };
    }
    return total;
  }

  function buyFuel(units) {
    const want = Math.min(units, config.fuelMax - physics.state.fuel);
    const cost = Math.ceil(want * config.fuelPrice);
    if (want <= 0 || state.credits < cost) return { bought: 0, cost: 0 };
    state.credits -= cost;
    physics.state.fuel += want;
    return { bought: Math.floor(want), cost };
  }

  function refillFuel() { return buyFuel(config.fuelMax); }

  function refillOxygen() {
    if (physics.state.oxygen >= config.oxygenMax - 0.5 || state.credits < config.oxygenPrice) {
      return { ok: false, cost: 0 };
    }
    state.credits -= config.oxygenPrice;
    physics.state.oxygen = config.oxygenMax;
    return { ok: true, cost: config.oxygenPrice };
  }

  return {
    state, priceOf, update, sellAll, refillFuel, refillOxygen,
    depositLeft(id) { return deposits.get(id) ?? 0; },
  };
}
