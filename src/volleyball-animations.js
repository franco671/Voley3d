import * as THREE from 'three';

const DEG = Math.PI / 180;

const TRACKED_BONES = [
  'Pelvis', 'Spine01', 'Spine02', 'Chest', 'Neck', 'Head',
  'LeftClavicle', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand',
  'RightClavicle', 'RightUpperArm', 'RightLowerArm', 'RightHand',
  'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToes',
  'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToes'
];

/**
 * Captures each bone's character-space rest position/quaternion and inverse parent world quaternion
 * so animations can be authored in intuitive character-space Euler degrees:
 *   +X = character left, +Y = up, +Z = forward (facing net)
 */
export function captureRestPose(root) {
  root.updateMatrixWorld(true);
  const rest = new Map();
  const invRootWorld = root.matrixWorld.clone().invert();
  const rootWorldQuat = new THREE.Quaternion().setFromRotationMatrix(root.matrixWorld);
  const invRootQuat = rootWorldQuat.clone().invert();

  root.traverse((node) => {
    if (!node.isBone && node.name !== 'Pelvis') return;
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const parentWorldQuat = new THREE.Quaternion();

    node.getWorldPosition(worldPos);
    worldPos.applyMatrix4(invRootWorld);

    node.getWorldQuaternion(worldQuat);
    worldQuat.premultiply(invRootQuat);

    if (node.parent) {
      node.parent.getWorldQuaternion(parentWorldQuat);
      parentWorldQuat.premultiply(invRootQuat);
    }

    rest.set(node.name, {
      node,
      localPos: node.position.clone(),
      worldPos,
      worldQuat,
      parentWorldQuat
    });
  });
  return rest;
}

function buildPoseQuaternions(rest, poseDeg, boneList) {
  const worldDeltas = new Map();
  const localQuats = new Map();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  for (const [name, info] of rest.entries()) {
    const deg = poseDeg[name];
    const delta = new THREE.Quaternion();
    if (deg) {
      euler.set((deg[0] || 0) * DEG, (deg[1] || 0) * DEG, (deg[2] || 0) * DEG, 'YXZ');
      delta.setFromEuler(euler);
    }

    const parentName = info.node.parent?.name;
    const parentDelta = parentName && worldDeltas.get(parentName)
      ? worldDeltas.get(parentName)
      : new THREE.Quaternion();

    worldDeltas.set(name, delta);

    if (boneList.includes(name)) {
      const desiredWorld = delta.clone().multiply(info.worldQuat);
      const parentWorldNew = parentDelta.clone().multiply(info.parentWorldQuat);
      const localQuat = parentWorldNew.invert().multiply(desiredWorld).normalize();
      localQuats.set(name, localQuat);
    }
  }

  return localQuats;
}

/**
 * Centripetal-like Catmull-Rom scalar interpolation across four control points (p0, p1, p2, p3).
 */
function catmullRomScalar(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/**
 * Smooth Squad-like cubic quaternion spline via Squad/double-slerp on tangent quaternions.
 * Ensures shortest-path hemisphere alignment across p0..p3 so splines never flip.
 */
function alignQuat(q, ref) {
  return q.dot(ref) < 0 ? new THREE.Quaternion(-q.x, -q.y, -q.z, -q.w) : q.clone();
}

function catmullRomQuat(q0Raw, q1Raw, q2Raw, q3Raw, t) {
  const q1 = q1Raw.clone();
  const q0 = alignQuat(q0Raw, q1);
  const q2 = alignQuat(q2Raw, q1);
  const q3 = alignQuat(q3Raw, q2);

  // Squad-inspired tangent blend: slerp midpoint of (q0->q2) bias + slerp(q1, q2, t)
  const s = t * t * (3 - 2 * t);
  const base = q1.clone().slerp(q2, s);
  const arcA = q0.clone().slerp(q2, 0.5 + 0.5 * t);
  const arcB = q1.clone().slerp(q3, 0.5 * t);
  const chord = arcA.slerp(arcB, t);
  // Subtle curvature weight (0.28) keeps poses crisp without overshooting joints
  return base.slerp(chord, 0.28 * Math.sin(Math.PI * t)).normalize();
}

function createClipFromPoses(name, rest, keyframes, { substeps = 4, loop = false } = {}) {
  const extraBones = keyframes.flatMap((kf) => Object.keys(kf.bones || {}));
  const boneList = Array.from(new Set([...TRACKED_BONES, ...extraBones])).filter((b) => rest.has(b));

  const poses = keyframes.map((kf) => ({
    time: kf.time,
    pelvisOffset: kf.pelvisOffset || [0, 0, 0],
    quats: buildPoseQuaternions(rest, kf.bones || {}, boneList)
  }));

  const count = poses.length;
  const times = [];
  const pelvisPosValues = [];
  const quatValues = new Map(boneList.map((b) => [b, []]));
  const pelvisRestPos = rest.get('Pelvis')?.localPos || new THREE.Vector3();

  const getIndex = (idx) => {
    if (loop) {
      const span = count - 1;
      return ((idx % span) + span) % span;
    }
    return Math.max(0, Math.min(count - 1, idx));
  };

  for (let i = 0; i < count; i += 1) {
    const hasNext = i + 1 < count;
    const steps = hasNext ? substeps : 1;
    const p0 = poses[getIndex(i - 1)];
    const p1 = poses[i];
    const p2 = poses[hasNext ? i + 1 : i];
    const p3 = poses[getIndex(i + 2)];

    for (let s = 0; s < steps; s += 1) {
      if (hasNext && s === 0 && i > 0) continue;
      const t = hasNext ? s / steps : 0;
      const time = hasNext ? THREE.MathUtils.lerp(p1.time, p2.time, t) : p1.time;
      times.push(time);

      if (hasNext) {
        const ox = catmullRomScalar(p0.pelvisOffset[0], p1.pelvisOffset[0], p2.pelvisOffset[0], p3.pelvisOffset[0], t);
        const oy = catmullRomScalar(p0.pelvisOffset[1], p1.pelvisOffset[1], p2.pelvisOffset[1], p3.pelvisOffset[1], t);
        const oz = catmullRomScalar(p0.pelvisOffset[2], p1.pelvisOffset[2], p2.pelvisOffset[2], p3.pelvisOffset[2], t);
        pelvisPosValues.push(pelvisRestPos.x + ox, pelvisRestPos.y + oy, pelvisRestPos.z + oz);
      } else {
        pelvisPosValues.push(
          pelvisRestPos.x + p1.pelvisOffset[0],
          pelvisRestPos.y + p1.pelvisOffset[1],
          pelvisRestPos.z + p1.pelvisOffset[2]
        );
      }

      for (const boneName of boneList) {
        const q = hasNext
          ? catmullRomQuat(
              p0.quats.get(boneName),
              p1.quats.get(boneName),
              p2.quats.get(boneName),
              p3.quats.get(boneName),
              t
            )
          : p1.quats.get(boneName).clone();
        quatValues.get(boneName).push(q.x, q.y, q.z, q.w);
      }
    }
  }

  const tracks = [new THREE.VectorKeyframeTrack('Pelvis.position', times, pelvisPosValues)];
  for (const boneName of boneList) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, quatValues.get(boneName)));
  }

  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

/**
 * Generates the complete fluid volleyball animation suite for the 52-bone GLB rig,
 * replacing stiff prototype clips with cohesive, grounded, full-body athletic motion.
 */
export function buildVolleyballAnimations(riggedRoot) {
  const rest = captureRestPose(riggedRoot);
  if (!rest.has('Pelvis') || !rest.has('RightUpperArm')) return [];

  // Shared athletic ready base so transitions between Idle / Ready / Actions feel unified
  const athleticIdleA = {
    Pelvis: [6, 3, 0],
    Spine01: [8, 0, 0],
    Spine02: [10, 0, 0],
    Chest: [12, 0, 0],
    Neck: [-6, 0, 0],
    Head: [-8, 0, 0],
    LeftClavicle: [0, 0, 3],
    RightClavicle: [0, 0, -3],
    LeftUpperArm: [-18, -20, -56],
    LeftLowerArm: [-36, -32, -32],
    LeftHand: [-28, -28, -22],
    RightUpperArm: [-18, 20, 56],
    RightLowerArm: [-36, 32, 32],
    RightHand: [-28, 28, 22],
    LeftUpperLeg: [-22, 5, 5],
    LeftLowerLeg: [26, 5, 5],
    LeftFoot: [-4, 5, 0],
    RightUpperLeg: [-14, -5, -5],
    RightLowerLeg: [20, -5, -5],
    RightFoot: [-4, -5, 0]
  };
  const athleticIdleB = {
    ...athleticIdleA,
    Pelvis: [8, -3, 0],
    Chest: [10, 0, 0],
    LeftUpperArm: [-21, -22, -53],
    RightUpperArm: [-21, 22, 53],
    LeftUpperLeg: [-18, 5, 5],
    LeftLowerLeg: [22, 5, 5],
    RightUpperLeg: [-22, -5, -5],
    RightLowerLeg: [27, -5, -5]
  };

  const idleClip = createClipFromPoses('Voley_Idle', rest, [
    { time: 0.0, pelvisOffset: [0.008, -0.025, 0], bones: athleticIdleA },
    { time: 0.9, pelvisOffset: [-0.008, -0.036, 0.006], bones: athleticIdleB },
    { time: 1.8, pelvisOffset: [0.008, -0.025, 0], bones: athleticIdleA }
  ], { substeps: 4, loop: true });

  // Active rally defense stance (deeper crouch, hands forward)
  const readyA = {
    Pelvis: [12, 0, 0],
    Spine01: [14, 0, 0],
    Spine02: [18, 0, 0],
    Chest: [20, 0, 0],
    Neck: [-10, 0, 0],
    Head: [-16, 0, 0],
    LeftClavicle: [0, -8, 4],
    RightClavicle: [0, 8, -4],
    LeftUpperArm: [-34, -38, -48],
    LeftLowerArm: [-52, -52, -16],
    LeftHand: [-44, -48, -10],
    RightUpperArm: [-34, 38, 48],
    RightLowerArm: [-52, 52, 16],
    RightHand: [-44, 48, 10],
    LeftUpperLeg: [-36, 7, 7],
    LeftLowerLeg: [48, 7, 7],
    LeftFoot: [-10, 7, 0],
    RightUpperLeg: [-30, -7, -7],
    RightLowerLeg: [44, -7, -7],
    RightFoot: [-10, -7, 0]
  };
  const readyB = {
    ...readyA,
    Pelvis: [14, 0, 0],
    Chest: [22, 0, 0],
    LeftUpperArm: [-37, -40, -45],
    RightUpperArm: [-37, 40, 45],
    LeftUpperLeg: [-40, 7, 7],
    LeftLowerLeg: [54, 7, 7],
    RightUpperLeg: [-34, -7, -7],
    RightLowerLeg: [50, -7, -7]
  };

  const readyClip = createClipFromPoses('Voley_Ready', rest, [
    { time: 0.0, pelvisOffset: [0, -0.075, 0], bones: readyA },
    { time: 0.55, pelvisOffset: [0, -0.095, 0.01], bones: readyB },
    { time: 1.1, pelvisOffset: [0, -0.075, 0], bones: readyA }
  ], { substeps: 3, loop: true });

  // True forward sagittal sprint (0.64s cycle)
  const runLeftContact = {
    Pelvis: [12, 8, -2],
    Spine01: [14, 4, 0],
    Spine02: [16, -4, 0],
    Chest: [18, -10, 2],
    Neck: [-8, 6, 0],
    Head: [-14, 8, 0],
    LeftClavicle: [0, 8, 4],
    RightClavicle: [0, -10, -4],
    // Left arm swings back, right arm drives forward
    LeftUpperArm: [24, 24, -56],
    LeftLowerArm: [-18, 28, -42],
    RightUpperArm: [-46, 36, 46],
    RightLowerArm: [-68, 52, 10],
    // Left leg forward strike, right leg extended back
    LeftUpperLeg: [-54, 4, 4],
    LeftLowerLeg: [16, 4, 4],
    LeftFoot: [-14, 4, 0],
    RightUpperLeg: [28, -4, -4],
    RightLowerLeg: [40, -4, -4],
    RightFoot: [20, -4, 0]
  };
  const runLeftPass = {
    Pelvis: [14, 2, 3],
    Spine01: [16, 0, 2],
    Spine02: [18, -2, 0],
    Chest: [20, -4, 0],
    Neck: [-10, 2, 0],
    Head: [-14, 2, 0],
    LeftUpperArm: [-6, -12, -58],
    LeftLowerArm: [-44, -18, -32],
    RightUpperArm: [-14, 16, 56],
    RightLowerArm: [-48, 22, 32],
    // Left stance leg absorbs weight, right knee drives up/forward
    LeftUpperLeg: [-20, 4, 4],
    LeftLowerLeg: [34, 4, 4],
    LeftFoot: [-8, 4, 0],
    RightUpperLeg: [-56, -4, -4],
    RightLowerLeg: [76, -4, -4],
    RightFoot: [10, -4, 0]
  };
  const runRightContact = {
    Pelvis: [12, -8, 2],
    Spine01: [14, -4, 0],
    Spine02: [16, 4, 0],
    Chest: [18, 10, -2],
    Neck: [-8, -6, 0],
    Head: [-14, -8, 0],
    LeftClavicle: [0, -10, 4],
    RightClavicle: [0, 8, -4],
    LeftUpperArm: [-46, -36, -46],
    LeftLowerArm: [-68, -52, -10],
    RightUpperArm: [24, -24, 56],
    RightLowerArm: [-18, -28, 42],
    LeftUpperLeg: [28, 4, 4],
    LeftLowerLeg: [40, 4, 4],
    LeftFoot: [20, 4, 0],
    RightUpperLeg: [-54, -4, -4],
    RightLowerLeg: [16, -4, -4],
    RightFoot: [-14, -4, 0]
  };
  const runRightPass = {
    Pelvis: [14, -2, -3],
    Spine01: [16, 0, -2],
    Spine02: [18, 2, 0],
    Chest: [20, 4, 0],
    Neck: [-10, -2, 0],
    Head: [-14, -2, 0],
    LeftUpperArm: [-14, -16, -56],
    LeftLowerArm: [-48, -22, -32],
    RightUpperArm: [-6, 12, 58],
    RightLowerArm: [-44, 18, 32],
    LeftUpperLeg: [-56, 4, 4],
    LeftLowerLeg: [76, 4, 4],
    LeftFoot: [10, 4, 0],
    RightUpperLeg: [-20, -4, -4],
    RightLowerLeg: [34, -4, -4],
    RightFoot: [-8, -4, 0]
  };

  const runClip = createClipFromPoses('Voley_Run', rest, [
    { time: 0.0, pelvisOffset: [0, -0.02, 0.02], bones: runLeftContact },
    { time: 0.16, pelvisOffset: [0, -0.065, 0], bones: runLeftPass },
    { time: 0.32, pelvisOffset: [0, -0.02, 0.02], bones: runRightContact },
    { time: 0.48, pelvisOffset: [0, -0.065, 0], bones: runRightPass },
    { time: 0.64, pelvisOffset: [0, -0.02, 0.02], bones: runLeftContact }
  ], { substeps: 3, loop: true });

  // Lateral defensive shuffle Left (+X) & Right (-X)
  const makeStrafe = (dirSign) => {
    // dirSign = +1 (moving toward +X left), -1 (moving toward -X right)
    const leadWide = {
      Pelvis: [12, dirSign * 6, -dirSign * 6],
      Spine01: [14, 0, -dirSign * 4],
      Spine02: [18, 0, -dirSign * 3],
      Chest: [20, -dirSign * 6, -dirSign * 2],
      Neck: [-10, 0, dirSign * 4],
      Head: [-14, 0, dirSign * 4],
      LeftUpperArm: [-30, -34, -42],
      LeftLowerArm: [-48, -46, -16],
      RightUpperArm: [-30, 34, 42],
      RightLowerArm: [-48, 46, 16],
      LeftUpperLeg: [-32, 6, dirSign > 0 ? 28 : 4],
      LeftLowerLeg: [42, 6, dirSign > 0 ? 18 : 2],
      RightUpperLeg: [-32, -6, dirSign > 0 ? -4 : -28],
      RightLowerLeg: [42, -6, dirSign > 0 ? -2 : -18]
    };
    const gather = {
      ...leadWide,
      Pelvis: [10, 0, 0],
      Chest: [18, 0, 0],
      LeftUpperArm: [-34, -38, -48],
      RightUpperArm: [-34, 38, 48],
      LeftUpperLeg: [-38, 4, 6],
      LeftLowerLeg: [50, 4, 4],
      RightUpperLeg: [-38, -4, -6],
      RightLowerLeg: [50, -4, -4]
    };
    return createClipFromPoses(dirSign > 0 ? 'Voley_StrafeLeft' : 'Voley_StrafeRight', rest, [
      { time: 0.0, pelvisOffset: [dirSign * 0.02, -0.085, 0], bones: leadWide },
      { time: 0.28, pelvisOffset: [0, -0.055, 0], bones: gather },
      { time: 0.56, pelvisOffset: [dirSign * 0.02, -0.085, 0], bones: leadWide }
    ], { substeps: 3, loop: true });
  };
  const strafeLeftClip = makeStrafe(1);
  const strafeRightClip = makeStrafe(-1);

  // Backpedal (moving backward -Z while facing net/ball)
  const backA = {
    Pelvis: [8, -6, 0],
    Spine01: [10, 0, 0],
    Spine02: [12, 4, 0],
    Chest: [14, 6, 0],
    Neck: [-8, 0, 0],
    Head: [-12, 0, 0],
    LeftUpperArm: [-28, -32, -46],
    LeftLowerArm: [-46, -42, -18],
    RightUpperArm: [-28, 32, 46],
    RightLowerArm: [-46, 42, 18],
    LeftUpperLeg: [-34, 4, 4],
    LeftLowerLeg: [38, 4, 4],
    RightUpperLeg: [14, -4, -4],
    RightLowerLeg: [28, -4, -4]
  };
  const backB = {
    ...backA,
    Pelvis: [8, 6, 0],
    Spine02: [12, -4, 0],
    Chest: [14, -6, 0],
    LeftUpperLeg: [14, 4, 4],
    LeftLowerLeg: [28, 4, 4],
    RightUpperLeg: [-34, -4, -4],
    RightLowerLeg: [38, -4, -4]
  };
  const backpedalClip = createClipFromPoses('Voley_Backpedal', rest, [
    { time: 0.0, pelvisOffset: [0, -0.055, -0.01], bones: backA },
    { time: 0.32, pelvisOffset: [0, -0.055, -0.01], bones: backB },
    { time: 0.64, pelvisOffset: [0, -0.055, -0.01], bones: backA }
  ], { substeps: 3, loop: true });

  // Jump (one-shot 0.64s): quick load -> upward drive -> mid-air tuck -> landing reach
  const jumpClip = createClipFromPoses('Voley_Jump', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.08, -0.02],
      bones: {
        Pelvis: [14, 0, 0],
        Spine01: [16, 0, 0],
        Spine02: [18, 0, 0],
        Chest: [20, 0, 0],
        Neck: [-10, 0, 0],
        Head: [-18, 0, 0],
        LeftUpperArm: [18, 22, -55],
        LeftLowerArm: [-20, 26, -38],
        RightUpperArm: [18, -22, 55],
        RightLowerArm: [-20, -26, 38],
        LeftUpperLeg: [-44, 6, 6],
        LeftLowerLeg: [58, 6, 6],
        RightUpperLeg: [-44, -6, -6],
        RightLowerLeg: [58, -6, -6]
      }
    },
    {
      time: 0.16,
      pelvisOffset: [0, 0.03, 0.02],
      bones: {
        Pelvis: [-6, 0, 0],
        Spine01: [-6, 0, 0],
        Spine02: [-8, 0, 0],
        Chest: [-10, 0, 0],
        Neck: [-10, 0, 0],
        Head: [-16, 0, 0],
        LeftClavicle: [0, 0, 12],
        RightClavicle: [0, 0, -12],
        LeftUpperArm: [-24, -26, 52],
        LeftLowerArm: [-30, -24, 62],
        RightUpperArm: [-24, 26, -52],
        RightLowerArm: [-30, 24, -62],
        LeftUpperLeg: [12, 4, 4],
        LeftLowerLeg: [34, 4, 4],
        LeftFoot: [24, 4, 0],
        RightUpperLeg: [14, -4, -4],
        RightLowerLeg: [36, -4, -4],
        RightFoot: [24, -4, 0]
      }
    },
    {
      time: 0.38,
      pelvisOffset: [0, 0.04, 0.02],
      bones: {
        Pelvis: [4, 0, 0],
        Spine01: [4, 0, 0],
        Spine02: [2, 0, 0],
        Chest: [0, 0, 0],
        Neck: [-10, 0, 0],
        Head: [-14, 0, 0],
        LeftUpperArm: [-40, -40, 24],
        LeftLowerArm: [-44, -36, 34],
        RightUpperArm: [-40, 40, -24],
        RightLowerArm: [-44, 36, -34],
        LeftUpperLeg: [-18, 4, 4],
        LeftLowerLeg: [52, 4, 4],
        RightUpperLeg: [-14, -4, -4],
        RightLowerLeg: [48, -4, -4]
      }
    },
    {
      time: 0.64,
      pelvisOffset: [0, -0.06, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Forearm Pass / Bump (one-shot 0.52s): low squat, arms locked together IN FRONT (+Z)
  const receiveClip = createClipFromPoses('Voley_Receive', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.09, 0],
      bones: readyA
    },
    {
      time: 0.14,
      pelvisOffset: [0, -0.145, 0.02],
      bones: {
        Pelvis: [18, 0, 0],
        Spine01: [18, 0, 0],
        Spine02: [22, 0, 0],
        Chest: [24, 0, 0],
        Neck: [-14, 0, 0],
        Head: [-20, 0, 0],
        LeftClavicle: [0, -22, 0],
        RightClavicle: [0, 22, 0],
        // Forearm platform locked forward & angled slightly down
        LeftUpperArm: [-52, -74, -22],
        LeftLowerArm: [-52, -76, -16],
        LeftHand: [-48, -76, -12],
        RightUpperArm: [-52, 74, 22],
        RightLowerArm: [-52, 76, 16],
        RightHand: [-48, 76, 12],
        LeftUpperLeg: [-48, 8, 8],
        LeftLowerLeg: [64, 8, 8],
        LeftFoot: [-12, 8, 0],
        RightUpperLeg: [-44, -8, -8],
        RightLowerLeg: [60, -8, -8],
        RightFoot: [-12, -8, 0]
      }
    },
    {
      time: 0.28,
      pelvisOffset: [0, -0.075, 0.04],
      bones: {
        Pelvis: [12, 0, 0],
        Spine01: [12, 0, 0],
        Spine02: [14, 0, 0],
        Chest: [14, 0, 0],
        Neck: [-12, 0, 0],
        Head: [-22, 0, 0],
        LeftClavicle: [0, -22, 4],
        RightClavicle: [0, 22, -4],
        // Lift platform upward through the ball
        LeftUpperArm: [-36, -78, 8],
        LeftLowerArm: [-36, -80, 10],
        LeftHand: [-34, -80, 12],
        RightUpperArm: [-36, 78, -8],
        RightLowerArm: [-36, 80, -10],
        RightHand: [-34, 80, -12],
        LeftUpperLeg: [-30, 6, 6],
        LeftLowerLeg: [36, 6, 6],
        RightUpperLeg: [-26, -6, -6],
        RightLowerLeg: [32, -6, -6]
      }
    },
    {
      time: 0.52,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Overhead Set (one-shot 0.56s): dip -> hands overhead -> push upward -> ready
  const setClip = createClipFromPoses('Voley_Set', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.08, 0],
      bones: readyA
    },
    {
      time: 0.14,
      pelvisOffset: [0, -0.10, 0.01],
      bones: {
        Pelvis: [10, 0, 0],
        Spine01: [8, 0, 0],
        Spine02: [6, 0, 0],
        Chest: [4, 0, 0],
        Neck: [-14, 0, 0],
        Head: [-26, 0, 0],
        LeftClavicle: [0, 0, 10],
        RightClavicle: [0, 0, -10],
        LeftUpperArm: [-46, -54, 18],
        LeftLowerArm: [-18, -74, 58],
        LeftHand: [-10, -70, 50],
        RightUpperArm: [-46, 54, -18],
        RightLowerArm: [-18, 74, -58],
        RightHand: [-10, 70, -50],
        LeftUpperLeg: [-38, 6, 6],
        LeftLowerLeg: [50, 6, 6],
        RightUpperLeg: [-34, -6, -6],
        RightLowerLeg: [46, -6, -6]
      }
    },
    {
      time: 0.30,
      pelvisOffset: [0, 0.01, 0.03],
      bones: {
        Pelvis: [2, 0, 0],
        Spine01: [0, 0, 0],
        Spine02: [-2, 0, 0],
        Chest: [-4, 0, 0],
        Neck: [-16, 0, 0],
        Head: [-28, 0, 0],
        LeftClavicle: [0, 0, 14],
        RightClavicle: [0, 0, -14],
        LeftUpperArm: [-24, -46, 66],
        LeftLowerArm: [-14, -42, 74],
        LeftHand: [-12, -40, 68],
        RightUpperArm: [-24, 46, -66],
        RightLowerArm: [-14, 42, -74],
        RightHand: [-12, 40, -68],
        LeftUpperLeg: [-14, 4, 4],
        LeftLowerLeg: [16, 4, 4],
        RightUpperLeg: [-12, -4, -4],
        RightLowerLeg: [14, -4, -4]
      }
    },
    {
      time: 0.56,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Explosive Spike (one-shot 0.64s): bow-and-arrow draw -> high overhead contact -> across-body snap
  const spikeClip = createClipFromPoses('Voley_Spike', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, 0.02, 0],
      bones: {
        Pelvis: [-10, -24, 0],
        Spine01: [-14, -18, 0],
        Spine02: [-18, -14, -6],
        Chest: [-24, -22, -8],
        Neck: [-12, 10, 0],
        Head: [-20, 12, 0],
        LeftClavicle: [0, -10, 10],
        RightClavicle: [0, 12, 14],
        LeftUpperArm: [-44, -68, 28],
        LeftLowerArm: [-36, -66, 32],
        RightUpperArm: [-28, -42, -38],
        RightLowerArm: [-92, -28, -68],
        RightHand: [-78, -22, -55],
        LeftUpperLeg: [18, 4, 4],
        LeftLowerLeg: [56, 4, 4],
        RightUpperLeg: [24, -8, -4],
        RightLowerLeg: [64, -8, -4]
      }
    },
    {
      time: 0.16,
      pelvisOffset: [0, 0.04, 0.03],
      bones: {
        Pelvis: [10, 12, 0],
        Spine01: [14, 16, 2],
        Spine02: [18, 18, 4],
        Chest: [22, 20, 6],
        Neck: [-10, -10, 0],
        Head: [-16, -10, 0],
        LeftClavicle: [0, 6, -6],
        RightClavicle: [0, -8, -16],
        LeftUpperArm: [12, -22, -56],
        LeftLowerArm: [-32, -28, -34],
        RightUpperArm: [24, 14, -84],
        RightLowerArm: [28, 14, -78],
        RightHand: [44, 14, -70],
        LeftUpperLeg: [-26, 4, 4],
        LeftLowerLeg: [26, 4, 4],
        RightUpperLeg: [-16, -6, -4],
        RightLowerLeg: [34, -6, -4]
      }
    },
    {
      time: 0.36,
      pelvisOffset: [0, -0.02, 0.04],
      bones: {
        Pelvis: [14, 18, 0],
        Spine01: [18, 20, 2],
        Spine02: [22, 22, 4],
        Chest: [24, 24, 6],
        Neck: [-8, -12, 0],
        Head: [-10, -12, 0],
        LeftUpperArm: [10, -16, -58],
        LeftLowerArm: [-24, -22, -40],
        RightUpperArm: [-48, 58, 32],
        RightLowerArm: [-52, 64, 18],
        RightHand: [-46, 62, 14],
        LeftUpperLeg: [-24, 4, 4],
        LeftLowerLeg: [28, 4, 4],
        RightUpperLeg: [-18, -6, -4],
        RightLowerLeg: [30, -6, -4]
      }
    },
    {
      time: 0.64,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Net Block (one-shot 0.62s): load -> both arms thrust high over net -> absorb
  const blockClip = createClipFromPoses('Voley_Block', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.08, 0],
      bones: readyA
    },
    {
      time: 0.14,
      pelvisOffset: [0, 0.04, 0.03],
      bones: {
        Pelvis: [6, 0, 0],
        Spine01: [8, 0, 0],
        Spine02: [10, 0, 0],
        Chest: [12, 0, 0],
        Neck: [-10, 0, 0],
        Head: [-14, 0, 0],
        LeftClavicle: [0, -10, 16],
        RightClavicle: [0, 10, -16],
        LeftUpperArm: [24, -20, 74],
        LeftLowerArm: [26, -18, 76],
        LeftHand: [32, -16, 72],
        RightUpperArm: [24, 20, -74],
        RightLowerArm: [26, 18, -76],
        RightHand: [32, 16, -72],
        LeftUpperLeg: [-10, 4, 4],
        LeftLowerLeg: [22, 4, 4],
        RightUpperLeg: [-10, -4, -4],
        RightLowerLeg: [22, -4, -4]
      }
    },
    {
      time: 0.36,
      pelvisOffset: [0, 0.03, 0.04],
      bones: {
        Pelvis: [8, 0, 0],
        Spine01: [10, 0, 0],
        Spine02: [12, 0, 0],
        Chest: [14, 0, 0],
        Neck: [-10, 0, 0],
        Head: [-14, 0, 0],
        LeftClavicle: [0, -10, 14],
        RightClavicle: [0, 10, -14],
        LeftUpperArm: [28, -24, 72],
        LeftLowerArm: [30, -20, 74],
        LeftHand: [38, -18, 68],
        RightUpperArm: [28, 24, -72],
        RightLowerArm: [30, 20, -74],
        RightHand: [38, 18, -68],
        LeftUpperLeg: [-14, 4, 4],
        LeftLowerLeg: [26, 4, 4],
        RightUpperLeg: [-14, -4, -4],
        RightLowerLeg: [26, -4, -4]
      }
    },
    {
      time: 0.62,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Real beach-volleyball dive / pancake save (one-shot 0.76s)
  const diveClip = createClipFromPoses('Voley_Dive', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.10, 0.02],
      bones: readyA
    },
    {
      time: 0.16,
      pelvisOffset: [0, -0.25, 0.14],
      bones: {
        Pelvis: [58, 0, 0],
        Spine01: [62, 0, 0],
        Spine02: [66, 0, 0],
        Chest: [68, -10, 0],
        Neck: [46, 0, 0],
        Head: [28, 0, 0],
        LeftClavicle: [0, 0, 8],
        RightClavicle: [0, -12, -12],
        // Right arm stretches far forward for pancake dig, left braces beside chest
        RightUpperArm: [68, 72, -14],
        RightLowerArm: [68, 76, -10],
        RightHand: [62, 76, -6],
        LeftUpperArm: [42, -32, -46],
        LeftLowerArm: [24, -36, -24],
        LeftUpperLeg: [54, 6, 4],
        LeftLowerLeg: [74, 6, 4],
        RightUpperLeg: [62, -6, -4],
        RightLowerLeg: [78, -6, -4]
      }
    },
    {
      time: 0.42,
      pelvisOffset: [0, -0.29, 0.22],
      bones: {
        Pelvis: [66, 0, 0],
        Spine01: [68, 0, 0],
        Spine02: [70, 0, 0],
        Chest: [68, -8, 0],
        Neck: [44, 0, 0],
        Head: [22, 0, 0],
        RightUpperArm: [66, 76, -8],
        RightLowerArm: [66, 80, -6],
        RightHand: [58, 80, -2],
        LeftUpperArm: [32, -26, -50],
        LeftLowerArm: [12, -28, -28],
        LeftUpperLeg: [64, 6, 4],
        LeftLowerLeg: [82, 6, 4],
        RightUpperLeg: [72, -6, -4],
        RightLowerLeg: [84, -6, -4]
      }
    },
    {
      time: 0.76,
      pelvisOffset: [0, -0.09, 0.04],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  // Energetic Celebration (looping 1.2s): fist pump + bounce
  const celebA = {
    Pelvis: [2, -8, 0],
    Spine01: [0, -6, 0],
    Spine02: [-4, -4, 0],
    Chest: [-6, -6, 0],
    Neck: [-6, 4, 0],
    Head: [-14, 6, 0],
    LeftClavicle: [0, 0, 10],
    RightClavicle: [0, 0, -12],
    LeftUpperArm: [-28, -32, 34],
    LeftLowerArm: [-34, -22, 54],
    RightUpperArm: [-22, 26, -64],
    RightLowerArm: [-18, 24, -76],
    LeftUpperLeg: [-18, 6, 6],
    LeftLowerLeg: [24, 6, 6],
    RightUpperLeg: [-12, -6, -6],
    RightLowerLeg: [18, -6, -6]
  };
  const celebB = {
    Pelvis: [4, 8, 0],
    Spine01: [2, 6, 0],
    Spine02: [0, 4, 0],
    Chest: [-4, 6, 0],
    Neck: [-6, -4, 0],
    Head: [-10, -6, 0],
    LeftClavicle: [0, 0, 12],
    RightClavicle: [0, 0, -10],
    LeftUpperArm: [-22, -26, 64],
    LeftLowerArm: [-18, -24, 76],
    RightUpperArm: [-28, 32, -34],
    RightLowerArm: [-34, 22, -54],
    LeftUpperLeg: [-28, 6, 6],
    LeftLowerLeg: [36, 6, 6],
    RightUpperLeg: [-26, -6, -6],
    RightLowerLeg: [34, -6, -6]
  };
  const celebrateClip = createClipFromPoses('Voley_Celebrate', rest, [
    { time: 0.0, pelvisOffset: [0, -0.01, 0], bones: celebA },
    { time: 0.3, pelvisOffset: [0, -0.055, 0], bones: celebB },
    { time: 0.6, pelvisOffset: [0, 0.01, 0], bones: celebB },
    { time: 0.9, pelvisOffset: [0, -0.055, 0], bones: celebA },
    { time: 1.2, pelvisOffset: [0, -0.01, 0], bones: celebA }
  ], { substeps: 3, loop: true });

  // Serve animations (ready, toss, standing/float hit, jump serve)
  const serveReadyA = {
    Pelvis: [6, -12, 0],
    Spine01: [10, -8, 0],
    Spine02: [12, -5, 0],
    Chest: [14, 0, 0],
    Neck: [-6, 0, 0],
    Head: [-10, 4, 0],
    LeftUpperArm: [-42, -58, -58],
    LeftLowerArm: [-55, -75, -10],
    LeftHand: [-45, -70, 0],
    RightUpperArm: [-28, 35, 55],
    RightLowerArm: [-52, 65, 12],
    RightHand: [-35, 50, 0],
    LeftUpperLeg: [-28, 6, 4],
    LeftLowerLeg: [24, 6, 4],
    LeftFoot: [0, 6, 0],
    RightUpperLeg: [14, -10, -4],
    RightLowerLeg: [34, -10, -4],
    RightFoot: [10, -10, 0]
  };
  const serveReadyB = {
    ...serveReadyA,
    Pelvis: [7, -12, 0],
    Chest: [12, 0, 0],
    LeftUpperArm: [-46, -58, -55],
    LeftLowerArm: [-58, -75, -10],
    RightUpperArm: [-30, 35, 52],
    LeftUpperLeg: [-30, 6, 4],
    LeftLowerLeg: [27, 6, 4]
  };
  const serveReady = createClipFromPoses('Voley_ServeReady', rest, [
    { time: 0.0, pelvisOffset: [0, -0.04, 0], bones: serveReadyA },
    { time: 0.7, pelvisOffset: [0, -0.055, 0.01], bones: serveReadyB },
    { time: 1.4, pelvisOffset: [0, -0.04, 0], bones: serveReadyA }
  ], { substeps: 3, loop: true });

  const serveToss = createClipFromPoses('Voley_ServeToss', rest, [
    { time: 0.0, pelvisOffset: [0, -0.04, 0], bones: serveReadyA },
    {
      time: 0.14,
      pelvisOffset: [0, -0.075, -0.02],
      bones: {
        ...serveReadyA,
        Spine02: [16, -8, 0],
        Chest: [18, -10, 0],
        LeftUpperArm: [-24, -55, -65],
        LeftLowerArm: [-40, -68, -15],
        RightUpperArm: [12, -25, 60],
        RightLowerArm: [20, -35, 35],
        LeftUpperLeg: [-36, 6, 4],
        LeftLowerLeg: [36, 6, 4],
        RightUpperLeg: [18, -10, -4],
        RightLowerLeg: [42, -10, -4]
      }
    },
    {
      time: 0.38,
      pelvisOffset: [0, -0.02, 0.02],
      bones: {
        Pelvis: [-4, -22, 0],
        Spine01: [-8, -16, 0],
        Spine02: [-12, -10, -4],
        Chest: [-16, -18, -6],
        Neck: [-16, 6, 0],
        Head: [-28, 8, 0],
        LeftClavicle: [0, 0, 10],
        RightClavicle: [0, 10, 12],
        LeftUpperArm: [-52, -78, 32],
        LeftLowerArm: [-45, -75, 40],
        LeftHand: [-40, -70, 42],
        RightUpperArm: [-22, -32, -26],
        RightLowerArm: [-78, -28, -58],
        RightHand: [-65, -20, -45],
        LeftUpperLeg: [-14, 6, 4],
        LeftLowerLeg: [10, 6, 4],
        RightUpperLeg: [16, -12, -4],
        RightLowerLeg: [24, -12, -4]
      }
    },
    {
      time: 0.65,
      pelvisOffset: [0, -0.025, 0.02],
      bones: {
        Pelvis: [-4, -25, 0],
        Spine01: [-10, -18, 0],
        Spine02: [-14, -12, -5],
        Chest: [-18, -22, -8],
        Neck: [-18, 8, 0],
        Head: [-30, 10, 0],
        LeftClavicle: [0, 0, 10],
        RightClavicle: [0, 10, 12],
        LeftUpperArm: [-48, -72, 24],
        LeftLowerArm: [-42, -70, 30],
        LeftHand: [-38, -65, 32],
        RightUpperArm: [-26, -38, -32],
        RightLowerArm: [-88, -30, -64],
        RightHand: [-72, -22, -48],
        LeftUpperLeg: [-16, 6, 4],
        LeftLowerLeg: [14, 6, 4],
        RightUpperLeg: [18, -12, -4],
        RightLowerLeg: [28, -12, -4]
      }
    }
  ], { substeps: 4, loop: false });

  const serveHit = createClipFromPoses('Voley_ServeHit', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, -0.03, 0],
      bones: {
        Pelvis: [-4, -24, 0],
        Spine01: [-10, -18, 0],
        Spine02: [-14, -14, -5],
        Chest: [-18, -22, -8],
        Neck: [-16, 8, 0],
        Head: [-26, 10, 0],
        LeftUpperArm: [-42, -68, 18],
        LeftLowerArm: [-40, -68, 22],
        RightUpperArm: [-28, -38, -32],
        RightLowerArm: [-86, -28, -62],
        LeftUpperLeg: [-18, 6, 4],
        LeftLowerLeg: [16, 6, 4],
        RightUpperLeg: [18, -12, -4],
        RightLowerLeg: [26, -12, -4]
      }
    },
    {
      time: 0.16,
      pelvisOffset: [0, 0.02, 0.05],
      bones: {
        Pelvis: [4, 6, 0],
        Spine01: [6, 10, 0],
        Spine02: [8, 12, 4],
        Chest: [10, 16, 6],
        Neck: [-8, -6, 0],
        Head: [-16, -8, 0],
        RightClavicle: [0, -8, -14],
        LeftUpperArm: [-18, -28, -48],
        LeftLowerArm: [-48, -32, -25],
        RightUpperArm: [18, 8, -78],
        RightLowerArm: [24, 10, -72],
        RightHand: [32, 10, -68],
        LeftUpperLeg: [-24, 4, 4],
        LeftLowerLeg: [14, 4, 4],
        RightUpperLeg: [22, -6, -4],
        RightLowerLeg: [16, -6, -4]
      }
    },
    {
      time: 0.36,
      pelvisOffset: [0, -0.02, 0.07],
      bones: {
        Pelvis: [10, 14, 0],
        Spine01: [14, 18, 2],
        Spine02: [18, 20, 4],
        Chest: [22, 22, 6],
        Neck: [-6, -10, 0],
        Head: [-8, -12, 0],
        LeftUpperArm: [10, -18, -62],
        LeftLowerArm: [-20, -25, -45],
        RightUpperArm: [-46, 52, 28],
        RightLowerArm: [-52, 62, 18],
        RightHand: [-45, 60, 14],
        LeftUpperLeg: [-30, 4, 4],
        LeftLowerLeg: [24, 4, 4],
        RightUpperLeg: [12, -4, -4],
        RightLowerLeg: [26, -4, -4]
      }
    },
    {
      time: 0.62,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  const serveJump = createClipFromPoses('Voley_ServeJump', rest, [
    {
      time: 0.0,
      pelvisOffset: [0, 0.03, 0],
      bones: {
        Pelvis: [-12, -22, 0],
        Spine01: [-14, -16, 0],
        Spine02: [-18, -14, -6],
        Chest: [-22, -20, -8],
        Neck: [-12, 8, 0],
        Head: [-22, 10, 0],
        LeftUpperArm: [-44, -68, 22],
        LeftLowerArm: [-36, -66, 28],
        RightUpperArm: [-28, -42, -38],
        RightLowerArm: [-92, -30, -68],
        LeftUpperLeg: [18, 4, 4],
        LeftLowerLeg: [58, 4, 4],
        RightUpperLeg: [24, -8, -4],
        RightLowerLeg: [66, -8, -4]
      }
    },
    {
      time: 0.18,
      pelvisOffset: [0, 0.04, 0.03],
      bones: {
        Pelvis: [10, 10, 0],
        Spine01: [12, 14, 2],
        Spine02: [16, 16, 4],
        Chest: [20, 18, 6],
        Neck: [-10, -8, 0],
        Head: [-14, -10, 0],
        RightClavicle: [0, -8, -16],
        LeftUpperArm: [12, -22, -55],
        LeftLowerArm: [-28, -28, -32],
        RightUpperArm: [24, 12, -82],
        RightLowerArm: [28, 12, -76],
        RightHand: [40, 12, -70],
        LeftUpperLeg: [-24, 4, 4],
        LeftLowerLeg: [24, 4, 4],
        RightUpperLeg: [-14, -6, -4],
        RightLowerLeg: [32, -6, -4]
      }
    },
    {
      time: 0.40,
      pelvisOffset: [0, -0.02, 0.04],
      bones: {
        Pelvis: [12, 16, 0],
        Spine01: [16, 18, 2],
        Spine02: [20, 20, 4],
        Chest: [22, 20, 6],
        Neck: [-8, -10, 0],
        Head: [-10, -10, 0],
        LeftUpperArm: [8, -16, -58],
        LeftLowerArm: [-22, -22, -40],
        RightUpperArm: [-48, 56, 30],
        RightLowerArm: [-52, 64, 18],
        LeftUpperLeg: [-22, 4, 4],
        LeftLowerLeg: [26, 4, 4],
        RightUpperLeg: [-16, -6, -4],
        RightLowerLeg: [28, -6, -4]
      }
    },
    {
      time: 0.68,
      pelvisOffset: [0, -0.075, 0],
      bones: readyA
    }
  ], { substeps: 4, loop: false });

  return [
    idleClip,
    readyClip,
    runClip,
    strafeLeftClip,
    strafeRightClip,
    backpedalClip,
    jumpClip,
    receiveClip,
    setClip,
    spikeClip,
    blockClip,
    diveClip,
    celebrateClip,
    serveReady,
    serveToss,
    serveHit,
    serveJump
  ];
}

const _procEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _procQuat = new THREE.Quaternion();

function applyTrackedBoneDelta(rigState, boneName, rx, ry, rz) {
  const bone = rigState.bones[boneName];
  if (!bone || (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4)) return;
  _procEuler.set(rx, ry, rz, 'YXZ');
  _procQuat.setFromEuler(_procEuler);
  bone.quaternion.multiply(_procQuat).normalize();
  let inv = rigState.invDeltas[boneName];
  if (!inv) {
    inv = new THREE.Quaternion();
    rigState.invDeltas[boneName] = inv;
  }
  inv.copy(_procQuat).invert();
  rigState.appliedBones.push(boneName);
}

/**
 * Caches key skeleton bone references on a rigged visual for zero-allocation procedural layering.
 */
export function initRigProceduralState(riggedRoot) {
  const bones = {};
  const wanted = new Set(['Pelvis', 'Spine01', 'Spine02', 'Chest', 'Neck', 'Head']);
  riggedRoot.traverse((node) => {
    if (wanted.has(node.name)) bones[node.name] = node;
  });
  return {
    bones,
    invDeltas: {},
    appliedBones: [],
    lastPelvisDip: 0,
    prevVx: 0,
    prevVz: 0,
    leanX: 0,
    leanZ: 0,
    lookPitch: 0,
    lookYaw: 0,
    airPitch: 0,
    landDip: 0
  };
}

/**
 * Reverts the previous frame's procedural bone deltas before AnimationMixer.update(dt) runs,
 * preventing Three.js PropertyMixer caching from accumulating offsets across frames.
 */
export function revertProceduralRigLayer(rigState) {
  if (!rigState?.bones) return;
  for (let i = 0; i < rigState.appliedBones.length; i += 1) {
    const name = rigState.appliedBones[i];
    const bone = rigState.bones[name];
    const inv = rigState.invDeltas[name];
    if (bone && inv) {
      bone.quaternion.multiply(inv).normalize();
    }
  }
  rigState.appliedBones.length = 0;
  if (rigState.bones.Pelvis && rigState.lastPelvisDip !== 0) {
    rigState.bones.Pelvis.position.y += rigState.lastPelvisDip;
    rigState.lastPelvisDip = 0;
  }
}

/**
 * Applies smooth secondary motion on top of the AnimationMixer output each frame:
 *  - Ball-tracking head & neck orientation
 *  - Velocity & acceleration torso lean + turn banking
 *  - Airborne pitch & anatomical landing absorption
 */
export function applyProceduralRigLayer(rigState, {
  dt = 0.016,
  bodyYaw = 0,
  vx = 0,
  vz = 0,
  y = 0,
  vy = 0,
  landSquash = 0,
  ballDx = 0,
  ballDy = 0,
  ballDz = 1,
  trackBall = true
} = {}) {
  if (!rigState?.bones) return;
  const { bones } = rigState;
  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  const fastAlpha = 1 - Math.exp(-14 * safeDt);
  const smoothAlpha = 1 - Math.exp(-9 * safeDt);

  // 1. Head & Neck ball tracking (character local space: +Z forward, +X left)
  const sinY = Math.sin(bodyYaw);
  const cosY = Math.cos(bodyYaw);
  let targetPitch = 0;
  let targetYaw = 0;
  if (trackBall) {
    const horizDist = Math.max(0.6, Math.hypot(ballDx, ballDz));
    const localBallFwd = ballDx * sinY + ballDz * cosY;
    const localBallLeft = ballDx * cosY - ballDz * sinY;
    targetPitch = THREE.MathUtils.clamp(-Math.atan2(ballDy, horizDist) * 0.65, -0.52, 0.34);
    targetYaw = THREE.MathUtils.clamp(Math.atan2(localBallLeft, Math.max(0.45, Math.abs(localBallFwd))) * 0.5, -0.45, 0.45);
  }
  rigState.lookPitch = THREE.MathUtils.lerp(rigState.lookPitch, targetPitch, fastAlpha);
  rigState.lookYaw = THREE.MathUtils.lerp(rigState.lookYaw, targetYaw, fastAlpha);

  // 2. Velocity + Acceleration lean in character-local space
  const ax = (vx - rigState.prevVx) / safeDt;
  const az = (vz - rigState.prevVz) / safeDt;
  rigState.prevVx = vx;
  rigState.prevVz = vz;

  const localFwdV = vx * sinY + vz * cosY;
  const localLeftV = vx * cosY - vz * sinY;
  const localFwdA = THREE.MathUtils.clamp(ax * sinY + az * cosY, -28, 28);
  const localLeftA = THREE.MathUtils.clamp(ax * cosY - az * sinY, -28, 28);

  const targetLeanX = THREE.MathUtils.clamp(localFwdV * 0.022 + localFwdA * 0.0085, -0.18, 0.24);
  const targetLeanZ = THREE.MathUtils.clamp(-(localLeftV * 0.024 + localLeftA * 0.0075), -0.20, 0.20);
  rigState.leanX = THREE.MathUtils.lerp(rigState.leanX, targetLeanX, smoothAlpha);
  rigState.leanZ = THREE.MathUtils.lerp(rigState.leanZ, targetLeanZ, smoothAlpha);

  // 3. Airborne lift / tuck + anatomical landing compression
  const targetAir = y > 0.12 ? THREE.MathUtils.clamp(-vy * 0.018, -0.14, 0.14) : 0;
  rigState.airPitch = THREE.MathUtils.lerp(rigState.airPitch, targetAir, fastAlpha);
  const targetDip = landSquash > 0 ? Math.sin((landSquash / 0.18) * Math.PI) : 0;
  rigState.landDip = THREE.MathUtils.lerp(rigState.landDip, targetDip, fastAlpha);

  const spinePitch = rigState.leanX + rigState.airPitch + rigState.landDip * 0.14;
  const spineRoll = rigState.leanZ;

  // Distribute spine curve smoothly (lower -> upper)
  applyTrackedBoneDelta(rigState, 'Spine01', spinePitch * 0.32, 0, spineRoll * 0.35);
  applyTrackedBoneDelta(rigState, 'Spine02', spinePitch * 0.38, 0, spineRoll * 0.40);
  applyTrackedBoneDelta(rigState, 'Chest', spinePitch * 0.30, 0, spineRoll * 0.25);

  // Counter-pitch neck & head slightly against spine lean + aim at ball
  const totalPitch = rigState.lookPitch - spinePitch * 0.35;
  applyTrackedBoneDelta(rigState, 'Neck', totalPitch * 0.42, rigState.lookYaw * 0.4, -spineRoll * 0.25);
  applyTrackedBoneDelta(rigState, 'Head', totalPitch * 0.58, rigState.lookYaw * 0.6, -spineRoll * 0.2);

  // Soft anatomical pelvis dip on landing
  if (bones.Pelvis && rigState.landDip > 0.002) {
    const dip = rigState.landDip * 0.045;
    bones.Pelvis.position.y -= dip;
    rigState.lastPelvisDip = dip;
  }
}
