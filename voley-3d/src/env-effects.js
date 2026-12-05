import * as THREE from 'three';

/**
 * Procedural sky dome shader with atmospheric gradient, soft clouds, sun halo, and night stars.
 * All fractional powers and vector normalizations are guarded against NaN.
 */
export function createSkyDome() {
  const uniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(0x0284c7) },
    uMidColor: { value: new THREE.Color(0x38bdf8) },
    uHorizonColor: { value: new THREE.Color(0xbae6fd) },
    uSunColor: { value: new THREE.Color(0xfffbeb) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uNightAmount: { value: 0 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position + vec3(1e-5));
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNightAmount;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir + vec3(1e-5));
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.36, h));
        sky = mix(sky, uTopColor, smoothstep(0.28, 0.92, h));

        // Sun / Moon disc & atmospheric halo
        float sunDot = max(0.0, dot(dir, normalize(uSunDir + vec3(1e-5))));
        float halo = pow(max(0.0001, sunDot), 10.0) * 0.42;
        float disc = smoothstep(0.9965, 0.9992, sunDot) * 1.15;
        sky += uSunColor * (halo + disc);

        // Soft drifting beach clouds
        if (h > 0.04) {
          vec2 uv = dir.xz / (h + 0.22) * 1.35 + vec2(uTime * 0.014, uTime * 0.006);
          float n = noise2(uv) * 0.65 + noise2(uv * 2.1 + 3.7) * 0.35;
          float cloudMask = smoothstep(0.56, 0.80, n) * smoothstep(0.04, 0.22, h);
          vec3 cloudColor = mix(vec3(1.0, 0.99, 0.96), vec3(0.20, 0.27, 0.40), uNightAmount);
          sky = mix(sky, cloudColor, cloudMask * (0.48 - uNightAmount * 0.22));
        }

        // Subtle crisp stars at night
        if (uNightAmount > 0.1 && h > 0.12) {
          vec2 starUv = floor(dir.xz / (h + 0.35) * 110.0);
          float s = hash21(starUv);
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + s * 62.0);
          float star = step(0.992, s) * twinkle * uNightAmount * smoothstep(0.12, 0.45, h);
          sky += vec3(0.88, 0.94, 1.0) * star;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(118, 28, 18), material);
  mesh.frustumCulled = false;

  const setPreset = (preset) => {
    if (preset === 'night') {
      uniforms.uTopColor.value.setHex(0x040b18);
      uniforms.uMidColor.value.setHex(0x0b172a);
      uniforms.uHorizonColor.value.setHex(0x162b46);
      uniforms.uSunColor.value.setHex(0xcbd5e1);
      uniforms.uSunDir.value.set(-0.35, 0.62, -0.70).normalize();
      uniforms.uNightAmount.value = 1;
    } else if (preset === 'sunset') {
      uniforms.uTopColor.value.setHex(0x312e81);
      uniforms.uMidColor.value.setHex(0xea580c);
      uniforms.uHorizonColor.value.setHex(0xfdba74);
      uniforms.uSunColor.value.setHex(0xfef08a);
      uniforms.uSunDir.value.set(0.55, 0.24, -0.80).normalize();
      uniforms.uNightAmount.value = 0.15;
    } else {
      uniforms.uTopColor.value.setHex(0x0284c7);
      uniforms.uMidColor.value.setHex(0x38bdf8);
      uniforms.uHorizonColor.value.setHex(0xcbeeff);
      uniforms.uSunColor.value.setHex(0xfffbeb);
      uniforms.uSunDir.value.set(0.45, 0.68, -0.58).normalize();
      uniforms.uNightAmount.value = 0;
    }
  };

  return { mesh, uniforms, setPreset };
}

/**
 * Animated beach ocean plane with gentle wave swells and sun specular shimmer.
 */
export function createOceanShader() {
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x0369a1) },
    uShallowColor: { value: new THREE.Color(0x0ea5e9) },
    uFoamColor: { value: new THREE.Color(0xe0f2fe) },
    uSunColor: { value: new THREE.Color(0xfffbeb) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.68, -0.58).normalize() }
  };

  const geo = new THREE.PlaneGeometry(200, 66, 56, 18);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float shoreAtten = smoothstep(0.0, 0.22, uv.y);
        float w1 = sin(pos.x * 0.22 + uTime * 1.4) * 0.16 * shoreAtten;
        float w2 = cos(pos.y * 0.35 + uTime * 1.9) * 0.12 * shoreAtten;
        pos.z += w1 + w2;
        vWave = w1 + w2;
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWave;

      void main() {
        float shore = smoothstep(0.0, 0.24, vUv.y);
        vec3 base = mix(uShallowColor, uDeepColor, shore);

        // Shore foam ripple near beach edge
        float ripple = sin(vUv.y * 46.0 - uTime * 2.2 + sin(vWorldPos.x * 0.3) * 1.5);
        float foam = (1.0 - shore) * smoothstep(0.32, 0.94, ripple) * 0.58;

        // Specular sun glint across waves
        vec3 viewDir = normalize(cameraPosition - vWorldPos + vec3(1e-5));
        vec3 n = normalize(vec3(sin(vWorldPos.x * 0.4 + uTime * 2.0) * 0.14, 1.0, cos(vWorldPos.z * 0.5 + uTime * 1.7) * 0.14));
        vec3 halfVec = normalize(normalize(uSunDir + vec3(1e-5)) + viewDir + vec3(1e-5));
        float spec = pow(max(0.0001, dot(n, halfVec)), 42.0) * 0.65;

        vec3 col = mix(base, uFoamColor, foam) + uSunColor * (spec + max(0.0, vWave) * 0.08);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, -0.14, -49.5);

  const setPreset = (preset) => {
    if (preset === 'night') {
      uniforms.uDeepColor.value.setHex(0x071526);
      uniforms.uShallowColor.value.setHex(0x0f2942);
      uniforms.uFoamColor.value.setHex(0x475569);
      uniforms.uSunColor.value.setHex(0x94a3b8);
      uniforms.uSunDir.value.set(-0.35, 0.62, -0.70).normalize();
    } else if (preset === 'sunset') {
      uniforms.uDeepColor.value.setHex(0x1e3a5f);
      uniforms.uShallowColor.value.setHex(0x0e7490);
      uniforms.uFoamColor.value.setHex(0xfed7aa);
      uniforms.uSunColor.value.setHex(0xfdba74);
      uniforms.uSunDir.value.set(0.55, 0.24, -0.80).normalize();
    } else {
      uniforms.uDeepColor.value.setHex(0x0369a1);
      uniforms.uShallowColor.value.setHex(0x0ea5e9);
      uniforms.uFoamColor.value.setHex(0xe0f2fe);
      uniforms.uSunColor.value.setHex(0xfffbeb);
      uniforms.uSunDir.value.set(0.45, 0.68, -0.58).normalize();
    }
  };

  return { mesh, uniforms, setPreset };
}

/**
 * Generates seamless procedural textures for beach sand and the inner volleyball court.
 */
export function createSandTextures() {
  const makeSand = (baseHex, grainA, grainB, repeatX, repeatY) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle wind ripples
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(146,64,14,0.035)';
      ctx.fillRect(0, y, 256, 4);
    }

    // Deterministic sand grain speckle
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? grainA : grainB;
      ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    outerSandTex: makeSand('#f4d28b', 'rgba(255,251,235,0.14)', 'rgba(180,83,9,0.10)', 26, 26),
    courtSandTex: makeSand('#f8c456', 'rgba(255,251,235,0.16)', 'rgba(180,83,9,0.10)', 6, 10)
  };
}

/**
 * Generates volleyball skin textures (classic + tournament unlockables).
 */
export function createBallSkinTexture(skinId = 'classic') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const palettes = {
    classic: ['#fde047', '#0284c7', '#ffffff'],
    sunset: ['#fb923c', '#be123c', '#fef3c7'],
    neon: ['#22d3ee', '#0f172a', '#a3e635'],
    gold: ['#facc15', '#78350f', '#fef08a']
  };
  const [a, b, c] = palettes[skinId] || palettes.classic;

  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 256, 42);
  ctx.fillStyle = c;
  ctx.fillRect(0, 86, 256, 42);

  // Subtle panel seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.lineTo(256, 42);
  ctx.moveTo(0, 86);
  ctx.lineTo(256, 86);
  for (let x = 32; x < 256; x += 64) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Four stadium corner flagpoles with waving team-colored banners.
 */
export function createStadiumFlags(scene) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.3 });
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.055, 5.2, 8);
  const flagGeoTemplate = new THREE.PlaneGeometry(1.25, 0.72, 10, 2);
  // Shift flag so x=0 is attached to the flagpole
  flagGeoTemplate.translate(0.625, 0, 0);

  const slots = [
    { x: -6.4, z: 8.6, team: 'player' },
    { x: 6.4, z: 8.6, team: 'player' },
    { x: -6.4, z: -8.6, team: 'cpu' },
    { x: 6.4, z: -8.6, team: 'cpu' }
  ];

  const flags = slots.map((slot, idx) => {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 2.6;
    group.add(pole);

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const geo = flagGeoTemplate.clone();
    const basePos = geo.attributes.position.array.slice();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(geo, mat);
    cloth.position.y = 4.65;
    group.add(cloth);

    group.position.set(slot.x, 0, slot.z);
    scene.add(group);
    return { team: slot.team, cloth, geo, basePos, canvas, ctx, tex, phase: idx * 1.35 };
  });

  const paintFlag = (f, mainColor, accentColor) => {
    const { ctx, canvas, tex } = f;
    const mainHex = '#' + new THREE.Color(mainColor).getHexString();
    const accentHex = '#' + new THREE.Color(accentColor).getHexString();
    ctx.fillStyle = mainHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 20, canvas.width, 24);
    tex.needsUpdate = true;
  };

  const setMatchFlags = (pMain, pAccent, cMain, cAccent) => {
    flags.forEach((f) => {
      if (f.team === 'player') paintFlag(f, pMain, pAccent);
      else paintFlag(f, cMain, cAccent);
    });
  };
  setMatchFlags(0x38bdf8, 0xffffff, 0xfacc15, 0x16a34a);

  const updateFlags = (timeSec, windStrength = 1) => {
    const amp = 0.08 + Math.min(0.14, Math.abs(windStrength) * 0.02);
    for (const f of flags) {
      const pos = f.geo.attributes.position;
      const base = f.basePos;
      for (let i = 0; i < pos.count; i += 1) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const pin = THREE.MathUtils.clamp(bx / 1.25, 0, 1);
        pos.array[i * 3 + 2] = Math.sin(bx * 4.5 - timeSec * 5.2 + f.phase + by * 1.4) * amp * pin;
      }
      pos.needsUpdate = true;
    }
  };

  return { setMatchFlags, updateFlags };
}
