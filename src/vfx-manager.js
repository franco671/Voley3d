import * as THREE from 'three';

/**
 * Zero-allocation VFX manager for impact shockwaves, instanced sparks, and court landing marks.
 */
export function createVfxManager(scene) {
  const _mat4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _euler = new THREE.Euler();

  // 1. Pooled 3D impact shockwaves (outer ring + inner core flash)
  const impactPool = [];
  const ringGeo = new THREE.RingGeometry(0.28, 0.44, 24);
  const coreGeo = new THREE.SphereGeometry(0.22, 10, 8);
  for (let i = 0; i < 6; i += 1) {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const core = new THREE.Mesh(coreGeo, coreMat);
    group.add(ring, core);
    group.visible = false;
    scene.add(group);
    impactPool.push({ group, ring, core, ringMat, coreMat, life: 0, maxLife: 0.34, strength: 1 });
  }

  // 2. Pooled instanced hit sparks (1 InstancedMesh = 1 draw call!)
  const SPARK_COUNT = 36;
  const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  const sparks = Array.from({ length: SPARK_COUNT }, () => ({
    x: 0, y: -20, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.32, color: new THREE.Color(0xfacc15)
  }));
  sparks.forEach((s, i) => {
    _scale.set(0, 0, 0);
    _pos.set(0, -20, 0);
    _mat4.compose(_pos, _quat, _scale);
    sparkMesh.setMatrixAt(i, _mat4);
    sparkMesh.setColorAt(i, s.color);
  });
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  scene.add(sparkMesh);

  // 3. Pooled sand landing marks (IN = gold/cyan, OUT = red)
  const markPool = [];
  const markGeo = new THREE.RingGeometry(0.22, 0.42, 24);
  for (let i = 0; i < 8; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(markGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    markPool.push({ mesh, mat, life: 0, maxLife: 2.2 });
  }

  let enabled = true;
  let sparkCursor = 0;
  let rngState = 48271;
  const nextRand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  const setEnabled = (on) => {
    enabled = Boolean(on);
    if (!enabled) {
      impactPool.forEach((it) => { it.life = 0; it.group.visible = false; });
      sparks.forEach((s, i) => {
        s.life = 0;
        _scale.set(0, 0, 0);
        _pos.set(0, -20, 0);
        _mat4.compose(_pos, _quat, _scale);
        sparkMesh.setMatrixAt(i, _mat4);
      });
      sparkMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const triggerImpact = (x, y, z, colorHex = 0xfacc15, strength = 1, count = 10) => {
    if (!enabled) return;
    const slot = impactPool.find((it) => it.life <= 0) || impactPool[0];
    slot.life = 0.34;
    slot.maxLife = 0.34;
    slot.strength = strength;
    slot.ringMat.color.setHex(colorHex);
    slot.coreMat.color.setHex(0xffffff);
    slot.group.position.set(x, y, z);
    slot.group.visible = true;

    for (let i = 0; i < count; i += 1) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % SPARK_COUNT;
      s.life = 0.24 + nextRand() * 0.14;
      s.maxLife = s.life;
      s.x = x;
      s.y = y;
      s.z = z;
      const a = nextRand() * Math.PI * 2;
      const elev = (nextRand() - 0.35) * Math.PI * 0.85;
      const spd = (2.8 + nextRand() * 4.2) * strength;
      s.vx = Math.cos(a) * Math.cos(elev) * spd;
      s.vy = Math.sin(elev) * spd + 1.2;
      s.vz = Math.sin(a) * Math.cos(elev) * spd;
      s.color.setHex(i % 3 === 0 ? 0xffffff : colorHex);
      sparkMesh.setColorAt(sparkCursor === 0 ? SPARK_COUNT - 1 : sparkCursor - 1, s.color);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  };

  const triggerLandingMark = (x, z, isIn = true) => {
    const slot = markPool.find((m) => m.life <= 0) || markPool[0];
    slot.life = 2.2;
    slot.maxLife = 2.2;
    slot.mat.color.setHex(isIn ? 0xfacc15 : 0xef4444);
    slot.mesh.position.set(x, 0.026, z);
    slot.mesh.scale.set(0.65, 0.65, 1);
    slot.mesh.visible = true;
  };

  const update = (dt, camera) => {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    for (const it of impactPool) {
      if (it.life <= 0) continue;
      it.life = Math.max(0, it.life - safeDt);
      const t = 1 - it.life / it.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const s = (0.45 + easeOut * 1.95) * it.strength;
      it.ring.scale.set(s, s, 1);
      it.core.scale.setScalar((1 - t) * 0.95 * it.strength);
      it.ringMat.opacity = (1 - t) * 0.85;
      it.coreMat.opacity = Math.max(0, (1 - t * 2.2) * 0.9);
      if (camera) it.ring.quaternion.copy(camera.quaternion);
      if (it.life <= 0) it.group.visible = false;
    }

    let anySparkUpdated = false;
    for (let i = 0; i < SPARK_COUNT; i += 1) {
      const s = sparks[i];
      if (s.life > 0) {
        anySparkUpdated = true;
        s.life = Math.max(0, s.life - safeDt);
        s.vy -= 10.5 * safeDt;
        s.x += s.vx * safeDt;
        s.y += s.vy * safeDt;
        s.z += s.vz * safeDt;
        const t = s.life / s.maxLife;
        _pos.set(s.x, s.y, s.z);
        _euler.set(s.life * 14, s.life * 10, 0);
        _quat.setFromEuler(_euler);
        _scale.setScalar(t * 1.15);
        _mat4.compose(_pos, _quat, _scale);
        sparkMesh.setMatrixAt(i, _mat4);
      } else if (s.y > -10) {
        anySparkUpdated = true;
        s.y = -20;
        _pos.set(0, -20, 0);
        _scale.set(0, 0, 0);
        _mat4.compose(_pos, _quat, _scale);
        sparkMesh.setMatrixAt(i, _mat4);
      }
    }
    if (anySparkUpdated) sparkMesh.instanceMatrix.needsUpdate = true;

    for (const m of markPool) {
      if (m.life <= 0) continue;
      m.life = Math.max(0, m.life - safeDt);
      const t = 1 - m.life / m.maxLife;
      const expand = Math.min(1, t * 4.5);
      const s = 0.65 + expand * 0.55;
      m.mesh.scale.set(s, s, 1);
      m.mat.opacity = (1 - t) * 0.72;
      if (m.life <= 0) m.mesh.visible = false;
    }
  };

  return { triggerImpact, triggerLandingMark, update, setEnabled };
}
