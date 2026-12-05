import * as THREE from 'three';
import {
  createSkyDome,
  createOceanShader,
  createSandTextures,
  createBallSkinTexture,
  createStadiumFlags
} from './env-effects.js';
import { createVfxManager } from './vfx-manager.js';

export const COURT_W = 8.4;
export const COURT_L = 16.0;
export const HALF_W = COURT_W / 2;
export const HALF_L = COURT_L / 2;
export const NET_HEIGHT = 2.45;
export const BALL_RADIUS = 0.34;

export function createScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5bc0f8);
  scene.fog = new THREE.Fog(0x5bc0f8, 36, 90);

  const camera = new THREE.PerspectiveCamera(
    54,
    window.innerWidth / window.innerHeight,
    0.1,
    140
  );
  camera.position.set(0, 6.2, 13.8);
  camera.lookAt(0, 1.5, -1.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  let particlesEnabled = true;
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(maxPixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  container.appendChild(renderer.domElement);

  const skyDome = createSkyDome();
  scene.add(skyDome.mesh);

  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xfde68a, 0.9);
  scene.add(hemiLight);

  const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
  sun.position.set(12, 22, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 55;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const { outerSandTex, courtSandTex } = createSandTextures();

  // Sand ground (stops cleanly at z = -18 shoreline so ocean waves never poke through)
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 86),
    new THREE.MeshStandardMaterial({ map: outerSandTex, roughness: 0.95 })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0, 25);
  sand.receiveShadow = true;
  scene.add(sand);

  // Animated Ocean backdrop
  const oceanShader = createOceanShader();
  scene.add(oceanShader.mesh);

  // Court surface
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_W, COURT_L),
    new THREE.MeshStandardMaterial({ map: courtSandTex, roughness: 0.9 })
  );
  court.rotation.x = -Math.PI / 2;
  court.position.y = 0.01;
  court.receiveShadow = true;
  scene.add(court);

  // Court boundary lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const addLine = (w, l, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), lineMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    scene.add(m);
  };
  const lw = 0.12;
  addLine(COURT_W + lw, lw, 0, HALF_L);
  addLine(COURT_W + lw, lw, 0, -HALF_L);
  addLine(lw, COURT_L, -HALF_W, 0);
  addLine(lw, COURT_L, HALF_W, 0);
  addLine(COURT_W, 0.08, 0, 0);

  // Net posts & referee stand
  const netGroup = new THREE.Group();
  netGroup.name = 'Volleyball net';
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
  [-HALF_W - 0.35, HALF_W + 0.35].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, NET_HEIGHT + 0.25, 12), postMat);
    post.position.set(px, (NET_HEIGHT + 0.25) / 2, 0);
    post.castShadow = true;
    netGroup.add(post);
  });

  // Real Volleyball Referee Stand & 3D Referee
  const refChair = new THREE.Group();
  const standMetalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.35 });
  const standPadMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });

  // 4 upright legs
  [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.48, 8), standMetalMat);
    leg.position.set(lx, 0.74, lz);
    leg.castShadow = true;
    refChair.add(leg);
  });
  // Ladder rungs on back (-X side)
  [0.32, 0.68, 1.04, 1.38].forEach((ry) => {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.64, 8), standMetalMat);
    rung.rotation.x = Math.PI / 2;
    rung.position.set(-0.32, ry, 0);
    refChair.add(rung);
  });
  // Standing platform
  const platform = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.74), standPadMat);
  platform.position.y = 1.48;
  platform.castShadow = true;
  platform.receiveShadow = true;
  refChair.add(platform);
  // Waist safety rail (3 sides, open on back ladder)
  const railPosts = [[0.34, -0.34], [0.34, 0.34], [-0.34, -0.34], [-0.34, 0.34]];
  railPosts.forEach(([rx, rz]) => {
    const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 8), standMetalMat);
    pMesh.position.set(rx, 1.84, rz);
    refChair.add(pMesh);
  });
  const frontRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 8), standPadMat);
  frontRail.rotation.x = Math.PI / 2;
  frontRail.position.set(0.34, 2.2, 0);
  refChair.add(frontRail);
  [-0.34, 0.34].forEach((rz) => {
    const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.68, 8), standMetalMat);
    sideRail.rotation.z = Math.PI / 2;
    sideRail.position.set(0, 2.2, rz);
    refChair.add(sideRail);
  });

  // 3D Referee standing on platform facing +X (toward court)
  const refRoot = new THREE.Group();
  refRoot.position.set(0, 1.525, 0);
  refRoot.rotation.y = Math.PI / 2;

  const refSkin = new THREE.MeshStandardMaterial({ color: 0xd99b72, roughness: 0.72 });
  const refShirt = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const refNavy = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
  const refShoe = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const refWhistleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });

  // Legs
  [-0.12, 0.12].forEach((lx) => {
    const rShort = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.24, 10), refNavy);
    rShort.position.set(lx, 0.55, 0);
    rShort.castShadow = true;
    refRoot.add(rShort);
    const rCalf = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.048, 0.36, 10), refSkin);
    rCalf.position.set(lx, 0.26, 0);
    rCalf.castShadow = true;
    refRoot.add(rCalf);
    const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.075, 0.22), refShoe);
    rShoe.position.set(lx, 0.04, 0.03);
    rShoe.castShadow = true;
    refRoot.add(rShoe);
  });
  const refPelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.16, 12), refNavy);
  refPelvis.scale.set(1.05, 1, 0.78);
  refPelvis.position.y = 0.69;
  refRoot.add(refPelvis);

  // Torso (white polo + navy collar + whistle lanyard)
  const refTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.19, 0.56, 14), refShirt);
  refTorso.scale.set(1.06, 1, 0.74);
  refTorso.position.y = 1.04;
  refTorso.castShadow = true;
  refRoot.add(refTorso);

  const refCollar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 8, 14), refNavy);
  refCollar.rotation.x = Math.PI / 2;
  refCollar.position.y = 1.32;
  refRoot.add(refCollar);

  const refNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 10), refSkin);
  refNeck.position.y = 1.36;
  refRoot.add(refNeck);

  const lanyard = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.01, 6, 16, Math.PI * 1.15), refNavy);
  lanyard.rotation.set(Math.PI * 0.32, 0, Math.PI * 0.92);
  lanyard.position.set(0, 1.24, 0.11);
  refRoot.add(lanyard);
  const whistle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.045, 8), refWhistleMat);
  whistle.rotation.z = Math.PI / 2;
  whistle.position.set(0, 1.13, 0.175);
  refRoot.add(whistle);

  // Referee Head + Cap
  const refHeadGroup = new THREE.Group();
  refHeadGroup.position.y = 1.54;
  refRoot.add(refHeadGroup);

  const refHead = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), refSkin);
  refHead.scale.set(0.92, 1.08, 0.95);
  refHead.castShadow = true;
  refHeadGroup.add(refHead);

  const refEyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
  [-0.055, 0.055].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), refEyeMat);
    eye.position.set(ex, 0.01, 0.16);
    refHeadGroup.add(eye);
  });

  const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.184, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), refNavy);
  capCrown.position.y = 0.035;
  refHeadGroup.add(capCrown);
  const capVisor = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.018, 12, 1, false, -Math.PI * 0.38, Math.PI * 0.76), refNavy);
  capVisor.position.set(0, 0.04, 0.085);
  refHeadGroup.add(capVisor);

  // Articulated Referee Arms
  const makeRefArm = (sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.27, 1.27, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.14, 10), refShirt);
    sleeve.position.y = -0.06;
    shoulder.add(sleeve);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.050, 0.19, 10), refSkin);
    upper.position.y = -0.21;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.31;
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.22, 10), refSkin);
    forearm.position.y = -0.11;
    elbow.add(forearm);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.07, 0.03), refSkin);
    hand.position.y = -0.24;
    elbow.add(hand);

    refRoot.add(shoulder);
    return { shoulder, elbow };
  };
  const refLeftArm = makeRefArm(-1);
  const refRightArm = makeRefArm(1);

  refChair.add(refRoot);
  refChair.position.set(-HALF_W - 1.05, 0, 0);
  scene.add(refChair);

  const referee = {
    root: refRoot,
    headGroup: refHeadGroup,
    leftArm: refLeftArm,
    rightArm: refRightArm
  };

  // Net mesh
  const netCanvas = document.createElement('canvas');
  netCanvas.width = 64;
  netCanvas.height = 64;
  const nctx = netCanvas.getContext('2d');
  nctx.strokeStyle = 'rgba(255,255,255,0.85)';
  nctx.lineWidth = 4;
  for (let i = 0; i <= 64; i += 16) {
    nctx.beginPath(); nctx.moveTo(i, 0); nctx.lineTo(i, 64); nctx.stroke();
    nctx.beginPath(); nctx.moveTo(0, i); nctx.lineTo(64, i); nctx.stroke();
  }
  const netTex = new THREE.CanvasTexture(netCanvas);
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.wrapT = THREE.RepeatWrapping;
  netTex.repeat.set(22, 3);

  const netGeo = new THREE.PlaneGeometry(COURT_W + 0.6, 1.05, 24, 6);
  const netBasePos = netGeo.attributes.position.array.slice();
  const netBody = new THREE.Mesh(
    netGeo,
    new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide })
  );
  netBody.position.set(0, NET_HEIGHT - 0.55, 0);
  netGroup.add(netBody);

  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(COURT_W + 0.7, 0.09, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
  );
  tape.position.set(0, NET_HEIGHT - 0.03, 0);
  tape.castShadow = true;
  netGroup.add(tape);

  const antMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  [-HALF_W, HALF_W].forEach((ax) => {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8), antMat);
    ant.position.set(ax, NET_HEIGHT + 0.35, 0);
    netGroup.add(ant);
  });
  scene.add(netGroup);

  // Side bleachers + instanced crowd spectators (2 draw calls total!)
  const spectators = [];
  const specColors = [0x38bdf8, 0xf97316, 0xfacc15, 0xec4899, 0x22c55e, 0xffffff];
  const specBodyGeo = new THREE.BoxGeometry(0.36, 0.42, 0.28);
  const specHeadGeo = new THREE.SphereGeometry(0.14, 10, 10);
  const specBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const specHeadMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.7 });

  const addBleacher = (x, dirSign) => {
    const g = new THREE.Group();
    const colors = [0x0ea5e9, 0xf97316, 0xeab308];
    for (let row = 0; row < 3; row++) {
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.45, 13.5),
        new THREE.MeshStandardMaterial({ color: colors[row], roughness: 0.7 })
      );
      const bx = dirSign * row * 0.95;
      const by = 0.22 + row * 0.45;
      bench.position.set(bx, by, 0);
      bench.castShadow = true;
      bench.receiveShadow = true;
      g.add(bench);

      // Collect spectator slots along each row
      for (let z = -5.6; z <= 5.6; z += 1.4) {
        if (Math.random() < 0.22) continue;
        const baseY = by + 0.22;
        spectators.push({
          x: x + bx,
          baseY,
          curY: baseY,
          z,
          phase: Math.random() * Math.PI * 2,
          color: new THREE.Color(specColors[Math.floor(Math.random() * specColors.length)])
        });
      }
    }
    g.position.set(x, 0, 0);
    scene.add(g);
  };
  addBleacher(-8.5, -1);
  addBleacher(8.5, 1);

  const specShirtInst = new THREE.InstancedMesh(specBodyGeo, specBodyMat, Math.max(1, spectators.length));
  const specHeadInst = new THREE.InstancedMesh(specHeadGeo, specHeadMat, Math.max(1, spectators.length));
  const _specMat4 = new THREE.Matrix4();
  const _specPos = new THREE.Vector3();
  const _specQuat = new THREE.Quaternion();
  const _specScale = new THREE.Vector3(1, 1, 1);
  spectators.forEach((s, i) => {
    _specPos.set(s.x, s.baseY + 0.21, s.z);
    _specMat4.compose(_specPos, _specQuat, _specScale);
    specShirtInst.setMatrixAt(i, _specMat4);
    specShirtInst.setColorAt(i, s.color);
    _specPos.set(s.x, s.baseY + 0.54, s.z);
    _specMat4.compose(_specPos, _specQuat, _specScale);
    specHeadInst.setMatrixAt(i, _specMat4);
  });
  specShirtInst.instanceMatrix.needsUpdate = true;
  if (specShirtInst.instanceColor) specShirtInst.instanceColor.needsUpdate = true;
  specHeadInst.instanceMatrix.needsUpdate = true;
  scene.add(specShirtInst, specHeadInst);

  // Team corner flags
  const { setMatchFlags, updateFlags } = createStadiumFlags(scene);
  const vfx = createVfxManager(scene);

  // Palm trees
  const palms = [];
  const addPalm = (x, z, scale = 1) => {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 4.5 * scale, 8),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 })
    );
    trunk.position.y = 2.25 * scale;
    trunk.castShadow = true;
    group.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.65 * scale, 2.3 * scale, 5), leafMat);
      leaf.position.set(Math.cos(angle) * 0.9 * scale, 4.5 * scale, Math.sin(angle) * 0.9 * scale);
      leaf.rotation.z = -Math.PI / 2.6;
      leaf.rotation.y = -angle;
      leaf.castShadow = true;
      group.add(leaf);
    }
    group.position.set(x, 0, z);
    scene.add(group);
    palms.push({ group, phase: x * 0.4 + z * 0.25 });
  };
  addPalm(-9.5, -11.5, 1.15);
  addPalm(9.5, -11.5, 1.2);
  addPalm(-11.5, 8.5, 1.0);
  addPalm(11.5, 8.5, 1.05);

  // Volleyball with switchable skins
  let ballTex = createBallSkinTexture('classic');
  const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.42, metalness: 0.05 });
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 24, 24),
    ballMat
  );
  ballMesh.castShadow = true;
  scene.add(ballMesh);

  const setBallSkin = (skinId = 'classic') => {
    const nextTex = createBallSkinTexture(skinId);
    ballMat.map = nextTex;
    ballMat.needsUpdate = true;
    ballTex?.dispose();
    ballTex = nextTex;
  };

  // Ground landing target ring
  const targetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.44, 28),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.y = 0.03;
  scene.add(targetRing);

  // Exact predicted landing spot ring
  const landingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.26, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  landingRing.rotation.x = -Math.PI / 2;
  landingRing.position.y = 0.035;
  landingRing.visible = false;
  scene.add(landingRing);

  // Spike trail pool
  const trail = [];
  const trailGeo = new THREE.SphereGeometry(0.18, 10, 10);
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(
      trailGeo,
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0 })
    );
    m.visible = false;
    scene.add(m);
    trail.push({ mesh: m, life: 0 });
  }

  // Sand particle pool
  const sandPool = [];
  const sandPGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const sandPMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(sandPGeo, sandPMat.clone());
    m.visible = false;
    scene.add(m);
    sandPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
  }

  const spawnSand = (x, y, z, count = 8) => {
    let spawned = 0;
    for (const p of sandPool) {
      if (p.life <= 0) {
        p.life = 0.35 + Math.random() * 0.25;
        p.mesh.position.set(x + (Math.random() - 0.5) * 0.3, Math.max(0.06, y), z + (Math.random() - 0.5) * 0.3);
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 2.4;
        p.vx = Math.cos(angle) * spd;
        p.vz = Math.sin(angle) * spd;
        p.vy = 2.0 + Math.random() * 2.4;
        p.mesh.visible = true;
        spawned += 1;
        if (spawned >= count) break;
      }
    }
  };

  // Stadium floodlight towers (active at night)
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfef08a,
    emissiveIntensity: 0
  });
  const nightLights = [];
  [[-7.8, -9.2], [7.8, -9.2], [-7.8, 9.2], [7.8, 9.2]].forEach(([tx, tz]) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8), towerMat);
    pole.position.set(tx, 3.8, tz);
    pole.castShadow = true;
    scene.add(pole);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.4), lampBulbMat);
    head.position.set(tx, 7.65, tz);
    head.lookAt(0, 0, 0);
    scene.add(head);

    const pLight = new THREE.PointLight(0xfffbeb, 0, 28, 1.4);
    pLight.position.set(tx * 0.85, 7.2, tz * 0.85);
    scene.add(pLight);
    nightLights.push(pLight);
  });

  // Stadium LED Scoreboard behind far baseline
  const ledCanvas = document.createElement('canvas');
  ledCanvas.width = 512;
  ledCanvas.height = 160;
  const ledCtx = ledCanvas.getContext('2d');
  const ledTex = new THREE.CanvasTexture(ledCanvas);
  const ledBoard = new THREE.Group();
  const ledFrame = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 2.2, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.4 })
  );
  ledBoard.add(ledFrame);
  const ledScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.9),
    new THREE.MeshBasicMaterial({ map: ledTex })
  );
  ledScreen.position.z = 0.14;
  ledBoard.add(ledScreen);
  [-2.4, 2.4].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8), towerMat);
    leg.position.set(lx, -1.8, 0);
    ledBoard.add(leg);
  });
  ledBoard.position.set(0, 2.8, -12.2);
  scene.add(ledBoard);

  const updateLedBoard = (pCode = 'ARG', pScore = 0, cCode = 'BRA', cScore = 0, banner = 'VÓLEY 3D') => {
    ledCtx.fillStyle = '#071118';
    ledCtx.fillRect(0, 0, 512, 160);
    ledCtx.strokeStyle = '#38bdf8';
    ledCtx.lineWidth = 4;
    ledCtx.strokeRect(4, 4, 504, 152);

    ledCtx.fillStyle = '#facc15';
    ledCtx.font = 'bold 20px sans-serif';
    ledCtx.textAlign = 'center';
    ledCtx.fillText(banner.toUpperCase(), 256, 32);

    ledCtx.fillStyle = '#38bdf8';
    ledCtx.font = 'bold 34px sans-serif';
    ledCtx.fillText(pCode, 110, 82);
    ledCtx.fillStyle = '#fb923c';
    ledCtx.fillText(cCode, 402, 82);

    ledCtx.fillStyle = '#ffffff';
    ledCtx.font = 'bold 58px sans-serif';
    ledCtx.fillText(`${pScore}  -  ${cScore}`, 256, 122);
    ledTex.needsUpdate = true;
  };
  updateLedBoard();

  // Confetti particle pool
  const confettiPool = [];
  const confettiGeo = new THREE.PlaneGeometry(0.16, 0.1);
  for (let i = 0; i < 60; i += 1) {
    const m = new THREE.Mesh(
      confettiGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    m.visible = false;
    scene.add(m);
    confettiPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, rot: 0, life: 0 });
  }

  const spawnConfetti = (colorA = 0x38bdf8, colorB = 0xfacc15) => {
    confettiPool.forEach((c, idx) => {
      c.life = 2.4 + Math.random() * 1.4;
      c.mesh.position.set((Math.random() - 0.5) * 9, 4.5 + Math.random() * 3, (Math.random() - 0.5) * 8);
      c.vx = (Math.random() - 0.5) * 2.6;
      c.vz = (Math.random() - 0.5) * 2.6;
      c.vy = -1.2 - Math.random() * 1.5;
      c.rot = (Math.random() - 0.5) * 10;
      c.mesh.material.color.setHex(idx % 3 === 0 ? 0xffffff : (idx % 2 === 0 ? colorA : colorB));
      c.mesh.visible = true;
    });
  };

  let netShake = 0;
  let netHitX = 0;
  const triggerNetHit = (strength = 1, hitX = 0) => {
    netShake = Math.min(1.5, Math.max(netShake, strength));
    netHitX = THREE.MathUtils.clamp(hitX, -HALF_W, HALF_W);
  };

  const setTimeOfDay = (preset = 'day') => {
    const cfg = preset === 'night'
      ? { sky: 0x0b172a, fog: 0x0b172a, hemiSky: 0x38bdf8, hemiGround: 0x1e293b, hemiInt: 0.55, sunColor: 0xcbd5e1, sunInt: 0.55, lampInt: 18, bulbEmissive: 1.6 }
      : preset === 'sunset'
        ? { sky: 0xf97316, fog: 0xfb923c, hemiSky: 0xfdba74, hemiGround: 0x7c2d12, hemiInt: 0.85, sunColor: 0xfdba74, sunInt: 1.25, lampInt: 4, bulbEmissive: 0.4 }
        : { sky: 0x5bc0f8, fog: 0x5bc0f8, hemiSky: 0xe0f2fe, hemiGround: 0xfde68a, hemiInt: 0.9, sunColor: 0xfffbeb, sunInt: 1.45, lampInt: 0, bulbEmissive: 0 };

    scene.background.setHex(cfg.sky);
    scene.fog.color.setHex(cfg.fog);
    hemiLight.color.setHex(cfg.hemiSky);
    hemiLight.groundColor.setHex(cfg.hemiGround);
    hemiLight.intensity = cfg.hemiInt;
    sun.color.setHex(cfg.sunColor);
    sun.intensity = cfg.sunInt;
    lampBulbMat.emissiveIntensity = cfg.bulbEmissive;
    nightLights.forEach((l) => { l.intensity = cfg.lampInt; });
    skyDome.setPreset(preset);
    oceanShader.setPreset(preset);
  };

  const updateParticles = (dt, cheerActive, windVal = 1) => {
    const timeSec = performance.now() * 0.001;
    skyDome.uniforms.uTime.value = timeSec;
    oceanShader.uniforms.uTime.value = timeSec;
    updateFlags(timeSec, windVal);
    vfx.update(dt, camera);

    if (netShake > 0.004) {
      netShake = Math.max(0, netShake - dt * 4.2);
      const wave = Math.sin(timeSec * 46) * 0.14 * netShake;
      netGroup.position.z = wave * 0.25;
      const posAttr = netGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i += 1) {
        const vx = netBasePos[i * 3];
        const vy = netBasePos[i * 3 + 1];
        const dx = Math.abs(vx - netHitX);
        const falloff = Math.exp(-dx * 0.65) * (0.4 + 0.6 * (1 - Math.abs(vy) / 0.55));
        posAttr.array[i * 3 + 2] = wave * falloff;
      }
      posAttr.needsUpdate = true;
    } else if (netGroup.position.z !== 0) {
      netGroup.position.z = 0;
      const posAttr = netGeo.attributes.position;
      posAttr.array.set(netBasePos);
      posAttr.needsUpdate = true;
    }
    for (const p of sandPool) {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 12 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.material.opacity = Math.max(0, p.life * 2);
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    for (const c of confettiPool) {
      if (c.life > 0) {
        c.life -= dt;
        c.mesh.position.x += (c.vx + Math.sin(performance.now() * 0.005 + c.rot) * 0.8) * dt;
        c.mesh.position.y = Math.max(0.05, c.mesh.position.y + c.vy * dt);
        c.mesh.position.z += c.vz * dt;
        c.mesh.rotation.x += c.rot * dt;
        c.mesh.rotation.y += c.rot * 0.7 * dt;
        if (c.life <= 0 || c.mesh.position.y <= 0.06) c.mesh.visible = false;
      }
    }

    const now = performance.now() * 0.008;
    let crowdDirty = false;
    for (let i = 0; i < spectators.length; i += 1) {
      const s = spectators[i];
      const targetY = cheerActive ? s.baseY + Math.abs(Math.sin(now + s.phase)) * 0.28 : s.baseY;
      if (Math.abs(s.curY - targetY) > 0.002) {
        s.curY = cheerActive ? targetY : THREE.MathUtils.lerp(s.curY, targetY, dt * 8);
        _specPos.set(s.x, s.curY + 0.21, s.z);
        _specMat4.compose(_specPos, _specQuat, _specScale);
        specShirtInst.setMatrixAt(i, _specMat4);
        _specPos.set(s.x, s.curY + 0.54, s.z);
        _specMat4.compose(_specPos, _specQuat, _specScale);
        specHeadInst.setMatrixAt(i, _specMat4);
        crowdDirty = true;
      }
    }
    if (crowdDirty) {
      specShirtInst.instanceMatrix.needsUpdate = true;
      specHeadInst.instanceMatrix.needsUpdate = true;
    }
    const breeze = performance.now() * 0.0014;
    for (const palm of palms) {
      palm.group.rotation.z = Math.sin(breeze + palm.phase) * 0.03;
      palm.group.rotation.x = Math.cos(breeze * 0.8 + palm.phase) * 0.02;
    }
  };

  const setGraphicsQuality = (level = 'high') => {
    const mode = level === 'low' || level === 'medium' ? level : 'high';
    const dpr = window.devicePixelRatio || 1;
    if (mode === 'low') {
      maxPixelRatio = 1;
      particlesEnabled = false;
      vfx.setEnabled(false);
      renderer.shadowMap.enabled = false;
      sun.castShadow = false;
      sandPool.forEach((p) => { p.life = 0; p.mesh.visible = false; });
      confettiPool.forEach((c) => { c.life = 0; c.mesh.visible = false; });
    } else if (mode === 'medium') {
      maxPixelRatio = Math.min(dpr, 1.35);
      particlesEnabled = true;
      vfx.setEnabled(true);
      renderer.shadowMap.enabled = true;
      sun.castShadow = true;
      if (sun.shadow.mapSize.width !== 1024) {
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    } else {
      maxPixelRatio = Math.min(dpr, 2);
      particlesEnabled = true;
      vfx.setEnabled(true);
      renderer.shadowMap.enabled = true;
      sun.castShadow = true;
      if (sun.shadow.mapSize.width !== 2048) {
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    }
    renderer.setPixelRatio(maxPixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  const updateViewportCamera = () => {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.aspect = aspect;
    camera.userData.baseFov = aspect < 0.85 ? 64 : aspect < 1.15 ? 58 : 54;
    camera.userData.isPortrait = aspect < 0.95;
    camera.fov = camera.userData.baseFov;
    camera.updateProjectionMatrix();
  };
  updateViewportCamera();

  const onResize = () => {
    updateViewportCamera();
    renderer.setPixelRatio(maxPixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  return {
    scene, camera, renderer, ballMesh, targetRing, landingRing,
    trail, netGroup, referee,
    spawnSand: (...args) => { if (particlesEnabled) spawnSand(...args); },
    updateParticles,
    triggerNetHit, setTimeOfDay, setGraphicsQuality,
    setMatchFlags, setBallSkin,
    triggerImpact: vfx.triggerImpact,
    triggerLandingMark: vfx.triggerLandingMark,
    updateLedBoard,
    spawnConfetti: (...args) => { if (particlesEnabled) spawnConfetti(...args); }
  };
}

export const PLAYER_APPEARANCE_PROFILES = [
  { height: 1.00, skinTone: 0xc98860, hairColor: 0x2b201a, hairStyle: 'short', wristbands: 'left', headband: false, kneepads: true, sunglasses: false },
  { height: 1.09, skinTone: 0x86543c, hairColor: 0x1e1613, hairStyle: 'curly', wristbands: 'both', headband: true, kneepads: true, sunglasses: false },
  { height: 0.95, skinTone: 0xf0c9a2, hairColor: 0x73513a, hairStyle: 'swept', wristbands: 'none', headband: false, kneepads: false, sunglasses: true },
  { height: 1.04, skinTone: 0x59392c, hairColor: 0x171312, hairStyle: 'afro', wristbands: 'right', headband: true, kneepads: true, sunglasses: false }
];

export function createPlayerMesh(scene, jerseyColor, accentColor, numberStr = '1', appearance = {}) {
  const profile = { ...PLAYER_APPEARANCE_PROFILES[0], ...appearance };
  const root = new THREE.Group();
  root.scale.set(0.92, profile.height * 0.92, 0.92);
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: profile.skinTone, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: profile.hairColor, roughness: 0.88 });
  const shortMat = new THREE.MeshStandardMaterial({ color: 0x17232a, roughness: 0.82 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.58 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.55 });
  const bandMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.65 });
  const jerseyMat = new THREE.MeshStandardMaterial({ color: jerseyColor, roughness: 0.68 });

  // Jersey number texture
  const numberCanvas = document.createElement('canvas');
  numberCanvas.width = 128;
  numberCanvas.height = 128;
  const nctx = numberCanvas.getContext('2d');
  nctx.clearRect(0, 0, 128, 128);
  nctx.fillStyle = '#fffdf5';
  nctx.strokeStyle = '#0f172a';
  nctx.lineWidth = 10;
  nctx.font = 'bold 82px sans-serif';
  nctx.textAlign = 'center';
  nctx.textBaseline = 'middle';
  nctx.strokeText(numberStr, 64, 66);
  nctx.fillText(numberStr, 64, 66);
  const numberMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(numberCanvas),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  // Pelvis / Shorts waist (stays on body so upper torso can twist & bend independently)
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.245, 0.20, 14), shortMat);
  pelvis.scale.set(1.04, 1, 0.76);
  pelvis.position.y = 0.71;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Upper torso pivot at waist (y = 0.72) for independent spine twist, lean, and windup
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.72;
  body.add(torsoGroup);

  // Sculpted athletic torso via LatheGeometry
  const torsoProfile = [
    new THREE.Vector2(0.01, 0.00),
    new THREE.Vector2(0.22, 0.02),
    new THREE.Vector2(0.20, 0.16),
    new THREE.Vector2(0.23, 0.34),
    new THREE.Vector2(0.275, 0.54),
    new THREE.Vector2(0.265, 0.68),
    new THREE.Vector2(0.14, 0.74),
    new THREE.Vector2(0.01, 0.75)
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 16);
  torsoGeo.scale(1.06, 1.0, 0.72);
  const torsoMesh = new THREE.Mesh(torsoGeo, jerseyMat);
  torsoMesh.position.y = 0.06;
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Chest accent stripe
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.266, 0.252, 0.085, 16),
    bandMat
  );
  stripe.scale.set(1.07, 1, 0.73);
  stripe.position.y = 0.56;
  torsoGroup.add(stripe);

  // Front & back jersey numbers
  [-1, 1].forEach((facing) => {
    const numPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.34), numberMat);
    numPlane.position.set(0, 0.40, facing * 0.205);
    numPlane.rotation.y = facing < 0 ? Math.PI : 0;
    torsoGroup.add(numPlane);
  });

  // Neck + Collar
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.14, 12), skinMat);
  neck.position.y = 0.84;
  neck.castShadow = true;
  torsoGroup.add(neck);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 8, 16), bandMat);
  collar.position.y = 0.80;
  collar.rotation.x = Math.PI / 2;
  torsoGroup.add(collar);

  // Head & expressive face
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.06;
  torsoGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.205, 18, 14), skinMat);
  cranium.scale.set(0.92, 1.10, 0.94);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Jawline
  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.105, 0.11, 12), skinMat);
  jaw.scale.set(0.92, 1, 0.9);
  jaw.position.set(0, -0.13, 0.02);
  headGroup.add(jaw);

  // Ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    ear.scale.set(0.6, 1.15, 0.8);
    ear.position.set(side * 0.19, -0.01, -0.01);
    headGroup.add(ear);
  });

  // Eyes, brows, nose
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 });
  [-1, 1].forEach((side) => {
    const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeWhiteMat);
    eyeW.scale.set(1, 0.85, 0.6);
    eyeW.position.set(side * 0.068, 0.005, 0.175);
    headGroup.add(eyeW);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), pupilMat);
    pupil.position.set(side * 0.068, 0.005, 0.19);
    headGroup.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.016, 0.018), hairMat);
    brow.position.set(side * 0.068, 0.045, 0.184);
    brow.rotation.z = side * -0.08;
    headGroup.add(brow);
  });

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.055, 6), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, -0.032, 0.198);
  headGroup.add(nose);

  // Optional sport sunglasses
  if (profile.sunglasses) {
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.65 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.018, 0.02), bandMat);
    frame.position.set(0, 0.025, 0.195);
    headGroup.add(frame);
    [-1, 1].forEach((side) => {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.052, 0.024), glassMat);
      lens.position.set(side * 0.066, 0.008, 0.195);
      headGroup.add(lens);
    });
  }

  // Stylized hair
  if (profile.hairStyle === 'afro') {
    const afro = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), hairMat);
    afro.scale.set(1.06, 0.82, 1.02);
    afro.position.set(0, 0.11, -0.02);
    afro.castShadow = true;
    headGroup.add(afro);
  } else if (profile.hairStyle === 'curly') {
    const baseHair = new THREE.Mesh(new THREE.SphereGeometry(0.212, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    baseHair.position.set(0, 0.04, -0.01);
    headGroup.add(baseHair);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const curl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.068, 0), hairMat);
      curl.position.set(Math.cos(angle) * 0.125, 0.16 + (i % 2) * 0.03, Math.sin(angle) * 0.115 - 0.01);
      curl.castShadow = true;
      headGroup.add(curl);
    }
  } else if (profile.hairStyle === 'swept') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.214, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    cap.position.set(0, 0.045, -0.01);
    cap.castShadow = true;
    headGroup.add(cap);
    const quiff = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.21, 8), hairMat);
    quiff.rotation.z = -0.35;
    quiff.rotation.x = 0.25;
    quiff.position.set(0.04, 0.20, 0.07);
    quiff.castShadow = true;
    headGroup.add(quiff);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.212, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    cap.position.set(0, 0.038, -0.015);
    cap.castShadow = true;
    headGroup.add(cap);
  }

  if (profile.headband) {
    const headband = new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.022, 8, 20), bandMat);
    headband.rotation.x = Math.PI / 2;
    headband.position.set(0, 0.068, 0);
    headGroup.add(headband);
  }

  // Arms with shoulder caps, sleeves, tapered muscles & hands
  const makeArm = (sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.325, 0.69, 0);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 10), jerseyMat);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.16, 10), jerseyMat);
    sleeve.position.y = -0.08;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const sleeveTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 10), bandMat);
    sleeveTrim.position.y = -0.155;
    shoulder.add(sleeveTrim);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.23, 10), skinMat);
    upperArm.position.y = -0.265;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.385;
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 8), skinMat);
    elbow.add(elbowJoint);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.044, 0.26, 10), skinMat);
    forearm.position.y = -0.135;
    forearm.castShadow = true;
    elbow.add(forearm);

    const wearsBand = profile.wristbands === 'both' ||
      (profile.wristbands === 'left' && sideSign < 0) ||
      (profile.wristbands === 'right' && sideSign > 0);
    if (wearsBand) {
      const wristband = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.050, 0.055, 10), bandMat);
      wristband.position.y = -0.235;
      elbow.add(wristband);
    }

    // Articulated stylized hand (palm + thumb + fingers)
    const hand = new THREE.Group();
    hand.position.y = -0.285;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.082, 0.036), skinMat);
    palm.castShadow = true;
    hand.add(palm);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.055, 0.028), skinMat);
    fingers.position.y = -0.058;
    hand.add(fingers);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.044, 0.024), skinMat);
    thumb.position.set(-sideSign * 0.042, -0.012, 0.012);
    thumb.rotation.z = sideSign * 0.35;
    hand.add(thumb);
    elbow.add(hand);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, wrist: hand };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Legs with shorts, kneepads, sculpted calves, socks & sneakers
  const makeLeg = (sideSign) => {
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.145, 0.67, 0);

    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.105, 0.24, 12), shortMat);
    shortLeg.position.y = -0.11;
    shortLeg.castShadow = true;
    hip.add(shortLeg);

    const shortStripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.22, 0.04), bandMat);
    shortStripe.position.set(sideSign * 0.105, -0.11, 0);
    hip.add(shortStripe);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.076, 0.16, 10), skinMat);
    thigh.position.y = -0.27;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.35;
    hip.add(knee);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.074, 8, 8), skinMat);
    knee.add(kneeJoint);

    if (profile.kneepads) {
      const kneepad = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.082, 0.105, 10), bandMat);
      kneepad.position.set(0, -0.01, 0.01);
      kneepad.castShadow = true;
      knee.add(kneepad);
    }

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.056, 0.24, 10), skinMat);
    calf.position.y = -0.125;
    calf.castShadow = true;
    knee.add(calf);

    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.058, 0.12, 10), soleMat);
    sock.position.y = -0.23;
    knee.add(sock);

    const sockTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.022, 10), bandMat);
    sockTrim.position.y = -0.185;
    knee.add(sockTrim);

    // Stylized sneaker (sole + upper + toe cap)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.305, 0.032);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.042, 0.27), soleMat);
    sole.position.y = -0.022;
    sole.castShadow = true;
    shoeGroup.add(sole);

    const upperShoe = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.068, 0.23), shoeMat);
    upperShoe.position.set(0, 0.024, -0.01);
    upperShoe.castShadow = true;
    shoeGroup.add(upperShoe);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), soleMat);
    toeCap.scale.set(0.95, 0.55, 1.15);
    toeCap.position.set(0, 0.005, 0.095);
    shoeGroup.add(toeCap);

    knee.add(shoeGroup);

    body.add(hip);
    return { hip, knee, ankle: shoeGroup };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const activeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide })
  );
  activeRing.rotation.x = -Math.PI / 2;
  activeRing.position.y = 0.03;
  activeRing.visible = false;
  root.add(activeRing);

  const nameCanvas = document.createElement('canvas');
  nameCanvas.width = 256;
  nameCanvas.height = 64;
  const nameCtx = nameCanvas.getContext('2d');
  const nameTex = new THREE.CanvasTexture(nameCanvas);
  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false }));
  nameSprite.position.set(0, 2.38, 0);
  nameSprite.scale.set(1.5, 0.38, 1);
  nameSprite.visible = false;
  root.add(nameSprite);

  const setNameTag = (text, borderColor = '#38bdf8') => {
    if (!text) {
      nameSprite.visible = false;
      return;
    }
    nameCtx.clearRect(0, 0, 256, 64);
    nameCtx.fillStyle = 'rgba(7, 17, 24, 0.86)';
    nameCtx.strokeStyle = borderColor;
    nameCtx.lineWidth = 4;
    nameCtx.beginPath();
    nameCtx.roundRect(12, 8, 232, 48, 14);
    nameCtx.fill();
    nameCtx.stroke();
    nameCtx.fillStyle = '#ffffff';
    nameCtx.font = 'bold 28px sans-serif';
    nameCtx.textAlign = 'center';
    nameCtx.textBaseline = 'middle';
    nameCtx.fillText(text.toUpperCase(), 128, 33);
    nameTex.needsUpdate = true;
    nameSprite.visible = true;
  };

  scene.add(root);

  return { root, body, torso: torsoGroup, headGroup, leftArm, rightArm, leftLeg, rightLeg, activeRing, nameSprite, setNameTag, heightScale: profile.height };
}
