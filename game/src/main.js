// main.js — boot, the one loop, the HUD, the screens and the shot stager.
// One system per module: this file only wires them together and draws the DOM.
// Screens: title → play → paused → over (win when all three missions are done,
// lose when the oxygen runs out).
//
// ?shot=start|play|end (&seed=N) stages that scene instead of running the loop,
// plays the real rules forward with an autopilot, paints it twice and sets
// window.__shotReady for a screenshot.
import { createConfig } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createPhysics } from './physics.js';
import { createWorld } from './world.js';
import { createEconomy } from './economy.js';
import { createMissions } from './missions.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;
const BEST_KEY = 'starlight-salvage-best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const screenEl = document.getElementById('screen');
const cardEl = document.getElementById('screen-card');
const bannerEl = document.getElementById('banner');
const dockEl = document.getElementById('dock');

const $ = (id) => document.getElementById(id);

function wrapPi(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function fmtClock(sec) {
  const mins = Math.floor(sec / 60);
  const hh = 6 + Math.floor(mins / 60);
  const mm = String(mins % 60).padStart(2, '0');
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; }
  catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* storage off */ }
}

function buildGame() {
  const config = createConfig();
  const physics = createPhysics(config);
  const economy = createEconomy(config, physics);
  const missions = createMissions(config, physics, economy);
  const world = createWorld(config, canvas);
  const g = {
    config, physics, economy, missions, world,
    screen: 'title', score: 0, best: readBest(), won: false,
    clockSec: 6 * 60, timeSec: 0, bannerUntil: 0, bannerText: '',
    muted: false, started: false, trailHistory: [],
    stats: { scans: 0, slings: 0, sales: 0, saleCr: 0, firstMines: 0 },
  };
  world.resize(canvas.clientWidth || 1280, canvas.clientHeight || 800);
  return g;
}

function gradeFor(g) {
  const c = g.config;
  if (g.score >= c.gradeS) return 'S';
  if (g.score >= c.gradeA) return 'A';
  if (g.score >= c.gradeB) return 'B';
  return 'C';
}

function banner(g, text) {
  g.bannerText = text;
  g.bannerUntil = g.timeSec + 2.6;
}

function makeEvents(g, audio) {
  return {
    onSlingshot(name) {
      g.score += g.config.pointsSlingshot;
      g.stats.slings += 1;
      banner(g, `SLINGSHOT OFF ${name.toUpperCase()}`);
      audio.slingshot();
    },
    onFirstMine(res) {
      g.score += g.config.pointsFirstMine;
      g.stats.firstMines += 1;
      banner(g, `FIRST ${res.toUpperCase()} ABOARD`);
      audio.blip(880);
    },
    onSale(cr) {
      g.score += cr;
      g.stats.sales += 1;
      g.stats.saleCr += cr;
      audio.coin();
    },
  };
}

function doScan(g, audio) {
  const r = g.missions.scan();
  if (!r) { banner(g, 'NOTHING IN SCAN RANGE — FLY CLOSER'); audio.failBuzz(); return; }
  if (r.already) { banner(g, `ALREADY CHARTED: ${r.name.toUpperCase()}`); return; }
  g.score += g.config.pointsScan;
  g.stats.scans += 1;
  if (r.beacon) {
    g.score += g.config.pointsBeacon;
    g.world.revealPlanet('hollow');
    const v = g.config.planets.find((p) => p.id === 'veylprime');
    g.world.beaconPulse(v.x, v.z);
    banner(g, 'THE ANCIENT BEACON');
    audio.discoveryChime();
  } else if (r.name === 'The Hollow') {
    g.score += g.config.pointsHollow;
    banner(g, 'THE HOLLOW — UNLISTED, UNCLAIMED');
    audio.discoveryChime();
  } else {
    banner(g, `CHARTED: ${r.name.toUpperCase()}`);
    audio.scanPing();
  }
}

function doTrade(g, audio) {
  const sold = g.economy.sellAll();
  const fuel = g.economy.refillFuel();
  const o2 = g.economy.refillOxygen();
  g.missions.logLine(g.config.logDocked);
  banner(g, sold > 0
    ? `SOLD ${sold} cr · FUEL +${fuel.bought} · AIR ${o2.ok ? 'FULL' : 'OK'}`
    : `FUEL +${fuel.bought} · AIR ${o2.ok ? 'FULL' : 'OK'}`);
  audio.dockClunk();
  if (sold > 0) audio.coin();
}

function stepSim(g, input, events, dt) {
  // Order matters: missions.update consumes the sale event sellAll() sets, and
  // economy.update clears it at its start — so missions must read it first.
  g.physics.step(input, dt);
  g.missions.update(dt, events);
  g.economy.update(input, dt, events);
  g.clockSec += dt;
  input.endStep();
}

// ---- HUD ----

function updateHUD(g) {
  const s = g.physics.state;
  const e = g.economy.state;
  $('fuel-fill').style.width = `${Math.max(0, s.fuel)}%`;
  $('o2-fill').style.width = `${Math.max(0, s.oxygen)}%`;
  $('fuel-num').textContent = `${Math.floor(s.fuel)}`;
  $('fuel-num').className = s.fuel < 20 ? 'low' : '';
  $('o2-num').textContent = `${Math.floor(s.oxygen)}`;
  $('o2-num').className = s.oxygen < 25 ? 'low' : '';
  $('credits').textContent = `${e.credits} cr`;
  const c = g.config;
  $('cargo').textContent = `${Math.floor(e.cargo.ferrite)} FER · ${Math.floor(e.cargo.helium)} HE3 · ${Math.floor(e.cargo.xeno)} XENO (${Math.floor(e.cargoUsed)}/${c.cargoMax})`;
  $('clock').textContent = fmtClock(g.clockSec);
  $('speed').textContent = `${Math.round(s.speed)}`;
  $('score').textContent = `${g.score}`;
  $('grade').textContent = `· ${gradeFor(g)}`;
  const { body, dist } = g.physics.nearestBody();
  const sd = g.physics.stationDistance();
  let near = '';
  if (body && dist < sd) {
    near = `NEAR: ${body.name} — ${Math.round(dist)}u · ${c.resources[g.config.planets.find((p) => p.id === body.id).resource].name} ${g.economy.priceOf(g.config.planets.find((p) => p.id === body.id).resource)} cr`;
  } else {
    near = `NEAR: Port Veyl — ${Math.round(sd)}u · TRADE · FUEL · AIR`;
  }
  $('nearest').textContent = near;
  $('mission-list').innerHTML = g.missions.missions.map((m) => (
    `<div class="m ${m.done ? 'done' : ''}">${m.done ? '✓' : '○'} ${m.name} <span class="prog">${m.progress()}</span><br><span style="color:#9fb8cc">${m.desc}</span></div>`
  )).join('');
  const lines = g.missions.log.slice(-4).reverse();
  $('log').innerHTML = lines.map((l) => `<div class="line">${l}</div>`).join('');
  bannerEl.textContent = g.timeSec < g.bannerUntil ? g.bannerText : '';
  const docked = g.screen === 'play' && g.physics.isDocked();
  dockEl.classList.toggle('hidden', !docked);
  if (docked) dockEl.textContent = 'DOCKED AT PORT VEYL — press T to sell the haul, refuel and refill air';
}

// ---- screens ----

const CONTROLS = `<p class="keys"><b>W / ↑</b> thrust &nbsp; <b>S / ↓</b> brake &nbsp; <b>A / D</b> steer<br>
<b>Q</b> scan a world &nbsp; <b>E</b> hold to mine &nbsp; <b>T</b> trade when docked<br>
<b>P</b> pause &nbsp; <b>M</b> mute &nbsp; Mouse: watch the Reach turn beneath you</p>`;

function showScreen(g, html, left) {
  screenEl.classList.remove('hidden');
  screenEl.classList.toggle('left', !!left);
  cardEl.innerHTML = html;
}
function hideScreen() { screenEl.classList.add('hidden'); }

function titleCard(g) {
  return `<h1>STARLIGHT SALVAGE</h1><h2>THE KESTREL'S LAST SURVEY</h2>
  <p>Sol 1, 06:00. The survey ship <b>Kestrel</b> clears Port Veyl with empty holds and a full tank
  of questions. Five worlds. One of them is singing on a dead frequency. Chart the Reach, turn a
  profit, and find out what is singing — before the air runs out.</p>
  <p>Slingshot off a planet's gravity for free speed. Mine ferrite, helium-3 and xenocrystal, then
  sell at Port Veyl — flood the market and the price dips, so fly a new route. The beacon on
  Veyl Prime is waiting. So is whatever it points at.</p>
  ${CONTROLS}<div class="go">PRESS ENTER TO LAUNCH</div>`;
}

function endCard(g) {
  const m = g.missions.missions;
  const grade = gradeFor(g);
  const head = g.won
    ? `<h1>SURVEY COMPLETE</h1><h2>THE REACH ANSWERS BACK</h2>`
    : `<h1>OUT OF AIR</h1><h2>THE KESTREL DRIFTS, DARK AND QUIET</h2>`;
  const story = g.won
    ? `<p>The beacon was not a warning. It was a lighthouse — and its light was addressed to the
    <b>Kestrel</b> by name. Mara Voss, cartographer of the Reach, has somewhere new to go: the Hollow,
    and whatever built the beacon before her. The survey is complete. The story is just beginning.</p>`
    : `<p>The Reach keeps its secrets — this time. The beacon is still singing out there, and the
    Hollow is still unlisted. Press ENTER and fly it again.</p>`;
  return `${head}${story}
  <div class="grade">${grade}</div>
  <p class="stats">SCORE ${g.score} &nbsp;·&nbsp; BEST ${Math.max(g.best, g.score)}<br>
  EARNED ${g.economy.state.earnedTotal} cr &nbsp;·&nbsp; MINED ${Math.floor(g.economy.state.minedTotal)} units<br>
  WORLDS CHARTED ${g.missions.scanned.size}/5 &nbsp;·&nbsp; SLINGSHOTS ${g.missions.slung.size}<br>
  ${m.map((x) => `${x.done ? '✓' : '○'} ${x.name}`).join(' &nbsp; ')}</p>
  <div class="go">PRESS ENTER TO FLY AGAIN</div>`;
}

function announce(msg) { statusEl.textContent = msg; }

function startGame(g, audio) {
  g.physics.resetShip();
  g.economy = createEconomy(g.config, g.physics);
  g.missions = createMissions(g.config, g.physics, g.economy);
  g.world.resetWorld();
  g.score = 0;
  g.clockSec = 6 * 60;
  g.bannerText = '';
  g.screen = 'play';
  hideScreen();
  audio.unlock();
  audio.startEngine();
  announce('Playing. Scan three worlds, earn 150 credits, find the beacon.');
}

function endGame(g, audio, won) {
  g.won = won;
  g.screen = 'over';
  if (g.score > g.best) { g.best = g.score; saveBest(g.best); }
  audio.stopEngine();
  if (won) audio.successJingle(); else audio.failBuzz();
  showScreen(g, endCard(g));
  announce(won
    ? `Survey complete. Score ${g.score}, grade ${gradeFor(g)}.`
    : `Out of air. Score ${g.score}, grade ${gradeFor(g)}.`);
}

// ---- live loop ----

function runGame() {
  const g = buildGame();
  const input = createInput();
  const audio = createAudio();
  const events = makeEvents(g, audio);
  let accumulator = 0;
  let last = performance.now();

  showScreen(g, titleCard(g));
  announce("Starlight Salvage. Press Enter to launch.");

  function handleActions() {
    if (input.consumeGesture()) audio.unlock();
    if (input.pressed('mute')) {
      g.muted = audio.setMuted(!audio.isMuted());
      banner(g, g.muted ? 'SOUND OFF' : 'SOUND ON');
    }
    if (g.screen === 'title' || g.screen === 'over') {
      if (input.pressed('confirm')) { audio.uiClick(); startGame(g, audio); }
      return;
    }
    if (g.screen === 'paused') {
      if (input.pressed('pause') || input.pressed('confirm')) {
        g.screen = 'play'; hideScreen(); announce('Playing.');
      }
      return;
    }
    if (input.pressed('pause')) {
      g.screen = 'paused'; audio.stopEngine();
      showScreen(g, `<h1>PAUSED</h1><h2>THE KESTREL HOLDS POSITION</h2><div class="go">PRESS P OR ENTER TO RESUME</div>`);
      announce('Paused.');
      return;
    }
    if (input.pressed('scan')) doScan(g, audio);
    if (input.pressed('trade') && g.physics.isDocked()) doTrade(g, audio);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = g.config.dt;
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (g.screen === 'play') {
      while (accumulator >= dt) {
        stepSim(g, input, events, dt);
        accumulator -= dt;
        if (g.missions.allDone()) { endGame(g, audio, true); break; }
        if (g.physics.state.oxygen <= 0) { endGame(g, audio, false); break; }
      }
      audio.setThrottle(g.physics.state.thrusting ? 1 : 0.12);
    } else {
      accumulator = 0;
    }
    g.timeSec = now / 1000;
    g.world.render(g.physics.state, g.economy.state.miningTarget, g.timeSec);
    updateHUD(g);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && g.screen === 'play') {
      g.screen = 'paused'; audio.stopEngine();
      showScreen(g, `<h1>PAUSED</h1><h2>THE KESTREL HOLDS POSITION</h2><div class="go">PRESS P OR ENTER TO RESUME</div>`);
    }
  });
  window.addEventListener('resize', () => g.world.resize(canvas.clientWidth, canvas.clientHeight));
  requestAnimationFrame(frame);
}

// ---- shot autopilot ----
// Flies the real rules forward: steer + thrust toward the objective, brake on
// approach, scan in range, hold E to mine, dock and trade at Port Veyl.

function makePilotInput() {
  const held = new Set();
  return {
    held,
    isHeld(a) { return held.has(a); },
    pressed() { return false; },
    endStep() {},
  };
}

function runPilot(g, events, plan, maxSeconds) {
  const input = makePilotInput();
  const dt = g.config.dt;
  const steps = Math.floor(maxSeconds / dt);
  let objIdx = 0;
  let mineLeft = 0;
  let objTime = 0;
  let dockInserted = false;
  let scannedTarget = null;

  const targetPos = (obj) => {
    if (obj.kind === 'dock') return { x: g.config.station.x, z: g.config.station.z };
    const p = g.config.planets.find((x) => x.id === obj.id);
    return { x: p.x, z: p.z, radius: p.radius };
  };

  for (let i = 0; i < steps; i++) {
    if (objIdx >= plan.length) break;
    if (g.missions.allDone()) break;
    const obj = plan[objIdx];
    const s = g.physics.state;
    const tp = targetPos(obj);
    const dx = tp.x - s.x;
    const dz = tp.z - s.z;
    const dist = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, dz);
    const diff = wrapPi(desired - s.heading);
    objTime += dt;
    input.held.clear();

    // Low fuel: divert to Port Veyl once per episode.
    if (s.fuel < 25 && obj.kind !== 'dock' && !dockInserted) {
      plan.splice(objIdx, 0, { kind: 'dock' });
      dockInserted = true;
      continue;
    }
    if (obj.kind === 'dock' && g.physics.isDocked()) {
      doTrade(g, { dockClunk() {}, coin() {} });
      dockInserted = false;
      objIdx += 1; objTime = 0;
      continue;
    }
    if (obj.kind === 'scan') {
      const p = g.config.planets.find((x) => x.id === obj.id);
      if (dist <= p.radius * g.config.scanRadiusMul * 0.85 && scannedTarget !== obj.id) {
        scannedTarget = obj.id;
        doScan(g, { scanPing() {}, failBuzz() {}, discoveryChime() {} });
        objIdx += 1; objTime = 0;
        continue;
      }
    }
    if (obj.kind === 'mine') {
      const p = g.config.planets.find((x) => x.id === obj.id);
      if (dist < p.radius + g.config.mineRadiusPad) {
        input.held.add('mine');
        if (g.economy.state.miningTarget) mineLeft -= dt;
        if (mineLeft <= 0 && g.economy.state.miningTarget) { objIdx += 1; objTime = 0; continue; }
      } else if (mineLeft <= 0) {
        mineLeft = obj.seconds;
      }
    }
    if (obj.kind === 'mine' && mineLeft <= 0) mineLeft = obj.seconds;

    // Steering: turn toward the target, thrust when aligned, brake on approach.
    const brakeDist = obj.kind === 'dock' ? 150 : 180;
    const brakeSpeed = obj.kind === 'dock' ? 12 : 40;
    if (diff > 0.06) input.held.add('right');
    else if (diff < -0.06) input.held.add('left');
    if (dist < brakeDist && s.speed > brakeSpeed) input.held.add('brake');
    else if (Math.abs(diff) < 0.6 && s.speed < 140) input.held.add('thrust');
    // Hold position while mining: nudge back toward the rock if drifting out.
    if (obj.kind === 'mine' && input.held.has('mine') && dist > tp.radius + 15) {
      input.held.add('thrust');
    }
    // Give up on an objective that makes no progress (never hang the shot).
    if (objTime > 90) { objIdx += 1; objTime = 0; mineLeft = 0; }

    stepSim(g, input, events, dt);
    g.timeSec += dt;
    // Record the flight path for the trail (render only paints twice in shots).
    if (i % 6 === 0) {
      g.trailHistory.push({ x: s.x, z: s.z });
      if (g.trailHistory.length > 70) g.trailHistory.shift();
    }
  }
}

function stageShot(name) {
  const g = buildGame();
  const audio = createAudio();
  const events = makeEvents(g, audio);
  if (name === 'play') {
    g.screen = 'play';
    hideScreen();
    runPilot(g, events, [
      { kind: 'scan', id: 'cinder' },
      { kind: 'mine', id: 'cinder', seconds: 3 },
      { kind: 'scan', id: 'thale' },
      { kind: 'mine', id: 'thale', seconds: 6 },
    ], 60);
    // Hold the drill on Thale for the frame, so the beam is in the picture.
    const input = makePilotInput();
    input.held.add('mine');
    for (let i = 0; i < 40; i++) stepSim(g, input, events, g.config.dt);
    g.world.setTrail(g.trailHistory);
  } else if (name === 'end') {
    runPilot(g, events, [
      { kind: 'scan', id: 'cinder' },
      { kind: 'mine', id: 'cinder', seconds: 4 },
      { kind: 'scan', id: 'thale' },
      { kind: 'mine', id: 'thale', seconds: 4 },
      { kind: 'dock' },
      { kind: 'scan', id: 'mire' },
      { kind: 'mine', id: 'mire', seconds: 4 },
      { kind: 'dock' },
      { kind: 'scan', id: 'veylprime' },
      { kind: 'scan', id: 'hollow' },
    ], 600);
    // Flush: the last scan lands before a step runs, and the mission flags
    // only refresh inside a step — run a few so allDone() reads true.
    const flush = makePilotInput();
    for (let i = 0; i < 10; i++) stepSim(g, flush, events, g.config.dt);
    g.won = g.missions.allDone();
    g.screen = 'over';
    if (g.score > g.best) { g.best = g.score; saveBest(g.best); }
    g.world.setTrail(g.trailHistory);
    showScreen(g, endCard(g));
  } else {
    // Title: the Kestrel at rest between Port Veyl and Cinder, nose toward the
    // rust-red world — station, ship and a planet all in one frame.
    g.screen = 'title';
    g.physics.state.x = 60; g.physics.state.z = -40;
    g.physics.state.heading = 2.05;
    showScreen(g, titleCard(g));
  }
  g.timeSec = 2.0;
  g.world.render(g.physics.state, g.economy.state.miningTarget, g.timeSec);
  updateHUD(g);
  let painted = 0;
  function paint() {
    g.timeSec += 0.05;
    g.world.render(g.physics.state, g.economy.state.miningTarget, g.timeSec);
    updateHUD(g);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotDebug = {
        shot: name, screen: g.screen, won: g.won, score: g.score,
        grade: gradeFor(g), fuel: Math.round(g.physics.state.fuel),
        oxygen: Math.round(g.physics.state.oxygen),
        credits: g.economy.state.credits,
        earned: g.economy.state.earnedTotal,
        cargo: g.economy.state.cargo,
        scanned: [...g.missions.scanned], slung: [...g.missions.slung],
        missionsDone: g.missions.missions.map((m) => m.done),
        logLines: g.missions.log.length,
        stats: g.stats,
        ship: { x: Math.round(g.physics.state.x), z: Math.round(g.physics.state.z) },
      };
    }
  }
  requestAnimationFrame(paint);
}

if (shot) stageShot(shot);
else runGame();
