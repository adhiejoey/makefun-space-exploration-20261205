// world.js — the Three.js scene: stars, nebulae, planets, station, ship,
// mining beam, slingshot trail and thrust particles. Drawing only; the sim
// lives in physics.js. All randomness is seeded, so shot mode repeats.

import * as THREE from 'three';
import { mulberry32 } from './config.js';

function makeLabelTexture(text, sub, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 72);
  g.fillStyle = 'rgba(4,10,20,0.55)';
  g.fillRect(28, 6, 200, 60);
  g.strokeStyle = color; g.lineWidth = 2; g.strokeRect(28, 6, 200, 60);
  g.fillStyle = '#ffffff'; g.font = 'bold 24px monospace'; g.textAlign = 'center';
  g.fillText(text, 128, 32);
  g.fillStyle = color; g.font = '16px monospace';
  g.fillText(sub, 128, 56);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(160,200,255,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNebulaTexture(r, g, b) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 5; i++) {
    const x = 60 + Math.random() * 136, y = 60 + Math.random() * 136, rad = 50 + Math.random() * 70;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, rad);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.20)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorld(config, canvas) {
  const rng = mulberry32(20261204);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030612);
  scene.fog = new THREE.Fog(0x030612, 900, 3000);
  const camera = new THREE.PerspectiveCamera(55, 1.6, 1, 5000);

  scene.add(new THREE.AmbientLight(0x99aacc, 1.5));
  scene.add(new THREE.HemisphereLight(0x9fc8ee, 0x201030, 0.6));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.8);
  sun.position.set(400, 600, 300);
  scene.add(sun);

  // Starfield: 1400 seeded points in a shell around the map, some high enough
  // to read in the upper frame when the camera looks down at the Reach.
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(1400 * 3);
  const starCol = new Float32Array(1400 * 3);
  for (let i = 0; i < 1400; i++) {
    const a = rng() * Math.PI * 2;
    const r = 400 + rng() * 2000;
    starPos[i * 3] = Math.cos(a) * r;
    starPos[i * 3 + 1] = -40 + rng() * 420;
    starPos[i * 3 + 2] = Math.sin(a) * r;
    const tint = 0.75 + rng() * 0.25;
    const warm = rng();
    starCol[i * 3] = tint * (warm > 0.7 ? 1 : 0.85);
    starCol[i * 3 + 1] = tint * 0.9;
    starCol[i * 3 + 2] = tint * (warm > 0.7 ? 0.85 : 1);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 3.0, vertexColors: true, sizeAttenuation: false, fog: false,
  })));

  // Nebula washes for depth.
  const nebulae = [
    { x: -500, z: -600, rgb: [90, 60, 160], s: 1100 },
    { x: 600, z: 500, rgb: [20, 90, 110], s: 1000 },
    { x: 100, z: -900, rgb: [150, 60, 40], s: 900 },
  ];
  for (const n of nebulae) {
    const mat = new THREE.MeshBasicMaterial({
      map: makeNebulaTexture(n.rgb[0], n.rgb[1], n.rgb[2]),
      transparent: true, depthWrite: false, fog: false, opacity: 0.9,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(n.s, n.s), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(n.x, -10, n.z);
    scene.add(plane);
  }

  const glowTex = makeGlowTexture();
  const planetMeshes = new Map();
  for (const p of config.planets) {
    const group = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: p.color });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(p.radius, 28, 20), mat);
    group.add(sphere);
    // A darker "terminator" cap so the sphere reads as a place, not a disc.
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(p.radius * 1.01, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }),
    );
    cap.rotation.z = 0.6;
    group.add(cap);
    if (p.ring) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(p.radius * 1.35, p.radius * 1.9, 48),
        new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
      );
      ring.rotation.x = Math.PI / 2.4;
      group.add(ring);
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: p.color, transparent: true, opacity: 0.35, depthWrite: false,
    }));
    glow.scale.set(p.radius * 4.4, p.radius * 4.4, 1);
    group.add(glow);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeLabelTexture(p.name, config.resources[p.resource].name, config.resources[p.resource].color),
      transparent: true, depthWrite: false,
    }));
    label.scale.set(76, 22, 1);
    label.position.y = p.radius + 48;
    group.add(label);
    // Gravity ring: the slingshot zone, faint cyan.
    const ringPts = [];
    const gr = p.radius * config.slingRadiusMul;
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * gr, 0, Math.sin(a) * gr));
    }
    const gline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.35 }),
    );
    group.add(gline);
    group.position.set(p.x, 0, p.z);
    group.visible = !p.hidden;
    scene.add(group);
    planetMeshes.set(p.id, group);
  }

  // Port Veyl station: hub, ring and blinking beacon.
  const stationGroup = new THREE.Group();
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(10, 10, 26, 12),
    new THREE.MeshLambertMaterial({ color: 0xd8d8e0 }),
  );
  hub.rotation.x = Math.PI / 2;
  stationGroup.add(hub);
  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(24, 3.4, 10, 36),
    new THREE.MeshLambertMaterial({ color: 0x3a7bd5 }),
  );
  ringMesh.rotation.x = Math.PI / 2;
  stationGroup.add(ringMesh);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(4, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5040 }),
  );
  beacon.position.y = 16;
  stationGroup.add(beacon);
  const stationLabel = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeLabelTexture('Port Veyl', 'TRADE · FUEL · AIR', '#7ec8ff'),
    transparent: true, depthWrite: false,
  }));
  stationLabel.scale.set(88, 25, 1);
  stationLabel.position.y = 62;
  stationGroup.add(stationLabel);
  stationGroup.position.set(config.station.x, 0, config.station.z);
  scene.add(stationGroup);

  // The beacon pulse: when Veyl Prime's beacon is found, a golden ring races
  // across the whole map — the Reach answering back. Triggered, not looped.
  const pulseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1, 72),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.visible = false;
  scene.add(pulseRing);
  let pulse = null; // { x, z, t } while the ring is expanding
  const pulseLight = new THREE.PointLight(0xffd76a, 0, 900);
  scene.add(pulseLight);

  // The ship: a low-poly survey craft, nose +Z.
  const ship = new THREE.Group();
  const hullMat = new THREE.MeshLambertMaterial({ color: 0xe8e8f0 });
  const accentMat = new THREE.MeshLambertMaterial({ color: 0xff7a2a });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(4.5, 14, 6), accentMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 10;
  ship.add(nose);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 16, 8), hullMat);
  body.rotation.x = Math.PI / 2;
  ship.add(body);
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(16, 1, 6), accentMat);
  wingL.position.set(0, 0, -4);
  ship.add(wingL);
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0x66d8ff, emissive: 0x114455 }));
  cockpit.position.set(0, 2.6, 4);
  ship.add(cockpit);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(3, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.9 }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -13;
  flame.visible = false;
  ship.add(flame);
  // A soft cyan glow under the ship so it stays findable at a glance.
  const shipGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x66d8ff, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  shipGlow.scale.set(46, 46, 1);
  shipGlow.position.y = -2;
  ship.add(shipGlow);
  scene.add(ship);

  // Mining beam: a glowing cylinder from ship to the rock, plus an impact flare.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe066, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1, 6, 1, true), beamMat);
  beam.visible = false;
  scene.add(beam);
  const beamHit = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffe066, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
  }));
  beamHit.scale.set(64, 64, 1);
  scene.add(beamHit);
  const UP = new THREE.Vector3(0, 1, 0);

  // Slingshot trail: the ship's last 70 positions as a fading cyan line.
  const TRAIL_N = 70;
  const trailPos = new Float32Array(TRAIL_N * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0x66f0ff, transparent: true, opacity: 1 }));
  trail.frustumCulled = false;
  scene.add(trail);
  let trailCount = 0;

  // Thrust exhaust: a small seeded particle pool.
  const P_N = 90;
  const pPos = new Float32Array(P_N * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
    color: 0xffc060, size: 3.2, transparent: true, opacity: 0.9, sizeAttenuation: false,
  }));
  particles.frustumCulled = false;
  scene.add(particles);
  const pool = [];
  for (let i = 0; i < P_N; i++) pool.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
  let poolCursor = 0;

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render(shipState, miningTarget, timeSec) {
    // Pose the ship.
    ship.position.set(shipState.x, 0, shipState.z);
    ship.rotation.y = shipState.heading;
    flame.visible = shipState.thrusting;
    if (shipState.thrusting) {
      const s = 0.7 + 0.5 * Math.sin(timeSec * 31);
      flame.scale.set(s, s, 0.8 + Math.random() * 0.5);
    }
    // Chase camera: pulled back and high, so the ship, the planet it works and
    // the trail behind it all fit in one frame.
    const cx = shipState.x - Math.sin(shipState.heading) * 130;
    const cz = shipState.z - Math.cos(shipState.heading) * 130;
    camera.position.set(cx, 300, cz + 170);
    camera.lookAt(shipState.x + Math.sin(shipState.heading) * 40, 0, shipState.z + Math.cos(shipState.heading) * 40);

    // Trail: record every render; shift when full.
    if (trailCount < TRAIL_N) {
      trailPos[trailCount * 3] = shipState.x;
      trailPos[trailCount * 3 + 1] = 2;
      trailPos[trailCount * 3 + 2] = shipState.z;
      trailCount++;
    } else {
      trailPos.copyWithin(0, 3);
      trailPos[(TRAIL_N - 1) * 3] = shipState.x;
      trailPos[(TRAIL_N - 1) * 3 + 1] = 2;
      trailPos[(TRAIL_N - 1) * 3 + 2] = shipState.z;
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.setDrawRange(0, trailCount);

    // Exhaust particles.
    if (shipState.thrusting) {
      for (let k = 0; k < 3; k++) {
        const p = pool[poolCursor];
        poolCursor = (poolCursor + 1) % P_N;
        p.life = 0.5;
        p.x = shipState.x - Math.sin(shipState.heading) * 12;
        p.y = 0;
        p.z = shipState.z - Math.cos(shipState.heading) * 12;
        p.vx = -Math.sin(shipState.heading) * 30 + (Math.random() - 0.5) * 12;
        p.vy = (Math.random() - 0.5) * 6;
        p.vz = -Math.cos(shipState.heading) * 30 + (Math.random() - 0.5) * 12;
      }
    }
    for (let i = 0; i < P_N; i++) {
      const p = pool[i];
      if (p.life > 0) {
        p.life -= 1 / 60;
        p.x += p.vx / 60; p.y += p.vy / 60; p.z += p.vz / 60;
        pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
      } else {
        pPos[i * 3 + 1] = -500;
      }
    }
    pGeo.attributes.position.needsUpdate = true;

    // Mining beam: ship to the rock's surface (the centre is inside the
    // sphere, so a beam to the centre would hide inside the planet).
    if (miningTarget) {
      const dx = miningTarget.x - shipState.x;
      const dz = miningTarget.z - shipState.z;
      const len = Math.hypot(dx, dz);
      const pr = config.planets.find((p) => p.id === miningTarget.id)?.radius ?? 0;
      const hx = miningTarget.x - (dx / len) * pr * 0.95;
      const hz = miningTarget.z - (dz / len) * pr * 0.95;
      const bdx = hx - shipState.x;
      const bdz = hz - shipState.z;
      const blen = Math.hypot(bdx, bdz);
      beam.position.set((shipState.x + hx) / 2, 2, (shipState.z + hz) / 2);
      beam.scale.set(1, Math.max(1, blen), 1);
      beam.quaternion.setFromUnitVectors(UP, new THREE.Vector3(bdx / blen, 0, bdz / blen));
      beamMat.opacity = 0.6 + 0.3 * Math.sin(timeSec * 18);
      beam.visible = true;
      beamHit.position.set(hx, 2, hz);
      beamHit.material.opacity = 0.55 + 0.3 * Math.sin(timeSec * 18);
    } else {
      beam.visible = false;
      beamMat.opacity = 0;
      beamHit.material.opacity = 0;
    }

    // Station beacon blinks on a fixed clock (deterministic in shot mode).
    beacon.material.color.setHex(Math.sin(timeSec * 4) > 0 ? 0xff5040 : 0x881111);
    stationGroup.rotation.y = timeSec * 0.12;

    // Beacon pulse: a golden ring outruns the map, then fades.
    if (pulse) {
      pulse.t += 1 / 60;
      const r = 30 + pulse.t * 420;
      pulseRing.scale.set(r, r, 1);
      pulseRing.material.opacity = Math.max(0, 0.85 - pulse.t * 0.28);
      pulseLight.position.set(pulse.x, 60, pulse.z);
      pulseLight.intensity = Math.max(0, 2600 - pulse.t * 900);
      if (pulse.t > 3) { pulse = null; pulseRing.visible = false; pulseLight.intensity = 0; }
    }

    renderer.render(scene, camera);
  }

  return {
    resize, render,
    // Fill the trail from a recorded flight path (shot mode: the pilot flew
    // the sim without rendering, so the trail is seeded from its history).
    setTrail(points) {
      trailCount = Math.min(points.length, TRAIL_N);
      for (let i = 0; i < trailCount; i++) {
        trailPos[i * 3] = points[i].x;
        trailPos[i * 3 + 1] = 2;
        trailPos[i * 3 + 2] = points[i].z;
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.setDrawRange(0, trailCount);
    },
    beaconPulse(x, z) {
      pulse = { x, z, t: 0 };
      pulseRing.position.set(x, 1, z);
      pulseRing.visible = true;
    },
    revealPlanet(id) {
      const g = planetMeshes.get(id);
      if (g) g.visible = true;
    },
    resetWorld() {
      // Back to the opening state: hidden worlds hidden again, trail cleared.
      for (const p of config.planets) {
        const g = planetMeshes.get(p.id);
        if (g) g.visible = !p.hidden;
      }
      pulse = null; pulseRing.visible = false; pulseLight.intensity = 0;
      trailCount = 0;
    },
    resetTrail() { trailCount = 0; },
  };
}
