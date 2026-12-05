import { sfx } from './audio.js';
import { NATIONS } from './teams.js';

/*
 * Intro estilo transmisión mundialista:
 *  1) desfile de camisetas que acelera  2) tensión (redoble + pelota)  3) golpe dorado + logo
 * Se salta con cualquier tecla / clic. La primera vez dura ~7 s, las siguientes ~3,5 s.
 * Parámetros de URL:  ?nointro (no mostrar)   ?introdebug (solo para pruebas)
 */

const SEEN_KEY = 'voley3d_intro_seen';
const W = 1920;
const H = 1080;
const FONT = '"Arial Black", "Segoe UI Black", Impact, "Helvetica Neue", Arial, sans-serif';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const rgba = (c, a) => {
  const [r, g, b] = rgb(c);
  return `rgba(${r},${g},${b},${a})`;
};
const lum = (c) => {
  const [r, g, b] = rgb(c);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};
const mix = (c, target, amt) => {
  const [r, g, b] = rgb(c);
  const m = (v) => Math.round(v + (target - v) * amt);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
};

// Pseudo-random determinista (para que cada cuadro sea reproducible)
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ───────────────────────── Plan de tiempos ───────────────────────── */

function makePlan(short) {
  const ids = short
    ? ['arg', 'bra', 'fra', 'jpn', 'usa', 'ita']
    : ['arg', 'bra', 'ita', 'fra', 'pol', 'usa', 'jpn', 'ger', 'esp', 'ned'];
  const teams = ids.map((id) => NATIONS.find((n) => n.id === id)).filter(Boolean);
  const pre = short ? 0.2 : 0.6;
  let d = short ? 0.4 : 0.52;
  const ratio = short ? 0.8 : 0.86;
  const flashes = [];
  let t = pre;
  teams.forEach((team) => {
    flashes.push({ team, start: t, dur: d });
    t += d;
    d *= ratio;
  });
  const tParadeEnd = t;
  const tImpact = tParadeEnd + (short ? 0.55 : 0.8);
  const hold = short ? 1.5 : 2.4;
  return { flashes, pre, tParadeEnd, tImpact, tFadeStart: tImpact + hold, tEnd: tImpact + hold + 0.5 };
}

/* ───────────────────────── Música (WebAudio) ───────────────────────── */

function noiseBuffer(ctx, dur) {
  const n = Math.floor(ctx.sampleRate * dur);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function makeReverb(ctx, secs = 2.2) {
  const n = Math.floor(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
  }
  const conv = ctx.createConvolver();
  conv.buffer = b;
  return conv;
}

function buildMusic(ctx, T0, plan) {
  const { tParadeEnd, tImpact, tFadeStart, tEnd } = plan;
  const at = (t) => T0 + t;

  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);
  master.gain.setValueAtTime(0.0001, T0);
  master.gain.linearRampToValueAtTime(0.6, T0 + 0.15);
  master.gain.setValueAtTime(0.6, at(tFadeStart));
  master.gain.linearRampToValueAtTime(0.0001, at(tEnd));

  const verb = makeReverb(ctx);
  const verbGain = ctx.createGain();
  verbGain.gain.value = 0.45;
  verb.connect(verbGain);
  verbGain.connect(master);
  const noise = noiseBuffer(ctx, 3);

  const tone = (type, freq, t0, dur, vol, o = {}) => {
    const { to = null, send = 0, attack = 0.005 } = o;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at(t0));
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at(t0 + dur));
    g.gain.setValueAtTime(0.0001, at(t0));
    g.gain.linearRampToValueAtTime(vol, at(t0 + attack));
    g.gain.exponentialRampToValueAtTime(0.0001, at(t0 + dur));
    osc.connect(g);
    g.connect(master);
    if (send) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(verb);
    }
    osc.start(at(t0));
    osc.stop(at(t0 + dur + 0.05));
  };

  const burst = (t0, dur, vol, o = {}) => {
    const { type = 'bandpass', freq = 1800, q = 0.8, send = 0 } = o;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at(t0));
    g.gain.exponentialRampToValueAtTime(0.0001, at(t0 + dur));
    src.connect(f);
    f.connect(g);
    g.connect(master);
    if (send) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(verb);
    }
    src.start(at(t0), Math.random() * 0.5);
    src.stop(at(t0 + dur + 0.05));
  };

  // 1) Desfile: nota ascendente (re mayor) + bombo en cada camiseta
  const scale = [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 554.37, 587.33, 659.25, 739.99];
  plan.flashes.forEach((f, i) => {
    tone('triangle', scale[i % scale.length], f.start, 0.3, 0.17, { send: 0.25 });
    tone('sine', scale[i % scale.length] * 2, f.start, 0.2, 0.05, { send: 0.3 });
    tone('sine', 140, f.start, 0.14, 0.5, { to: 48 });
    burst(f.start + f.dur * 0.5, 0.05, 0.05 + i * 0.006, { type: 'highpass', freq: 7000, q: 0.7 });
  });

  // 2) Colchón que sube (graves con filtro que se abre)
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(180, T0);
  lp.frequency.exponentialRampToValueAtTime(5000, at(tImpact - 0.04));
  const rg = ctx.createGain();
  rg.gain.setValueAtTime(0.0001, T0);
  rg.gain.linearRampToValueAtTime(0.2, at(tImpact - 0.12));
  rg.gain.linearRampToValueAtTime(0.0001, at(tImpact - 0.02));
  [73.42, 110, 146.83].forEach((fq, i) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = fq;
    o.detune.value = (i - 1) * 8;
    o.connect(lp);
    o.start(T0);
    o.stop(at(tImpact));
  });
  lp.connect(rg);
  rg.connect(master);

  // Silbido ascendente durante la tensión
  const ro = ctx.createOscillator();
  ro.type = 'sine';
  ro.frequency.setValueAtTime(220, at(tParadeEnd));
  ro.frequency.exponentialRampToValueAtTime(2200, at(tImpact - 0.03));
  const rgn = ctx.createGain();
  rgn.gain.setValueAtTime(0.0001, at(tParadeEnd));
  rgn.gain.linearRampToValueAtTime(0.12, at(tImpact - 0.1));
  rgn.gain.linearRampToValueAtTime(0.0001, at(tImpact - 0.02));
  ro.connect(rgn);
  rgn.connect(master);
  ro.start(at(tParadeEnd));
  ro.stop(at(tImpact));

  // Redoble de caja que se acelera
  const total = tImpact - tParadeEnd - 0.05;
  let st = tParadeEnd;
  while (st < tImpact - 0.06) {
    const prog = (st - tParadeEnd) / total;
    burst(st, 0.09, 0.08 + 0.3 * prog, { freq: 2000, q: 0.7 });
    tone('triangle', 190, st, 0.07, 0.1 + 0.1 * prog, { to: 120 });
    st += Math.max(0.03, 0.13 * (1 - prog * 0.75));
  }

  // Platillo invertido
  const rev = Math.min(0.9, tImpact - tParadeEnd);
  const rs = ctx.createBufferSource();
  rs.buffer = noise;
  const rf = ctx.createBiquadFilter();
  rf.type = 'highpass';
  rf.frequency.setValueAtTime(1500, at(tImpact - rev));
  rf.frequency.exponentialRampToValueAtTime(9000, at(tImpact - 0.03));
  const rgg = ctx.createGain();
  rgg.gain.setValueAtTime(0.0001, at(tImpact - rev));
  rgg.gain.exponentialRampToValueAtTime(0.28, at(tImpact - 0.04));
  rgg.gain.linearRampToValueAtTime(0.0001, at(tImpact - 0.01));
  rs.connect(rf);
  rf.connect(rgg);
  rgg.connect(master);
  rs.start(at(tImpact - rev));
  rs.stop(at(tImpact));

  // 3) GOLPE: bombo grave, platillo, acorde de metales, destellos
  tone('sine', 95, tImpact, 1.5, 0.95, { to: 30, attack: 0.004 });
  tone('triangle', 220, tImpact, 0.16, 0.5, { to: 55 });
  burst(tImpact, 2.3, 0.45, { type: 'highpass', freq: 3500, q: 0.6, send: 0.4 });
  burst(tImpact, 0.5, 0.35, { type: 'bandpass', freq: 900, q: 0.5 });

  [146.83, 220, 293.66, 369.99, 440, 587.33].forEach((fq) => {
    [-7, 7].forEach((det) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fq;
      o.detune.value = det;
      const f2 = ctx.createBiquadFilter();
      f2.type = 'lowpass';
      f2.frequency.setValueAtTime(5000, at(tImpact));
      f2.frequency.exponentialRampToValueAtTime(1400, at(tImpact + 1.2));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at(tImpact));
      g.gain.linearRampToValueAtTime(0.055, at(tImpact + 0.012));
      g.gain.exponentialRampToValueAtTime(0.03, at(tImpact + 0.6));
      g.gain.setValueAtTime(0.03, at(tFadeStart));
      g.gain.exponentialRampToValueAtTime(0.0001, at(tEnd));
      o.connect(f2);
      f2.connect(g);
      g.connect(master);
      const s = ctx.createGain();
      s.gain.value = 0.5;
      g.connect(s);
      s.connect(verb);
      o.start(at(tImpact));
      o.stop(at(tEnd + 0.05));
    });
  });

  [1174.66, 1479.98, 1760, 2349.32, 1760, 1479.98, 2349.32, 2959.96].forEach((fq, k) => {
    tone('sine', fq, tImpact + 0.15 + k * 0.085, 0.6, 0.07, { send: 0.6 });
  });

  return {
    stop() {
      const n = ctx.currentTime;
      master.gain.cancelScheduledValues(n);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), n);
      master.gain.linearRampToValueAtTime(0.0001, n + 0.25);
      setTimeout(() => {
        try { master.disconnect(); } catch (e) { /* nada */ }
      }, 400);
    }
  };
}

/* ───────────────────────── Dibujo ───────────────────────── */

const JERSEY = new Path2D(
  'M -30 -60 L -14 -60 Q 0 -42 14 -60 L 30 -60 Q 34 -38 24 -24 Q 36 -8 38 60 L -38 60 Q -36 -8 -24 -24 Q -34 -38 -30 -60 Z'
);

function drawJersey(g, cx, cy, h, color, accent, rot) {
  const k = h / 120;
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.scale(k, k);
  const grad = g.createLinearGradient(-38, -60, 38, 60);
  grad.addColorStop(0, mix(color, 255, 0.22));
  grad.addColorStop(1, mix(color, 0, 0.3));
  g.fillStyle = grad;
  g.fill(JERSEY);
  g.save();
  g.clip(JERSEY);
  const tri = (pts, style) => {
    g.fillStyle = style;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    g.lineTo(pts[2], pts[3]);
    g.lineTo(pts[4], pts[5]);
    g.closePath();
    g.fill();
  };
  tri([-40, -70, 0, -20, -40, 30], 'rgba(255,255,255,0.10)');
  tri([40, -70, 10, 10, 40, 60], 'rgba(0,0,0,0.10)');
  tri([-40, 70, 0, 10, 40, 70], 'rgba(0,0,0,0.12)');
  // número
  const sameTone = Math.abs(lum(accent) - lum(color)) < 0.25;
  g.fillStyle = sameTone ? (lum(color) > 0.5 ? '#0b1220' : '#ffffff') : rgba(accent, 1);
  g.font = `italic 900 40px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('10', 0, 20);
  g.restore();
  // vivos (cuello, sisas, dobladillo) en el color de acento
  g.strokeStyle = rgba(accent, 1);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(-14, -60);
  g.quadraticCurveTo(0, -42, 14, -60);
  g.stroke();
  g.beginPath();
  g.moveTo(24, -24);
  g.quadraticCurveTo(36, -8, 38, 60);
  g.moveTo(-24, -24);
  g.quadraticCurveTo(-36, -8, -38, 60);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-37, 56);
  g.lineTo(37, 56);
  g.stroke();
  g.restore();
}

function spaced(g, txt, x, y, sp) {
  let w = 0;
  for (const ch of txt) w += g.measureText(ch).width + sp;
  w -= sp;
  let cx = x - w / 2;
  g.textAlign = 'left';
  for (const ch of txt) {
    g.fillText(ch, cx, y);
    cx += g.measureText(ch).width + sp;
  }
}

function buildLogo() {
  const c = document.createElement('canvas');
  const gap = 50;
  const probe = c.getContext('2d');
  probe.font = `italic 900 300px ${FONT}`;
  const w1 = probe.measureText('VÓLEY').width;
  const w2 = probe.measureText('3D').width;
  c.width = Math.ceil(w1 + gap + w2 + 160);
  c.height = 520;
  const g = c.getContext('2d');
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.lineJoin = 'round';
  g.font = `italic 900 300px ${FONT}`;
  const x0 = (c.width - (w1 + gap + w2)) / 2;
  const y = 380;

  const paint = (txt, x, stops) => {
    for (let d = 16; d >= 1; d--) {
      g.fillStyle = '#6b3f06';
      g.fillText(txt, x + d * 0.6, y + d);
    }
    g.strokeStyle = '#0b1220';
    g.lineWidth = 18;
    g.strokeText(txt, x, y);
    const gr = g.createLinearGradient(0, y - 240, 0, y);
    stops.forEach(([p, col]) => gr.addColorStop(p, col));
    g.fillStyle = gr;
    g.fillText(txt, x, y);
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 3;
    g.strokeText(txt, x, y);
  };
  paint('VÓLEY', x0, [[0, '#fff6c2'], [0.35, '#ffd23f'], [0.7, '#f59e0b'], [1, '#b45309']]);
  paint('3D', x0 + w1 + gap, [[0, '#ffffff'], [0.45, '#bae6fd'], [1, '#38bdf8']]);
  return c;
}

/* ───────────────────────── Intro ───────────────────────── */

export function playIntro() {
  return new Promise((resolve) => {
    const params = new URLSearchParams(location.search);
    if (params.has('nointro')) {
      resolve();
      return;
    }
    let seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { /* nada */ }
    const plan = makePlan(seen);

    const canvas = document.createElement('canvas');
    canvas.id = 'intro-canvas';
    Object.assign(canvas.style, {
      position: 'fixed', inset: '0', width: '100%', height: '100%',
      zIndex: '99999', background: '#04070f', cursor: 'pointer'
    });
    document.body.appendChild(canvas);
    const g = canvas.getContext('2d');

    const logo = buildLogo();
    const shineCanvas = document.createElement('canvas');
    shineCanvas.width = logo.width;
    shineCanvas.height = logo.height;
    const sg = shineCanvas.getContext('2d');

    const rndM = seeded(7);
    const motes = Array.from({ length: 70 }, () => ({
      x: rndM() * W, y: rndM() * H, r: 1 + rndM() * 2.6, v: 15 + rndM() * 40, ph: rndM() * 6.28
    }));
    const rndS = seeded(21);
    const sparks = Array.from({ length: 150 }, () => ({
      a: rndS() * Math.PI * 2, sp: 250 + rndS() * 1000, size: 4 + rndS() * 9, life: 1.5 + rndS() * 1.3, hue: rndS()
    }));

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
    }
    resize();
    window.addEventListener('resize', resize);

    function base() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#04070f';
      g.fillRect(0, 0, canvas.width, canvas.height);
      const s = Math.min(canvas.width / W, canvas.height / H);
      g.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
    }

    function ambient(t, warm) {
      // rayos diagonales dorados
      for (let i = 0; i < 6; i++) {
        const x = ((i * 420 + t * (60 + i * 25)) % 2600) - 340;
        const w = 60 + i * 12;
        g.fillStyle = `rgba(250,204,21,${0.045 + warm * 0.05})`;
        g.beginPath();
        g.moveTo(x, -50);
        g.lineTo(x + w, -50);
        g.lineTo(x + w - 330, H + 50);
        g.lineTo(x - 330, H + 50);
        g.closePath();
        g.fill();
      }
      // polvo dorado
      motes.forEach((m) => {
        const y = (((m.y - t * m.v) % H) + H) % H;
        const x = m.x + Math.sin(t * 0.8 + m.ph) * 22;
        g.fillStyle = `rgba(253,224,71,${0.25 + 0.2 * Math.sin(t * 2 + m.ph)})`;
        g.beginPath();
        g.arc(x, y, m.r, 0, Math.PI * 2);
        g.fill();
      });
    }

    function vignette() {
      const v = g.createRadialGradient(W / 2, H / 2, 320, W / 2, H / 2, 1250);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.62)');
      g.fillStyle = v;
      g.fillRect(-1000, -1000, W + 2000, H + 2000);
    }

    function drawGate(s) {
      base();
      ambient(s, 0);
      vignette();
      g.textBaseline = 'middle';
      g.fillStyle = `rgba(253,230,138,${0.45 + 0.45 * Math.sin(s * 3.2)})`;
      g.font = `700 54px ${FONT}`;
      spaced(g, 'PRESIONÁ CUALQUIER TECLA', W / 2, H / 2 + 20, 10);
      g.fillStyle = 'rgba(250,204,21,0.5)';
      g.fillRect(W / 2 - 220, H / 2 + 70, 440, 3);
    }

    function drawBall(cx, cy, r, rot) {
      const glow = g.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 3);
      glow.addColorStop(0, 'rgba(253,224,71,0.55)');
      glow.addColorStop(1, 'rgba(253,224,71,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(cx, cy, r * 3, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.translate(cx, cy);
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fillStyle = '#fffbe8';
      g.fill();
      g.clip();
      g.strokeStyle = '#b45309';
      g.lineWidth = Math.max(2, r * 0.07);
      for (let k = 0; k < 3; k++) {
        g.save();
        g.rotate(rot + (k * Math.PI * 2) / 3);
        g.beginPath();
        g.arc(r * 1.05, 0, r * 0.95, Math.PI * 0.62, Math.PI * 1.38);
        g.stroke();
        g.restore();
      }
      g.restore();
      g.strokeStyle = 'rgba(180,83,9,0.8)';
      g.lineWidth = Math.max(2, r * 0.06);
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
    }

    function drawParade(t) {
      let idx = -1;
      for (let i = 0; i < plan.flashes.length; i++) if (t >= plan.flashes[i].start) idx = i;
      const f = plan.flashes[Math.max(0, idx)];
      const local = Math.max(0, t - f.start);
      const { team } = f;
      const pop = 1 - easeOutCubic(clamp(local / 0.12));

      // fondo teñido por la selección
      const bg = g.createRadialGradient(W / 2, H / 2, 50, W / 2, H / 2, 950);
      bg.addColorStop(0, rgba(team.color, 0.5));
      bg.addColorStop(1, rgba(team.color, 0));
      g.fillStyle = bg;
      g.fillRect(-1000, -1000, W + 2000, H + 2000);

      ambient(t, 0.2);

      // código gigante de fondo
      g.save();
      g.font = `italic 900 560px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const px = W / 2 - (local / f.dur - 0.5) * 140;
      g.fillStyle = rgba(team.accent, 0.07);
      g.fillText(team.code, px, 640);
      g.strokeStyle = rgba(team.color, 0.3);
      g.lineWidth = 3;
      g.strokeText(team.code, px, 640);
      g.restore();

      // banda diagonal
      g.fillStyle = rgba(team.color, 0.2);
      g.beginPath();
      g.moveTo(-100, 400);
      g.lineTo(W + 100, 250);
      g.lineTo(W + 100, 560);
      g.lineTo(-100, 720);
      g.closePath();
      g.fill();

      // camiseta
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.ellipse(W / 2, 770, 250, 28, 0, 0, Math.PI * 2);
      g.fill();
      const dir = idx % 2 === 0 ? 1 : -1;
      drawJersey(g, W / 2, 450, 560 * (1 + 0.14 * pop), team.color, team.accent, dir * 0.05 * pop);

      // nombre
      g.save();
      const name = team.name.toUpperCase();
      g.font = `italic 900 170px ${FONT}`;
      const maxW = 1500;
      const fit = Math.min(1, maxW / g.measureText(name).width);
      const slam = 1 + 0.35 * (1 - easeOutCubic(clamp(local / 0.1)));
      g.translate(W / 2, 930);
      g.scale(slam * fit, slam * fit);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = '#0b1220';
      g.lineWidth = 22;
      g.strokeText(name, 0, 0);
      g.fillStyle = '#ffffff';
      g.fillText(name, 0, 0);
      g.restore();
      g.fillStyle = rgba(team.accent, 1);
      g.fillRect(W / 2 - 260, 1018, 520, 8);

      // estela de velocidad + destello al cambiar
      const fl = 1 - clamp(local / 0.1);
      if (fl > 0) {
        const r = seeded(idx * 97 + 5);
        g.fillStyle = `rgba(255,255,255,${0.55 * fl})`;
        for (let i = 0; i < 9; i++) g.fillRect(-100, r() * H, W + 200, 2 + r() * 3);
        g.fillStyle = `rgba(255,255,255,${0.35 * fl})`;
        g.fillRect(-1000, -1000, W + 2000, H + 2000);
      }
    }

    function drawBuild(t) {
      const p = clamp((t - plan.tParadeEnd) / (plan.tImpact - plan.tParadeEnd));
      const bg = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 900);
      bg.addColorStop(0, `rgba(250,204,21,${0.1 + 0.3 * p})`);
      bg.addColorStop(1, 'rgba(250,204,21,0)');
      g.fillStyle = bg;
      g.fillRect(-1000, -1000, W + 2000, H + 2000);
      ambient(t, p);

      g.save();
      const r = seeded(Math.floor(t * 60));
      const amp = p * 14;
      g.translate((r() - 0.5) * amp, (r() - 0.5) * amp);
      // anillos que se cierran
      for (let k = 0; k < 4; k++) {
        const ph = (p * 3 + k / 4) % 1;
        const rr = 900 * (1 - ph);
        g.strokeStyle = `rgba(253,224,71,${(1 - rr / 900) * 0.55})`;
        g.lineWidth = 4;
        g.beginPath();
        g.arc(W / 2, H / 2 - 20, rr, 0, Math.PI * 2);
        g.stroke();
      }
      drawBall(W / 2, H / 2 - 20, 20 + 110 * easeOutCubic(p), t * 7);
      g.restore();
      if (p > 0.93) {
        g.fillStyle = `rgba(255,255,255,${(p - 0.93) * 8})`;
        g.fillRect(-1000, -1000, W + 2000, H + 2000);
      }
    }

    function drawImpact(t) {
      const q = t - plan.tImpact;
      g.save();
      if (q < 0.35) g.translate((Math.sin(q * 140)) * 22 * (1 - q / 0.35), (Math.cos(q * 170)) * 14 * (1 - q / 0.35));

      const glowA = 0.32 - clamp(q / 1.2) * 0.14;
      const bg = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 1000);
      bg.addColorStop(0, `rgba(250,204,21,${glowA})`);
      bg.addColorStop(1, 'rgba(250,204,21,0)');
      g.fillStyle = bg;
      g.fillRect(-1000, -1000, W + 2000, H + 2000);

      // rayos giratorios
      g.save();
      g.translate(W / 2, H / 2 - 20);
      g.rotate(q * 0.18);
      g.fillStyle = `rgba(253,224,71,${0.09 * clamp(q / 0.3)})`;
      for (let i = 0; i < 16; i++) {
        g.rotate((Math.PI * 2) / 16);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(1700, -55);
        g.lineTo(1700, 55);
        g.closePath();
        g.fill();
      }
      g.restore();
      ambient(t, 0.5);

      // ondas de choque
      for (let k = 0; k < 3; k++) {
        const u = clamp((q - k * 0.08) / 0.7);
        if (u <= 0 || u >= 1) continue;
        g.strokeStyle = `rgba(255,236,150,${0.65 * (1 - u)})`;
        g.lineWidth = 14 * (1 - u) + 2;
        g.beginPath();
        g.arc(W / 2, H / 2 - 20, 1400 * easeOutCubic(u), 0, Math.PI * 2);
        g.stroke();
      }

      // logo
      const u = clamp(q / 0.28);
      const sc = 2.6 + (1 - 2.6) * easeOutBack(u);
      const idle = q > 0.3 ? 1 + 0.01 * Math.sin(q * 2) : 1;
      const bob = q > 0.3 ? Math.sin(q * 2) * 4 : 0;
      g.save();
      g.globalAlpha = clamp(q / 0.06);
      g.translate(W / 2, H / 2 - 40 + bob);
      const fitLogo = Math.min(1, 1760 / logo.width);
      g.scale(sc * idle * fitLogo, sc * idle * fitLogo);
      g.drawImage(logo, -logo.width / 2, -logo.height / 2);
      const sq = (q - 0.45) / 0.6;
      if (sq > 0 && sq < 1) {
        sg.clearRect(0, 0, logo.width, logo.height);
        sg.globalCompositeOperation = 'source-over';
        sg.drawImage(logo, 0, 0);
        sg.globalCompositeOperation = 'source-atop';
        const bx = -300 + sq * (logo.width + 600);
        const band = sg.createLinearGradient(bx - 120, 0, bx + 120, 0);
        band.addColorStop(0, 'rgba(255,255,255,0)');
        band.addColorStop(0.5, 'rgba(255,255,255,0.9)');
        band.addColorStop(1, 'rgba(255,255,255,0)');
        sg.fillStyle = band;
        sg.fillRect(0, 0, logo.width, logo.height);
        g.drawImage(shineCanvas, -logo.width / 2, -logo.height / 2);
      }
      g.restore();

      // chispas doradas (posición en forma cerrada: reproducible)
      sparks.forEach((s) => {
        if (q >= s.life) return;
        const k = 1.8;
        const e = (1 - Math.exp(-k * q)) / k;
        const x = W / 2 + Math.cos(s.a) * s.sp * e;
        const y = H / 2 - 20 + Math.sin(s.a) * s.sp * e + 0.5 * 700 * q * q;
        const al = 1 - q / s.life;
        g.fillStyle = s.hue > 0.5 ? `rgba(253,224,71,${al})` : `rgba(255,247,200,${al})`;
        g.save();
        g.translate(x, y);
        g.rotate(q * 6 + s.a);
        g.fillRect(-s.size / 2, -s.size / 2, s.size, s.size * 0.6);
        g.restore();
      });

      // subtítulo
      const ta = clamp((q - 0.5) / 0.4);
      if (ta > 0) {
        g.fillStyle = `rgba(253,230,138,${ta})`;
        g.font = `700 54px ${FONT}`;
        g.textBaseline = 'middle';
        spaced(g, 'COPA MUNDIAL ARCADE', W / 2, 850, 18 + (1 - ta) * 20);
        g.fillStyle = `rgba(250,204,21,${ta * 0.8})`;
        const lw = 700 * easeOutCubic(ta);
        g.fillRect(W / 2 - lw / 2, 892, lw, 4);
      }
      g.restore();

      // flash del golpe
      if (q < 0.5) {
        g.fillStyle = `rgba(255,244,200,${0.95 * Math.pow(1 - q / 0.5, 2)})`;
        g.fillRect(-1000, -1000, W + 2000, H + 2000);
      }
    }

    function drawFrame(t) {
      base();
      if (t < plan.pre) {
        // arranque: barrido de luz dorada sobre fondo oscuro
        ambient(t, 0);
        const w = 1400 * easeOutCubic(clamp(t / plan.pre));
        const lg = g.createLinearGradient(W / 2 - w / 2, 0, W / 2 + w / 2, 0);
        lg.addColorStop(0, 'rgba(250,204,21,0)');
        lg.addColorStop(0.5, 'rgba(255,240,170,0.9)');
        lg.addColorStop(1, 'rgba(250,204,21,0)');
        g.fillStyle = lg;
        g.fillRect(W / 2 - w / 2, H / 2 - 2, w, 4);
      } else if (t < plan.tParadeEnd) {
        drawParade(t);
      } else if (t < plan.tImpact) {
        drawBuild(t);
      } else {
        drawImpact(t);
      }
      vignette();
      if (t > 0.4 && t < plan.tFadeStart) {
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.font = `700 24px ${FONT}`;
        g.textAlign = 'right';
        g.textBaseline = 'alphabetic';
        g.fillText('CUALQUIER TECLA PARA SALTAR', W - 40, H - 36);
      }
    }

    /* ── control ── */
    let phase = 'gate';
    let t0 = 0;
    let guardUntil = 0;
    let music = null;
    let raf = 0;
    let done = false;
    const gateStart = performance.now();

    function startIntro() {
      phase = 'play';
      const ctx = sfx.enabled && sfx.musicEnabled ? sfx._ensure() : null;
      if (ctx) {
        try {
          music = buildMusic(ctx, ctx.currentTime + 0.12, plan);
        } catch (err) {
          console.warn('Intro sin audio:', err);
        }
      }
      t0 = performance.now() + 120;
      guardUntil = performance.now() + 300;
      try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* nada */ }
    }

    function end() {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointer);
      if (music) music.stop();
      canvas.style.transition = 'opacity .35s';
      canvas.style.opacity = '0';
      setTimeout(() => {
        canvas.remove();
        resolve();
      }, 380);
    }

    function trigger() {
      if (phase === 'gate') startIntro();
      else if (performance.now() > guardUntil) end();
    }
    function onKey(e) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      trigger();
    }
    function onPointer(e) {
      e.preventDefault();
      trigger();
    }
    window.addEventListener('keydown', onKey, true);
    canvas.addEventListener('pointerdown', onPointer);

    function loop() {
      if (done) return;
      const now = performance.now();
      if (phase === 'gate') {
        drawGate((now - gateStart) / 1000);
      } else {
        const t = (now - t0) / 1000;
        if (t >= plan.tEnd) {
          end();
          return;
        }
        drawFrame(Math.max(0, t));
        canvas.style.opacity = String(1 - clamp((t - plan.tFadeStart) / 0.5));
      }
      raf = requestAnimationFrame(loop);
    }

    if (params.has('introdebug')) {
      // Solo pruebas: window.__introFrame(t) dibuja el cuadro en el segundo t
      window.__introPlan = plan;
      window.__introFrame = (t) => {
        canvas.style.opacity = '1';
        drawFrame(t);
      };
      window.__introGate = (s) => drawGate(s);
      return;
    }
    raf = requestAnimationFrame(loop);
  });
}
