// physics.js — the ship, gravity and the slingshot.
// Pure step function of (state, input, dt): no DOM, no clock, no Math.random.

export function createPhysics(config) {
  const bodies = config.planets.map((p) => ({
    id: p.id, name: p.name, x: p.x, z: p.z, radius: p.radius,
    mass: p.radius * p.radius * config.gravityFalloff,
    gravityRadius: p.radius * config.gravityRadiusMul,
    slingRadius: p.radius * config.slingRadiusMul,
    slingReady: true, hidden: !!p.hidden,
  }));
  const station = { x: config.station.x, z: config.station.z, radius: config.station.radius };

  const state = {
    x: 70, z: 55, vx: 0, vz: 0, heading: -0.6,
    fuel: config.fuelMax, oxygen: config.oxygenMax,
    thrusting: false, braking: false, mining: false,
    speed: 0, slingshotEvent: null, // { planet } set for one step when it fires
  };

  function resetShip() {
    state.x = 70; state.z = 55; state.vx = 0; state.vz = 0; state.heading = -0.6;
    state.fuel = config.fuelMax; state.oxygen = config.oxygenMax;
    state.thrusting = false; state.braking = false; state.mining = false;
    state.speed = 0; state.slingshotEvent = null;
    for (const b of bodies) b.slingReady = true;
  }

  function step(input, dt) {
    state.slingshotEvent = null;
    const wantThrust = input.isHeld('thrust') && state.fuel > 0;
    const wantBrake = input.isHeld('brake') && state.fuel > 0;
    if (input.isHeld('left')) state.heading -= config.turnRate * dt;
    if (input.isHeld('right')) state.heading += config.turnRate * dt;

    const fx = Math.sin(state.heading);
    const fz = Math.cos(state.heading);
    if (wantThrust) {
      state.vx += fx * config.thrustAccel * dt;
      state.vz += fz * config.thrustAccel * dt;
      state.fuel = Math.max(0, state.fuel - config.fuelBurnThrust * dt);
    }
    if (wantBrake) {
      const sp = Math.hypot(state.vx, state.vz);
      if (sp > 0.5) {
        state.vx -= (state.vx / sp) * config.brakeAccel * dt;
        state.vz -= (state.vz / sp) * config.brakeAccel * dt;
      }
      state.fuel = Math.max(0, state.fuel - config.fuelBurnBrake * dt);
    }
    state.thrusting = wantThrust;
    state.braking = wantBrake;

    // Gravity from every visible planet, plus the slingshot inside its ring.
    for (const b of bodies) {
      if (b.hidden) continue;
      const dx = b.x - state.x;
      const dz = b.z - state.z;
      const d = Math.hypot(dx, dz);
      if (d < b.gravityRadius && d > b.radius * 0.9) {
        const a = b.mass / (d * d);
        state.vx += (dx / d) * a * dt;
        state.vz += (dz / d) * a * dt;
      }
      if (d < b.slingRadius) {
        const sp = Math.hypot(state.vx, state.vz);
        if (b.slingReady && sp > config.slingMinSpeed) {
          state.vx = state.vx * config.slingBoostMul + (state.vx / sp) * config.slingBoostAdd;
          state.vz = state.vz * config.slingBoostMul + (state.vz / sp) * config.slingBoostAdd;
          const boosted = Math.hypot(state.vx, state.vz);
          if (boosted > config.slingMaxSpeed) {
            state.vx *= config.slingMaxSpeed / boosted;
            state.vz *= config.slingMaxSpeed / boosted;
          }
          b.slingReady = false;
          state.slingshotEvent = { planet: b.name };
        }
      } else if (d > b.slingRadius * 2.5) {
        b.slingReady = true;
      }
    }

    // Soft drag caps the speed; hard clamp keeps the numbers sane.
    const drag = Math.max(0, 1 - config.softDrag * dt);
    state.vx *= drag; state.vz *= drag;
    const sp = Math.hypot(state.vx, state.vz);
    if (sp > config.slingMaxSpeed) {
      state.vx *= config.slingMaxSpeed / sp;
      state.vz *= config.slingMaxSpeed / sp;
    }
    state.x += state.vx * dt;
    state.z += state.vz * dt;
    state.speed = Math.hypot(state.vx, state.vz);

    // Oxygen always ticks down while flying.
    state.oxygen = Math.max(0, state.oxygen - config.oxygenDrain * dt);
    if (state.mining) state.fuel = Math.max(0, state.fuel - config.fuelBurnMine * dt);
  }

  function nearestBody() {
    let best = null; let bestD = Infinity;
    for (const b of bodies) {
      if (b.hidden) continue;
      const d = Math.hypot(b.x - state.x, b.z - state.z);
      if (d < bestD) { bestD = d; best = b; }
    }
    return { body: best, dist: bestD };
  }

  function stationDistance() {
    return Math.hypot(station.x - state.x, station.z - state.z);
  }

  function isDocked() {
    return stationDistance() < config.dockRadius && state.speed < config.dockMaxSpeed;
  }

  return {
    state, bodies, station, resetShip, step, nearestBody, stationDistance, isDocked,
    revealHidden(id) {
      const b = bodies.find((x) => x.id === id);
      if (b) b.hidden = false;
    },
    isHidden(id) {
      const b = bodies.find((x) => x.id === id);
      return b ? b.hidden : true;
    },
  };
}
