import * as THREE from 'three';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function lerpJoint(joint, rx, ry, rz, alpha) {
  if (!joint) return;
  joint.rotation.x = THREE.MathUtils.lerp(joint.rotation.x, rx, alpha);
  joint.rotation.y = THREE.MathUtils.lerp(joint.rotation.y, ry, alpha);
  joint.rotation.z = THREE.MathUtils.lerp(joint.rotation.z, rz, alpha);
}

/**
 * Computes how much the pelvis drops when knees and hips bend so sneakers stay planted on the sand.
 */
function computeLegDrop(leftLeg, rightLeg) {
  const lH = leftLeg.hip.rotation.x;
  const lK = leftLeg.knee.rotation.x;
  const rH = rightLeg.hip.rotation.x;
  const rK = rightLeg.knee.rotation.x;
  const lHeight = 0.35 * Math.cos(lH) + 0.305 * Math.cos(lH + lK);
  const rHeight = 0.35 * Math.cos(rH) + 0.305 * Math.cos(rH + rK);
  const supportHeight = Math.max(lHeight, rHeight);
  return THREE.MathUtils.clamp(0.655 - supportHeight, 0, 0.28);
}

export function initModularAnimState() {
  return {
    prevVx: 0,
    prevVz: 0,
    leanX: 0,
    leanZ: 0,
    lookPitch: 0,
    lookYaw: 0,
    swingDuration: 0.32,
    lastSwingTimer: 0
  };
}

/**
 * Animates the modular player character with fluid volleyball biomechanics:
 *  - Grounded knee/hip squat (feet stay on the sand)
 *  - Directional locomotion (forward sprint, lateral shuffle, backpedal)
 *  - Independent waist/torso twist & velocity/acceleration lean
 *  - Ball-tracking head pitch & yaw
 *  - Wrist snap, ankle flex, and anatomical landing absorption
 */
export function animateModularPlayer(p, ctx) {
  const {
    dt = 0.016,
    state,
    activeServer,
    replayActive,
    lastPointWinner,
    ballX,
    ballY,
    ballZ,
    nowSec
  } = ctx;

  const v = p.visual;
  if (!p.modAnim) p.modAnim = initModularAnimState();
  const st = p.modAnim;
  const safeDt = Math.max(0.001, Math.min(0.05, dt));

  // Track the duration of whichever swing just started so progress always runs 0 -> 1 cleanly
  if (p.swingTimer > st.lastSwingTimer + 0.02) {
    st.swingDuration = Math.max(0.24, p.swingTimer);
  }
  st.lastSwingTimer = p.swingTimer;

  v.root.position.set(p.x, p.y, p.z);
  const speedMag = Math.hypot(p.vx, p.vz);
  const ballDx = ballX - p.x;
  const ballDz = ballZ - p.z;
  const ballYaw = Math.hypot(ballDx, ballDz) > 0.12
    ? Math.atan2(ballDx, ballDz)
    : (p.team === 'player' ? Math.PI : 0);

  const yawAlpha = 1 - Math.exp(-15 * safeDt);
  const poseAlpha = 1 - Math.exp(-15 * safeDt);
  const fastAlpha = 1 - Math.exp(-26 * safeDt);
  const leanAlpha = 1 - Math.exp(-10 * safeDt);

  // Active ring indicator (super spike window)
  if (v.activeRing && v.activeRing.visible) {
    const inSuperWindow = p.y > 1.25 && Math.abs(p.vy) < 3.0;
    v.activeRing.material.color.setHex(inSuperWindow ? 0xfacc15 : 0x38bdf8);
    const ringScale = inSuperWindow ? 1.28 : 1.0;
    v.activeRing.scale.setScalar(THREE.MathUtils.lerp(v.activeRing.scale.x, ringScale, 1 - Math.exp(-18 * safeDt)));
  }

  // Keep uniform body.scale = 1 (we use real knee/hip flexion for landing squash!)
  v.body.scale.set(1, 1, 1);

  if (p.landSquash > 0) {
    p.landSquash = Math.max(0, p.landSquash - safeDt);
  }
  const landBounce = p.landSquash > 0 ? Math.sin((p.landSquash / 0.18) * Math.PI) : 0;

  // Entrance wave
  if (state === 'entrance') {
    const wavePhase = nowSec * 5.2 + p.homeX;
    v.body.rotation.y = lerpAngle(v.body.rotation.y, 0, yawAlpha);
    v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, 0, poseAlpha);
    v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, Math.sin(wavePhase) * 0.04, poseAlpha);
    v.root.position.y = Math.abs(Math.sin(wavePhase * 0.5)) * 0.14;
    lerpJoint(v.torso, 0.04, Math.sin(wavePhase) * 0.14, 0, poseAlpha);
    lerpJoint(v.headGroup, -0.08, Math.sin(wavePhase * 0.7) * 0.16, 0, poseAlpha);
    lerpJoint(v.rightArm.shoulder, -2.55, 0, 0.25 + Math.sin(wavePhase * 2) * 0.25, poseAlpha);
    lerpJoint(v.rightArm.elbow, -0.45, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.wrist, 0, 0, Math.sin(wavePhase * 2) * 0.22, poseAlpha);
    lerpJoint(v.leftArm.shoulder, -0.45, 0, -0.2, poseAlpha);
    lerpJoint(v.leftArm.elbow, -0.5, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.wrist, 0, 0, 0, poseAlpha);
    lerpJoint(v.leftLeg.hip, -0.15, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.hip, -0.15, 0, 0, poseAlpha);
    lerpJoint(v.leftLeg.knee, 0.28, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.knee, 0.28, 0, 0, poseAlpha);
    lerpJoint(v.leftLeg.ankle, 0.15, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.ankle, 0.15, 0, 0, poseAlpha);
    v.body.position.y = THREE.MathUtils.lerp(v.body.position.y, -computeLegDrop(v.leftLeg, v.rightLeg), poseAlpha);
    return;
  }

  // Point celebration / reaction
  if (state === 'pointPause' && !replayActive && lastPointWinner) {
    const phase = nowSec * 6.5 + p.homeX * 1.4;
    v.body.rotation.y = lerpAngle(v.body.rotation.y, ballYaw, yawAlpha);
    if (p.team === lastPointWinner) {
      const bounce = Math.abs(Math.sin(phase)) * 0.34;
      v.root.position.y = p.y + bounce;
      const pump = Math.sin(phase * 2) * 0.26;
      v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, -0.05, poseAlpha);
      v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, Math.sin(phase) * 0.06, poseAlpha);
      lerpJoint(v.torso, -0.06, Math.sin(phase) * 0.22, 0, poseAlpha);
      lerpJoint(v.headGroup, -0.16, Math.sin(phase) * 0.12, 0, poseAlpha);
      lerpJoint(v.leftArm.shoulder, -2.55 + pump, 0, -0.35, poseAlpha);
      lerpJoint(v.rightArm.shoulder, -2.65 - pump, 0, 0.35, poseAlpha);
      lerpJoint(v.leftArm.elbow, -0.35 - Math.max(0, pump) * 0.6, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.elbow, -0.35 - Math.max(0, -pump) * 0.6, 0, 0, poseAlpha);
      lerpJoint(v.leftArm.wrist, -0.25, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.wrist, -0.25, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.hip, -0.14 - bounce * 0.35, 0, -0.05, poseAlpha);
      lerpJoint(v.rightLeg.hip, -0.14 - bounce * 0.35, 0, 0.05, poseAlpha);
      lerpJoint(v.leftLeg.knee, 0.26 + bounce * 0.65, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.knee, 0.26 + bounce * 0.65, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.ankle, bounce * 0.5, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.ankle, bounce * 0.5, 0, 0, poseAlpha);
      v.body.position.y = THREE.MathUtils.lerp(v.body.position.y, 0, poseAlpha);
    } else {
      // Losing side: hands on knees / slumped
      v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, 0.18, poseAlpha);
      v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, 0, poseAlpha);
      lerpJoint(v.torso, 0.32, 0, 0, poseAlpha);
      lerpJoint(v.headGroup, 0.24, Math.sin(nowSec * 1.8) * 0.08, 0, poseAlpha);
      lerpJoint(v.leftArm.shoulder, -0.38, 0, -0.12, poseAlpha);
      lerpJoint(v.rightArm.shoulder, -0.38, 0, 0.12, poseAlpha);
      lerpJoint(v.leftArm.elbow, -0.42, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.elbow, -0.42, 0, 0, poseAlpha);
      lerpJoint(v.leftArm.wrist, 0, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.wrist, 0, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.hip, -0.42, 0, -0.05, poseAlpha);
      lerpJoint(v.rightLeg.hip, -0.42, 0, 0.05, poseAlpha);
      lerpJoint(v.leftLeg.knee, 0.68, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.knee, 0.68, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.ankle, -0.18, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.ankle, -0.18, 0, 0, poseAlpha);
      v.body.position.y = THREE.MathUtils.lerp(v.body.position.y, -computeLegDrop(v.leftLeg, v.rightLeg), poseAlpha);
    }
    return;
  }

  // Compute smart facing yaw (blend partway toward sprint/dive direction while head stays locked on ball)
  const sinB = Math.sin(ballYaw);
  const cosB = Math.cos(ballYaw);
  const fwdDot = p.vx * sinB + p.vz * cosB;
  const leftDot = p.vx * cosB - p.vz * sinB;

  let desiredYaw = ballYaw;
  if (p.diveTimer > 0 && speedMag > 0.5) {
    desiredYaw = Math.atan2(p.vx, p.vz);
  } else if (speedMag > 1.8 && p.swingTimer <= 0 && state === 'rally') {
    const moveYaw = Math.atan2(p.vx, p.vz);
    if (fwdDot > 0.45 * speedMag) {
      desiredYaw = lerpAngle(ballYaw, moveYaw, 0.42);
    } else if (Math.abs(leftDot) > 0.45 * speedMag) {
      desiredYaw = lerpAngle(ballYaw, moveYaw, 0.14);
    }
  }
  v.body.rotation.y = lerpAngle(v.body.rotation.y, desiredYaw, yawAlpha);

  // Local velocity & acceleration for inertia lean
  const sinY = Math.sin(v.body.rotation.y);
  const cosY = Math.cos(v.body.rotation.y);
  const localFwd = p.vx * sinY + p.vz * cosY;
  const localLeft = p.vx * cosY - p.vz * sinY;
  const ax = THREE.MathUtils.clamp((p.vx - st.prevVx) / safeDt, -26, 26);
  const az = THREE.MathUtils.clamp((p.vz - st.prevVz) / safeDt, -26, 26);
  st.prevVx = p.vx;
  st.prevVz = p.vz;
  const localFwdA = ax * sinY + az * cosY;
  const localLeftA = ax * cosY - az * sinY;

  const targetLeanX = THREE.MathUtils.clamp(localFwd * 0.028 + localFwdA * 0.008, -0.18, 0.26);
  const targetLeanZ = THREE.MathUtils.clamp(-(localLeft * 0.032 + localLeftA * 0.007), -0.22, 0.22);
  st.leanX = THREE.MathUtils.lerp(st.leanX, targetLeanX, leanAlpha);
  st.leanZ = THREE.MathUtils.lerp(st.leanZ, targetLeanZ, leanAlpha);

  // Head ball-tracking (pitch + relative yaw)
  const ballDist = Math.max(0.7, Math.hypot(ballDx, ballDz));
  const localBallFwd = ballDx * sinY + ballDz * cosY;
  const localBallLeft = ballDx * cosY - ballDz * sinY;
  const targetLookPitch = THREE.MathUtils.clamp(-Math.atan2(ballY - (p.y + 1.62), ballDist) * 0.65, -0.58, 0.34);
  const targetLookYaw = THREE.MathUtils.clamp(Math.atan2(localBallLeft, Math.max(0.45, Math.abs(localBallFwd))) * 0.55, -0.52, 0.52);
  st.lookPitch = THREE.MathUtils.lerp(st.lookPitch, targetLookPitch, poseAlpha);
  st.lookYaw = THREE.MathUtils.lerp(st.lookYaw, targetLookYaw, poseAlpha);

  // Diving defensive save (forward pancake lunge toward ball!)
  if (p.diveTimer > 0) {
    const diveProgress = THREE.MathUtils.clamp(1 - p.diveTimer / 0.38, 0, 1);
    const arch = Math.sin(diveProgress * Math.PI);
    v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, 1.16 * arch + 0.22, fastAlpha);
    v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, 0, fastAlpha);
    v.body.position.y = THREE.MathUtils.lerp(v.body.position.y, -0.28 * arch, fastAlpha);
    lerpJoint(v.torso, 0.18 * arch, 0, 0, fastAlpha);
    lerpJoint(v.headGroup, -0.78 * arch, 0, 0, fastAlpha);
    lerpJoint(v.leftArm.shoulder, -2.85, 0, -0.18, fastAlpha);
    lerpJoint(v.rightArm.shoulder, -2.95, 0, 0.14, fastAlpha);
    lerpJoint(v.leftArm.elbow, -0.12, 0, 0, fastAlpha);
    lerpJoint(v.rightArm.elbow, -0.06, 0, 0, fastAlpha);
    lerpJoint(v.leftArm.wrist, -0.35, 0, 0, fastAlpha);
    lerpJoint(v.rightArm.wrist, -0.35, 0, 0, fastAlpha);
    lerpJoint(v.leftLeg.hip, 0.36, 0, -0.06, fastAlpha);
    lerpJoint(v.rightLeg.hip, 0.22, 0, 0.06, fastAlpha);
    lerpJoint(v.leftLeg.knee, 0.26, 0, 0, fastAlpha);
    lerpJoint(v.rightLeg.knee, 0.42, 0, 0, fastAlpha);
    lerpJoint(v.leftLeg.ankle, 0.45, 0, 0, fastAlpha);
    lerpJoint(v.rightLeg.ankle, 0.45, 0, 0, fastAlpha);
    return;
  }

  let bodyPitch = 0;
  let bodyRoll = st.leanZ * 0.45;
  let torsoPitch = st.leanX;
  let torsoYaw = 0;
  let torsoRoll = st.leanZ * 0.55;
  let headPitchExtra = 0;

  // Serve Ready Stance & Serve Toss (before performServe)
  const isServingReady = state === 'serve' && p === activeServer;
  const isServingToss = state === 'serveToss' && p === activeServer;

  // Lower body: jump phases, locomotion (sprint / strafe / backpedal), serve stance, or ready crouch
  if (p.y > 0.12) {
    if (p.vy > 1.8) {
      // Takeoff extension + pointed toes
      bodyPitch = -0.05;
      lerpJoint(v.leftLeg.hip, -0.16, 0, -0.04, fastAlpha);
      lerpJoint(v.leftLeg.knee, 0.30, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.hip, -0.24, 0, 0.04, fastAlpha);
      lerpJoint(v.rightLeg.knee, 0.42, 0, 0, fastAlpha);
      lerpJoint(v.leftLeg.ankle, 0.48, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.ankle, 0.48, 0, 0, fastAlpha);
    } else if (p.vy > -1.8) {
      // Apex hang-time: knees tucked back like a pro spiker
      bodyPitch = -0.10;
      lerpJoint(v.leftLeg.hip, 0.24, 0, -0.04, poseAlpha);
      lerpJoint(v.leftLeg.knee, 0.92, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.hip, 0.16, 0, 0.04, poseAlpha);
      lerpJoint(v.rightLeg.knee, 0.82, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.ankle, 0.35, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.ankle, 0.35, 0, 0, poseAlpha);
    } else {
      // Descending: legs reach forward to absorb sand landing
      bodyPitch = 0.06;
      lerpJoint(v.leftLeg.hip, -0.32, 0, -0.04, poseAlpha);
      lerpJoint(v.leftLeg.knee, 0.46, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.hip, -0.22, 0, 0.04, poseAlpha);
      lerpJoint(v.rightLeg.knee, 0.36, 0, 0, poseAlpha);
      lerpJoint(v.leftLeg.ankle, -0.18, 0, 0, poseAlpha);
      lerpJoint(v.rightLeg.ankle, -0.18, 0, 0, poseAlpha);
    }
  } else if (isServingReady || isServingToss) {
    // Staggered serve stance (left foot forward, right foot back)
    const dip = isServingToss ? Math.sin(THREE.MathUtils.clamp(1 - p.swingTimer / st.swingDuration, 0, 1) * Math.PI) * 0.12 : 0;
    const breathe = Math.sin(nowSec * 3.2) * 0.025;
    lerpJoint(v.leftLeg.hip, -0.28 - dip, 0, -0.06, poseAlpha);
    lerpJoint(v.leftLeg.knee, 0.44 + dip * 1.4, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.hip, 0.18 - dip * 0.5, 0, 0.06, poseAlpha);
    lerpJoint(v.rightLeg.knee, 0.34 + dip + breathe, 0, 0, poseAlpha);
    lerpJoint(v.leftLeg.ankle, -0.12, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.ankle, 0.14, 0, 0, poseAlpha);
  } else if (speedMag > 0.35) {
    const s = Math.sin(p.runPhase);
    const c = Math.cos(p.runPhase);
    const amp = Math.min(1, speedMag / 6.5);
    const isStrafe = Math.abs(localLeft) > Math.abs(localFwd) * 1.15;
    const isBack = !isStrafe && localFwd < -0.45;

    if (isStrafe) {
      // Lateral athletic defensive shuffle (knees low, hips abducting side-to-side)
      const dir = localLeft > 0 ? 1 : -1;
      const shuffle = Math.sin(p.runPhase * 1.15);
      const wide = (0.5 + 0.5 * shuffle) * 0.28 * amp;
      const bounce = Math.abs(Math.cos(p.runPhase * 1.15)) * 0.032 * amp;
      v.root.position.y = p.y + bounce;
      torsoPitch += 0.22;
      lerpJoint(v.leftLeg.hip, -0.44 - landBounce * 0.2, 0, -0.08 - (dir < 0 ? wide : wide * 0.35), fastAlpha);
      lerpJoint(v.rightLeg.hip, -0.44 - landBounce * 0.2, 0, 0.08 + (dir > 0 ? wide : wide * 0.35), fastAlpha);
      lerpJoint(v.leftLeg.knee, 0.78 + landBounce * 0.35, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.knee, 0.78 + landBounce * 0.35, 0, 0, fastAlpha);
      lerpJoint(v.leftLeg.ankle, -0.22, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.ankle, -0.22, 0, 0, fastAlpha);
    } else if (isBack) {
      // Backpedal watching net
      const strideBob = Math.abs(c) * 0.03 * amp;
      v.root.position.y = p.y + strideBob;
      torsoPitch += 0.12;
      torsoYaw = -s * 0.14 * amp;
      lerpJoint(v.leftLeg.hip, -0.18 - s * 0.48 * amp, 0, -0.05, fastAlpha);
      lerpJoint(v.rightLeg.hip, -0.18 + s * 0.48 * amp, 0, 0.05, fastAlpha);
      lerpJoint(v.leftLeg.knee, 0.40 + Math.max(0, s * 0.58 * amp), 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.knee, 0.40 + Math.max(0, -s * 0.58 * amp), 0, 0, fastAlpha);
      lerpJoint(v.leftLeg.ankle, s * 0.22 * amp, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.ankle, -s * 0.22 * amp, 0, 0, fastAlpha);
    } else {
      // Forward sagittal sprint with knee drive, pelvis bounce, ankle push-off & torso counter-twist
      const strideBob = Math.abs(c) * 0.052 * amp;
      v.root.position.y = p.y + strideBob;
      bodyPitch = 0.06 * amp;
      torsoPitch += 0.16 * amp;
      torsoYaw = s * 0.20 * amp;
      lerpJoint(v.leftLeg.hip, -0.16 + s * 0.74 * amp - landBounce * 0.22, 0, -0.04, fastAlpha);
      lerpJoint(v.rightLeg.hip, -0.16 - s * 0.74 * amp - landBounce * 0.22, 0, 0.04, fastAlpha);
      lerpJoint(v.leftLeg.knee, 0.24 + Math.max(0, -s * 0.88 * amp) + landBounce * 0.35, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.knee, 0.24 + Math.max(0, s * 0.88 * amp) + landBounce * 0.35, 0, 0, fastAlpha);
      lerpJoint(v.leftLeg.ankle, -s * 0.32 * amp, 0, 0, fastAlpha);
      lerpJoint(v.rightLeg.ankle, s * 0.32 * amp, 0, 0, fastAlpha);
    }
  } else {
    // Athletic ready crouch in rally (or relaxed idle outside rally) + soft landing cushion
    const isRally = state === 'rally';
    const breathe = Math.sin(nowSec * (isRally ? 4.2 : 2.6) + p.x) * 0.032;
    const shift = Math.sin(nowSec * 2.1 + p.z) * 0.028;
    const baseHip = (isRally ? -0.42 : -0.22) - landBounce * 0.28;
    const baseKnee = (isRally ? 0.76 : 0.40) + landBounce * 0.52;
    bodyRoll += shift;
    torsoPitch += (isRally ? 0.24 : 0.10) + landBounce * 0.16;
    lerpJoint(v.leftLeg.hip, baseHip + breathe, 0, isRally ? -0.08 : -0.04, poseAlpha);
    lerpJoint(v.rightLeg.hip, baseHip - breathe, 0, isRally ? 0.08 : 0.04, poseAlpha);
    lerpJoint(v.leftLeg.knee, baseKnee - breathe, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.knee, baseKnee + breathe, 0, 0, poseAlpha);
    lerpJoint(v.leftLeg.ankle, isRally ? -0.24 : -0.10, 0, 0, poseAlpha);
    lerpJoint(v.rightLeg.ankle, isRally ? -0.24 : -0.10, 0, 0, poseAlpha);
  }

  // Upper body: swing / serve / airborne / locomotion / ready stance
  if (p.swingTimer > 0) {
    const progress = THREE.MathUtils.clamp(1 - p.swingTimer / st.swingDuration, 0, 1);

    if (p.animType === 'serveToss') {
      // Smooth ball toss with left arm + right arm draw back to trophy pose
      const toss = THREE.MathUtils.smoothstep(progress, 0.08, 0.82);
      torsoPitch += 0.14 - toss * 0.34;
      torsoYaw += -0.12 - toss * 0.30;
      headPitchExtra = -0.35 * toss;
      lerpJoint(v.leftArm.shoulder, -0.75 - toss * 1.95, 0, -0.16, poseAlpha);
      lerpJoint(v.leftArm.elbow, -0.55 + toss * 0.40, 0, 0, poseAlpha);
      lerpJoint(v.leftArm.wrist, 0.25 * toss, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.shoulder, -0.55 - toss * 2.15, 0, 0.24 + toss * 0.18, poseAlpha);
      lerpJoint(v.rightArm.elbow, -0.65 - toss * 0.72, 0, 0, poseAlpha);
      lerpJoint(v.rightArm.wrist, -0.35 * toss, 0, 0, poseAlpha);
    } else if (p.animType === 'serveHit' || p.animType === 'serveJump') {
      // Explosive uncoil -> overhead strike -> wrist snap & across-body follow-through
      const whip = THREE.MathUtils.smoothstep(progress, 0.05, 0.78);
      const snap = Math.sin(THREE.MathUtils.clamp(progress * 1.4, 0, 1) * Math.PI);
      torsoPitch += -0.24 + whip * 0.56;
      torsoYaw += -0.42 + whip * 0.78;
      torsoRoll += -0.16 + whip * 0.28;
      lerpJoint(v.rightArm.shoulder, -2.95 + whip * 2.55, 0, 0.34 - whip * 0.56, fastAlpha);
      lerpJoint(v.rightArm.elbow, -1.15 + whip * 1.02, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, -0.55 + snap * 1.15, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.shoulder, -2.15 + whip * 1.65, 0, -0.24, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.35 - whip * 0.65, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, 0, 0, 0, fastAlpha);
    } else if (p.animType === 'spike') {
      // Two-phase whip: bow-and-arrow coil -> explosive overhead snap & follow-through
      const whip = THREE.MathUtils.smoothstep(progress, 0.10, 0.82);
      const snap = Math.sin(THREE.MathUtils.clamp(progress * 1.35, 0, 1) * Math.PI);
      bodyPitch -= 0.14 * (1 - whip) - 0.16 * whip;
      torsoPitch += -0.22 + whip * 0.62;
      torsoYaw += -0.45 + whip * 0.82;
      torsoRoll += -0.18 + whip * 0.32;
      lerpJoint(v.rightArm.shoulder, -3.05 + whip * 2.75, 0, 0.34 - whip * 0.56, fastAlpha);
      lerpJoint(v.rightArm.elbow, -1.05 + whip * 0.94, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, -0.50 + snap * 1.15, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.shoulder, -1.75 + whip * 1.25, 0, -0.25, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.45 - whip * 0.45, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, 0, 0, 0, fastAlpha);
    } else if (p.animType === 'block') {
      // Two-handed net seal
      const reach = Math.sin(progress * Math.PI);
      torsoPitch += 0.14 * reach;
      lerpJoint(v.leftArm.shoulder, -2.95 - reach * 0.12, 0, 0.08, fastAlpha);
      lerpJoint(v.rightArm.shoulder, -2.95 - reach * 0.12, 0, -0.08, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.06, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.elbow, -0.06, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, 0.38 * reach, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, 0.38 * reach, 0, 0, fastAlpha);
    } else if (p.animType === 'set') {
      // Overhead soft-hand set
      const push = Math.sin(progress * Math.PI);
      torsoPitch += -0.08 * push;
      headPitchExtra = -0.24;
      lerpJoint(v.rightArm.shoulder, -2.25 - push * 0.38, 0, 0.24 - push * 0.06, fastAlpha);
      lerpJoint(v.leftArm.shoulder, -2.25 - push * 0.38, 0, -0.24 + push * 0.06, fastAlpha);
      lerpJoint(v.rightArm.elbow, -1.05 + push * 0.65, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.elbow, -1.05 + push * 0.65, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, -0.55 + push * 0.72, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, -0.55 + push * 0.72, 0, 0, fastAlpha);
    } else {
      // Forearm pass / bump: forward crouch + locked platform lifting upward
      const lift = Math.sin(progress * Math.PI);
      torsoPitch += 0.32 - lift * 0.14;
      lerpJoint(v.rightArm.shoulder, -1.05 - lift * 0.42, 0, -0.34, fastAlpha);
      lerpJoint(v.leftArm.shoulder, -1.05 - lift * 0.42, 0, 0.34, fastAlpha);
      lerpJoint(v.rightArm.elbow, -0.06, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.06, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, 0.42, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, 0.42, 0, 0, fastAlpha);
    }
  } else if (isServingToss) {
    // Hold poised trophy pose waiting for serve strike
    torsoPitch += -0.20;
    torsoYaw += -0.42;
    headPitchExtra = -0.35;
    lerpJoint(v.leftArm.shoulder, -2.65, 0, -0.16, poseAlpha);
    lerpJoint(v.leftArm.elbow, -0.15, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.wrist, 0.25, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.shoulder, -2.70, 0, 0.42, poseAlpha);
    lerpJoint(v.rightArm.elbow, -1.35, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.wrist, -0.35, 0, 0, poseAlpha);
  } else if (isServingReady) {
    // Waiting to toss: left hand forward holding ball, right hand poised
    const sway = Math.sin(nowSec * 3.2) * 0.03;
    torsoPitch += 0.16;
    torsoYaw += -0.22;
    lerpJoint(v.leftArm.shoulder, -0.95 + sway, 0, 0.14, poseAlpha);
    lerpJoint(v.leftArm.elbow, -0.68, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.wrist, -0.25, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.shoulder, -0.78 - sway, 0, -0.10, poseAlpha);
    lerpJoint(v.rightArm.elbow, -1.10, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.wrist, 0.15, 0, 0, poseAlpha);
  } else if (p.y > 0.22) {
    // Mid-air archer's bow cocked pose before swing
    const cock = THREE.MathUtils.clamp(1 - Math.abs(p.vy) / 6, 0.3, 1);
    torsoPitch += -0.14 * cock;
    torsoYaw += -0.32 * cock;
    torsoRoll += -0.12 * cock;
    lerpJoint(v.rightArm.shoulder, -2.85, 0, 0.32 * cock, poseAlpha);
    lerpJoint(v.rightArm.elbow, -1.05 * cock - 0.25, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.wrist, -0.35 * cock, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.shoulder, -1.85, 0, -0.22, poseAlpha);
    lerpJoint(v.leftArm.elbow, -0.32, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.wrist, 0, 0, 0, poseAlpha);
  } else if (speedMag > 0.35) {
    const isStrafe = Math.abs(localLeft) > Math.abs(localFwd) * 1.15;
    const s = Math.sin(p.runPhase);
    const amp = Math.min(1, speedMag / 6.5);
    if (isStrafe) {
      // Defensive ready arms while shuffling sideways
      const bob = Math.sin(p.runPhase * 2.3) * 0.05 * amp;
      lerpJoint(v.leftArm.shoulder, -0.76 + bob, 0, -0.24, fastAlpha);
      lerpJoint(v.rightArm.shoulder, -0.76 + bob, 0, 0.24, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.92, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.elbow, -0.92, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, 0.15, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, 0.15, 0, 0, fastAlpha);
    } else {
      // Athletic arm pump matching leg stride
      lerpJoint(v.leftArm.shoulder, -0.22 + s * 0.72 * amp, 0, -0.14, fastAlpha);
      lerpJoint(v.rightArm.shoulder, -0.22 - s * 0.72 * amp, 0, 0.14, fastAlpha);
      lerpJoint(v.leftArm.elbow, -0.82 - Math.max(0, s) * 0.32 * amp, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.elbow, -0.82 - Math.max(0, -s) * 0.32 * amp, 0, 0, fastAlpha);
      lerpJoint(v.leftArm.wrist, s * 0.15 * amp, 0, 0, fastAlpha);
      lerpJoint(v.rightArm.wrist, -s * 0.15 * amp, 0, 0, fastAlpha);
    }
  } else {
    const isRally = state === 'rally';
    const sway = Math.sin(nowSec * (isRally ? 4.2 : 2.6) + p.x) * 0.05;
    lerpJoint(v.leftArm.shoulder, (isRally ? -0.76 : -0.45) + sway, 0, isRally ? -0.26 : -0.18, poseAlpha);
    lerpJoint(v.rightArm.shoulder, (isRally ? -0.76 : -0.45) + sway, 0, isRally ? 0.26 : 0.18, poseAlpha);
    lerpJoint(v.leftArm.elbow, isRally ? -0.94 : -0.64, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.elbow, isRally ? -0.94 : -0.64, 0, 0, poseAlpha);
    lerpJoint(v.leftArm.wrist, isRally ? 0.18 : 0, 0, 0, poseAlpha);
    lerpJoint(v.rightArm.wrist, isRally ? 0.18 : 0, 0, 0, poseAlpha);
  }

  // Apply pelvis/body pitch & roll, independent waist/torso twist & lean, head tracking, and grounded squat drop
  v.body.rotation.x = THREE.MathUtils.lerp(v.body.rotation.x, bodyPitch, poseAlpha);
  v.body.rotation.z = THREE.MathUtils.lerp(v.body.rotation.z, bodyRoll, poseAlpha);
  lerpJoint(v.torso, torsoPitch, torsoYaw, torsoRoll, poseAlpha);
  lerpJoint(
    v.headGroup,
    THREE.MathUtils.clamp(st.lookPitch + headPitchExtra - torsoPitch * 0.35, -0.65, 0.42),
    THREE.MathUtils.clamp(st.lookYaw - torsoYaw * 0.5, -0.65, 0.65),
    -torsoRoll * 0.35,
    poseAlpha
  );

  const targetDrop = p.y <= 0.08 ? -computeLegDrop(v.leftLeg, v.rightLeg) : 0;
  v.body.position.y = THREE.MathUtils.lerp(v.body.position.y, targetDrop, poseAlpha);
}

/**
 * Fluid modular animation for menu rally preview players.
 */
export function animateModularMenuPreview(visual, { dt = 0.016, baseX, baseZ, facing, receiving, setting, receiveAmount, setAmount, beat, ballPos }) {
  const poseAlpha = 1 - Math.exp(-14 * dt);
  visual.root.position.set(baseX, 0, baseZ);
  visual.body.rotation.y = facing;

  const ready = 0.30 + receiveAmount * 0.45 + setAmount * 0.15;
  const ballDx = ballPos.x - baseX;
  const ballDz = ballPos.z - baseZ;
  const ballDist = Math.max(0.6, Math.hypot(ballDx, ballDz));
  const lookPitch = THREE.MathUtils.clamp(-Math.atan2(ballPos.y - 1.62, ballDist) * 0.62, -0.55, 0.32);

  visual.body.rotation.x = THREE.MathUtils.lerp(visual.body.rotation.x, 0, poseAlpha);
  lerpJoint(visual.torso, 0.22 + receiveAmount * 0.18 - setAmount * 0.14, 0, beat * 0.04, poseAlpha);
  lerpJoint(visual.headGroup, lookPitch - 0.1, 0, 0, poseAlpha);

  if (setting) {
    lerpJoint(visual.leftArm.shoulder, -2.15 - setAmount * 0.42, 0, -0.22, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -2.15 - setAmount * 0.42, 0, 0.22, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.98 + setAmount * 0.55, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.98 + setAmount * 0.55, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, -0.45 + setAmount * 0.55, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, -0.45 + setAmount * 0.55, 0, 0, poseAlpha);
  } else if (receiving) {
    lerpJoint(visual.leftArm.shoulder, -1.02 - receiveAmount * 0.42, 0, 0.32, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -1.02 - receiveAmount * 0.42, 0, -0.32, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.08, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.08, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0.38, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, 0.38, 0, 0, poseAlpha);
  } else {
    lerpJoint(visual.leftArm.shoulder, -0.72 + beat * 0.05, 0, -0.24, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -0.72 + beat * 0.05, 0, 0.24, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.92, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.92, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0.16, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, 0.16, 0, 0, poseAlpha);
  }

  lerpJoint(visual.leftLeg.hip, -0.34 - ready * 0.18 + beat * 0.03, 0, -0.06, poseAlpha);
  lerpJoint(visual.rightLeg.hip, -0.34 - ready * 0.18 - beat * 0.03, 0, 0.06, poseAlpha);
  lerpJoint(visual.leftLeg.knee, 0.58 + ready * 0.28, 0, 0, poseAlpha);
  lerpJoint(visual.rightLeg.knee, 0.58 + ready * 0.28, 0, 0, poseAlpha);
  lerpJoint(visual.leftLeg.ankle, -0.18, 0, 0, poseAlpha);
  lerpJoint(visual.rightLeg.ankle, -0.18, 0, 0, poseAlpha);

  visual.body.position.y = THREE.MathUtils.lerp(visual.body.position.y, -computeLegDrop(visual.leftLeg, visual.rightLeg), poseAlpha);
}

/**
 * Fluid modular animation for match-intro team showcase players.
 */
export function animateModularIntroPlayer(visual, { dt = 0.016, side, phase, baseX, baseZ, movementIndex, intensity, rhythm }) {
  const poseAlpha = 1 - Math.exp(-12 * dt);
  const beat = rhythm + Math.sin(phase) * 0.2;
  const jumpLift = movementIndex === 2 || movementIndex === 3 ? Math.max(0, intensity) * 0.18 : 0;

  visual.root.position.set(baseX, jumpLift, baseZ);
  lerpJoint(visual.torso, movementIndex === 4 ? 0.26 * intensity : 0.12, movementIndex === 2 ? side * intensity * 0.28 : beat * 0.06, beat * 0.04, poseAlpha);
  lerpJoint(visual.headGroup, -0.06, beat * 0.10, 0, poseAlpha);

  if (movementIndex === 3) {
    // Block showcase
    lerpJoint(visual.leftArm.shoulder, -2.85 * intensity - 0.35 * (1 - intensity), 0, 0.08, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -2.85 * intensity - 0.35 * (1 - intensity), 0, -0.08, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.12, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.12, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0.32 * intensity, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, 0.32 * intensity, 0, 0, poseAlpha);
  } else if (movementIndex === 2) {
    // Spike windup showcase
    lerpJoint(visual.rightArm.shoulder, -2.75 * intensity - 0.45 * (1 - intensity), 0, 0.28 * intensity, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.95 * intensity - 0.45, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, -0.35 * intensity, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.shoulder, -1.55 * intensity - 0.45 * (1 - intensity), 0, -0.22, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.45, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0, 0, 0, poseAlpha);
  } else if (movementIndex === 4) {
    // Forearm receive showcase
    lerpJoint(visual.leftArm.shoulder, -1.05 * intensity - 0.5 * (1 - intensity), 0, 0.30 * intensity, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -1.05 * intensity - 0.5 * (1 - intensity), 0, -0.30 * intensity, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.12, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.12, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0.35 * intensity, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, 0.35 * intensity, 0, 0, poseAlpha);
  } else {
    // Athletic ready bounce
    lerpJoint(visual.leftArm.shoulder, -0.68 + beat * 0.14, 0, -0.22, poseAlpha);
    lerpJoint(visual.rightArm.shoulder, -0.68 - beat * 0.14, 0, 0.22, poseAlpha);
    lerpJoint(visual.leftArm.elbow, -0.88, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.elbow, -0.88, 0, 0, poseAlpha);
    lerpJoint(visual.leftArm.wrist, 0.12, 0, 0, poseAlpha);
    lerpJoint(visual.rightArm.wrist, 0.12, 0, 0, poseAlpha);
  }

  const crouch = movementIndex === 4 ? 0.22 * intensity : 0;
  lerpJoint(visual.leftLeg.hip, -0.32 - crouch + beat * 0.08, 0, -0.06, poseAlpha);
  lerpJoint(visual.rightLeg.hip, -0.32 - crouch - beat * 0.08, 0, 0.06, poseAlpha);
  lerpJoint(visual.leftLeg.knee, 0.56 + crouch * 1.4, 0, 0, poseAlpha);
  lerpJoint(visual.rightLeg.knee, 0.56 + crouch * 1.4, 0, 0, poseAlpha);
  lerpJoint(visual.leftLeg.ankle, jumpLift > 0.04 ? 0.35 : -0.15, 0, 0, poseAlpha);
  lerpJoint(visual.rightLeg.ankle, jumpLift > 0.04 ? 0.35 : -0.15, 0, 0, poseAlpha);
  visual.body.position.y = THREE.MathUtils.lerp(
    visual.body.position.y,
    jumpLift > 0.04 ? 0 : -computeLegDrop(visual.leftLeg, visual.rightLeg),
    poseAlpha
  );
}
