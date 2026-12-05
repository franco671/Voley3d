import * as THREE from 'three';
import {
  createScene,
  createPlayerMesh,
  PLAYER_APPEARANCE_PROFILES,
  HALF_W,
  HALF_L,
  NET_HEIGHT,
  BALL_RADIUS
} from './scene.js';
import { sfx } from './audio.js';
import { NATIONS, getNationById, getNationStats } from './teams.js';
import { Tournament, KNOCKOUT_LABELS } from './tournament.js';
import { playIntro } from './intro.js';
import {
  animateModularPlayer,
  animateModularMenuPreview,
  animateModularIntroPlayer
} from './modular-animations.js';

const GRAVITY = -16.5;

const DIFFICULTY = {
  easy:   { speed: 5.0, error: 0.95, spikeProb: 0.25 },
  normal: { speed: 6.8, error: 0.45, spikeProb: 0.60 },
  hard:   { speed: 8.6, error: 0.15, spikeProb: 0.90 }
};

// DOM refs
const container = document.getElementById('game-container');
const hudTop = document.getElementById('hud-top');
const hudBottom = document.getElementById('hud-bottom');
const badgePlayerEl = document.getElementById('badge-player');
const badgeCpuEl = document.getElementById('badge-cpu');
const setsPlayerEl = document.getElementById('sets-player');
const setsCpuEl = document.getElementById('sets-cpu');
const scorePlayerEl = document.getElementById('score-player');
const scoreCpuEl = document.getElementById('score-cpu');
const modeLabelEl = document.getElementById('match-mode-label');
const calloutEl = document.getElementById('callout');
const serveBarWrap = document.getElementById('serve-bar-wrap');
const serveLabelEl = document.getElementById('serve-label');
const serveBarFill = document.getElementById('serve-bar-fill');
const windPillEl = document.getElementById('wind-pill');
const touchControlsEl = document.getElementById('touch-controls');
const touchJoyEl = document.getElementById('touch-joy');
const touchKnobEl = document.getElementById('touch-knob');
const tbtnJump = document.getElementById('tbtn-jump');
const tbtnFeint = document.getElementById('tbtn-feint');
const tbtnDive = document.getElementById('tbtn-dive');
const tbtnSwitch = document.getElementById('tbtn-switch');

const overlay = document.getElementById('overlay');
const menuConfig = document.getElementById('menu-config');
const menuConfigBack = document.getElementById('menu-config-back');
const menuTimeToggle = document.getElementById('menu-time-toggle');
const menuSoundToggle = document.getElementById('menu-sound-toggle');
const menuSettingsShortcut = document.getElementById('menu-settings-shortcut');
const menuQuickButton = document.getElementById('menu-quick');
const menuQuickEdit = document.getElementById('menu-quick-edit');
const menuMatchupPill = document.getElementById('menu-matchup-pill');
const menuTournamentButton = document.getElementById('menu-tournament');
const menuTournBadge = document.getElementById('menu-tourn-badge');
const menuPracticeButton = document.getElementById('menu-practice');
const menuTwoPlayerButton = document.getElementById('menu-two-player');
const menuSettingsButton = document.getElementById('menu-settings');
const modalTitle = document.getElementById('modal-title');
const modalSubtitle = document.getElementById('modal-subtitle');
const modalSetup = document.getElementById('modal-setup');
const nationSelect = document.getElementById('nation-select');
const oppSelect = document.getElementById('opp-select');
const groupOppEl = document.getElementById('group-opp');
const oppLabelEl = document.getElementById('opp-label');
const groupSetsEl = document.getElementById('group-sets');
const groupTimeEl = document.getElementById('group-time');
const groupDiffEl = document.getElementById('group-diff');
const groupNamesEl = document.getElementById('group-names');
const nameP1Input = document.getElementById('name-p1');
const nameP2Input = document.getElementById('name-p2');
const modalStatsEl = document.getElementById('modal-stats');
const btnPlay = document.getElementById('btn-play');
const btnContinueTourn = document.getElementById('btn-continue-tourn');
const btnResume = document.getElementById('btn-resume');
const btnMusic = document.getElementById('btn-music');
const btnSound = document.getElementById('btn-sound');
const btnMenu = document.getElementById('btn-menu');
const matchIntro = document.getElementById('match-intro');
const introFormat = document.getElementById('intro-format');
const introHomeFlag = document.getElementById('intro-home-flag');
const introHomeName = document.getElementById('intro-home-name');
const introHomeCode = document.getElementById('intro-home-code');
const introHomeSide = document.getElementById('intro-home-side');
const introAwayFlag = document.getElementById('intro-away-flag');
const introAwayName = document.getElementById('intro-away-name');
const introAwayCode = document.getElementById('intro-away-code');
const introAwaySide = document.getElementById('intro-away-side');
const btnIntroBack = document.getElementById('btn-intro-back');
const btnIntroPlay = document.getElementById('btn-intro-play');

// Tournament DOM
const tournOverlay = document.getElementById('tournament-overlay');
const tournHeading = document.getElementById('tourn-heading');
const tournSub = document.getElementById('tourn-sub');
const tournContent = document.getElementById('tourn-content');
const tournNextBox = document.getElementById('tourn-next-box');
const tournNextLabel = document.getElementById('tourn-next-label');
const tournNextMatch = document.getElementById('tourn-next-match');
const btnTournPlay = document.getElementById('btn-tourn-play');
const btnTournSim = document.getElementById('btn-tourn-sim');
const btnTournExit = document.getElementById('btn-tourn-exit');

// Populate nation dropdowns
const randomOpt = document.createElement('option');
randomOpt.value = 'random';
randomOpt.textContent = '🎲 Aleatorio';
oppSelect.appendChild(randomOpt);

NATIONS.forEach((n) => {
  const opt = document.createElement('option');
  opt.value = n.id;
  opt.textContent = `${n.flag} ${n.name}`;
  nationSelect.appendChild(opt);
  oppSelect.appendChild(opt.cloneNode(true));
});

const {
  scene,
  camera,
  renderer,
  ballMesh,
  targetRing,
  landingRing,
  trail,
  netGroup,
  referee,
  spawnSand,
  updateParticles,
  triggerNetHit,
  setTimeOfDay,
  setGraphicsQuality,
  setMatchFlags,
  setBallSkin,
  triggerImpact,
  triggerLandingMark,
  updateLedBoard,
  spawnConfetti
} = createScene(container);

const CPU_NAMES = ['Mateo', 'Lucas', 'Thiago', 'Bruno', 'Nicolás', 'Martín', 'Santi', 'Leo', 'Fede', 'Gabi', 'Tomi', 'Rafa'];

let slowMoTimer = 0;
let hitstopTimer = 0;
let fovPunch = 0;
let entranceTimer = 0;
let refSignal = { type: 'none', winner: null, timer: 0 };
let serveRotPlayer = 0;
let serveRotCpu = 0;
let lastServeTeam = null;
let activeServer = null;

// Match & Mode Config
let selectedMode = '2v2'; // '1v1' | '2v2' | '2p' | 'tournament' | 'practice'
let selectedFormat = '1x15'; // '1x15' | '3x21'
let selectedTime = 'day'; // 'day' | 'sunset' | 'night'
let selectedBall = 'classic';
let graphicsQuality = (window.innerWidth < 768 || navigator.hardwareConcurrency <= 4) ? 'medium' : 'high';
let diffKey = 'normal';
let playerNation = NATIONS[0];
let oppNation = NATIONS[1];

let tournament = null;
let tournGroupTab = 'my'; // 'my' | 'all'
let matchConfig = {
  teamMode: '2v2', // '1v1' | '2v2'
  is2PLocal: false,
  isCoop2P: false,
  isTournament: false,
  isPractice: false,
  pointsPerSet: 15,
  maxSets: 1,
  allowDraw: false
};

const SAVE_KEY = 'voley3d_save_v1';
let saveData = {
  soundEnabled: true,
  musicEnabled: true,
  diffKey: 'normal',
  playerNationId: 'arg',
  timeOfDay: 'day',
  graphicsQuality,
  selectedBall: 'classic',
  unlockedBalls: ['classic'],
  titles: {},
  wins: 0,
  losses: 0,
  tournament: null
};

function updateBallSelectorUI() {
  const unlocked = new Set(saveData.unlockedBalls || ['classic']);
  document.querySelectorAll('#ball-select button').forEach((btn) => {
    const id = btn.dataset.ball;
    const isUnlocked = unlocked.has(id);
    btn.disabled = !isUnlocked;
    btn.classList.toggle('locked', !isUnlocked);
    btn.classList.toggle('active', id === selectedBall);
  });
}

function unlockBallSkin(skinId, label) {
  if (!Array.isArray(saveData.unlockedBalls)) saveData.unlockedBalls = ['classic'];
  if (!saveData.unlockedBalls.includes(skinId)) {
    saveData.unlockedBalls.push(skinId);
    updateBallSelectorUI();
    showCallout(`¡PELOTA ${label.toUpperCase()} DESBLOQUEADA!`, 1.4);
  }
}

function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    saveData = { ...saveData, ...parsed };
    sfx.enabled = saveData.soundEnabled !== false;
    sfx.musicEnabled = saveData.musicEnabled !== false;
    btnSound.textContent = sfx.enabled ? '🔊' : '🔇';
    btnMusic.classList.toggle('muted', !sfx.musicEnabled);
    if (DIFFICULTY[saveData.diffKey]) diffKey = saveData.diffKey;
    if (saveData.playerNationId) nationSelect.value = saveData.playerNationId;
    if (saveData.timeOfDay) selectedTime = saveData.timeOfDay;
    if (saveData.graphicsQuality === 'low' || saveData.graphicsQuality === 'medium' || saveData.graphicsQuality === 'high') {
      graphicsQuality = saveData.graphicsQuality;
    }
    if (!Array.isArray(saveData.unlockedBalls) || !saveData.unlockedBalls.includes('classic')) {
      saveData.unlockedBalls = ['classic'];
    }
    if (saveData.selectedBall && saveData.unlockedBalls.includes(saveData.selectedBall)) {
      selectedBall = saveData.selectedBall;
    }
    if (saveData.tournament && saveData.tournament.stage !== 'champion' && saveData.tournament.stage !== 'eliminated') {
      const restored = new Tournament(saveData.tournament.playerNationId, saveData.tournament.pointsPerSet);
      Object.assign(restored, saveData.tournament);
      tournament = restored;
      btnContinueTourn.classList.remove('hidden');
    }
  } catch {
    // Ignore corrupted storage
  }
}

function persistSaveData() {
  try {
    saveData.soundEnabled = sfx.enabled;
    saveData.musicEnabled = sfx.musicEnabled;
    saveData.diffKey = diffKey;
    saveData.playerNationId = nationSelect.value;
    saveData.timeOfDay = selectedTime;
    saveData.graphicsQuality = graphicsQuality;
    saveData.selectedBall = selectedBall;
    saveData.tournament = tournament && (tournament.stage === 'groups' || tournament.stage === 'knockout')
      ? {
          playerNationId: tournament.playerNationId,
          pointsPerSet: tournament.pointsPerSet,
          isCoop: Boolean(tournament.isCoop),
          stage: tournament.stage,
          groupRound: tournament.groupRound,
          knockoutRound: tournament.knockoutRound,
          groups: tournament.groups,
          bracket: tournament.bracket
        }
      : null;
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    btnContinueTourn.classList.toggle('hidden', !saveData.tournament);
  } catch {
    // Ignore storage quota errors
  }
}

let matchStats = {
  player: { aces: 0, spikes: 0, blocks: 0, saves: 0 },
  cpu: { aces: 0, spikes: 0, blocks: 0, saves: 0 }
};
let serveBarPower = 0.5;
let isServeAceCandidate = false;
let replayBuffer = [];
let replayActive = false;
let replayCursor = 0;

// Runtime State
let state = 'menu'; // 'menu' | 'serve' | 'rally' | 'pointPause' | 'gameover'
let paused = false;

let scorePlayer = 0;
let scoreCpu = 0;
let setsPlayer = 0;
let setsCpu = 0;
let currentSet = 1;

let serveTeam = 'player';
let lastTouchTeam = 'player';
let lastTouchPlayer = null;
let lastPointWinner = null;
let sideTouches = 0;
let pointPauseTimer = 0;
let cpuServeTimer = 0;
let serveOscTime = 0;
let shakeAmount = 0;
let calloutTimer = 0;
let trailTick = 0;

const keys = {};
const touchAxes = { x: 0, y: 0 };
const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
let wind = { x: 0, z: 0 };

function rollBeachWind(isPractice = false) {
  if (isPractice) {
    wind = { x: 0, z: 0 };
  } else {
    const angle = Math.random() * Math.PI * 2;
    const mag = 0.35 + Math.random() * 1.45;
    wind = { x: Math.cos(angle) * mag, z: Math.sin(angle) * mag };
  }
  const kmh = Math.round(Math.hypot(wind.x, wind.z) * 10);
  if (kmh === 0) {
    windPillEl.textContent = '💨 0 km/h';
    return;
  }
  const dir = Math.abs(wind.x) > Math.abs(wind.z) * 1.6
    ? (wind.x > 0 ? '➡' : '⬅')
    : Math.abs(wind.z) > Math.abs(wind.x) * 1.6
      ? (wind.z > 0 ? '⬇' : '⬆')
      : (wind.x > 0 ? (wind.z > 0 ? '↘' : '↗') : (wind.z > 0 ? '↙' : '↖'));
  windPillEl.textContent = `💨 ${dir} ${kmh} km/h`;
}

const padAxes = [
  { x: 0, y: 0 },
  { x: 0, y: 0 }
];
const prevPadBtns = [{}, {}];
let activePlayerIdx = 0;

function getMoveInputAxes(controlType) {
  let sx = 0;
  let sy = 0;
  if (controlType === 'p1') {
    const useArrows = !matchConfig.is2PLocal && !matchConfig.isCoop2P;
    sx = (keys['KeyD'] || (useArrows && keys['ArrowRight']) ? 1 : 0) -
         (keys['KeyA'] || (useArrows && keys['ArrowLeft']) ? 1 : 0);
    sy = (keys['KeyS'] || (useArrows && keys['ArrowDown']) ? 1 : 0) -
         (keys['KeyW'] || (useArrows && keys['ArrowUp']) ? 1 : 0);
    if (Math.abs(padAxes[0].x) > 0.2) sx = padAxes[0].x;
    if (Math.abs(padAxes[0].y) > 0.2) sy = padAxes[0].y;
    if (Math.abs(touchAxes.x) > 0.12) sx = touchAxes.x;
    if (Math.abs(touchAxes.y) > 0.12) sy = touchAxes.y;
  } else if (controlType === 'p2') {
    sx = (keys['ArrowRight'] ? 1 : 0) - (keys['ArrowLeft'] ? 1 : 0);
    sy = (keys['ArrowDown'] ? 1 : 0) - (keys['ArrowUp'] ? 1 : 0);
    if (Math.abs(padAxes[1].x) > 0.2) sx = padAxes[1].x;
    if (Math.abs(padAxes[1].y) > 0.2) sy = padAxes[1].y;
  }

  if (matchConfig.is2PLocal) {
    // Side-view camera at +X: screen right = -Z, screen left = +Z, screen up = -X, screen down = +X
    return { moveX: sy, moveZ: -sx };
  }
  return { moveX: sx, moveZ: sy };
}

function pollGamepads() {
  const pads = navigator.getGamepads?.();
  if (!pads) return;
  [0, 1].forEach((slot) => {
    const pad = pads[slot];
    if (!pad) {
      padAxes[slot].x = 0;
      padAxes[slot].y = 0;
      return;
    }
    padAxes[slot].x = Math.abs(pad.axes[0] || 0) > 0.2 ? pad.axes[0] : 0;
    padAxes[slot].y = Math.abs(pad.axes[1] || 0) > 0.2 ? pad.axes[1] : 0;

    const targetPlayer = slot === 0
      ? players[activePlayerIdx]
      : ((matchConfig.is2PLocal || matchConfig.isCoop2P) ? players.find((p) => p.controlType === 'p2') : null);
    if (!targetPlayer || paused || state === 'menu' || matchIntroActive) return;

    const pressed = (idx) => Boolean(pad.buttons[idx]?.pressed);
    const justPressed = (idx) => pressed(idx) && !prevPadBtns[slot][idx];

    if (justPressed(0)) triggerPlayerJumpOrAction(targetPlayer, false); // A / Cross
    if (justPressed(1)) triggerPlayerJumpOrAction(targetPlayer, true);  // B / Circle (Feint)
    if (justPressed(2) || justPressed(5)) triggerDive(targetPlayer, slot === 1); // X / RB (Dive)
    if (slot === 0 && justPressed(3)) switchActivePlayer(); // Y (Switch 2v2)

    [0, 1, 2, 3, 5].forEach((idx) => { prevPadBtns[slot][idx] = pressed(idx); });
  });
}

const ball = {
  x: 0, y: 2.0, z: 6.5,
  vx: 0, vy: 0, vz: 0,
  isSpiked: false,
  isSuperSpike: false,
  isFloatServe: false,
  hitCooldown: 0
};

let players = [];
let introPlayers = [];
let menuPreviewPlayers = [];
let menuRallyTime = 0;
let menuRallyLeg = -1;
let matchIntroActive = false;
let introSequenceStart = 0;
let pendingMatchConfig = null;
let introBackTarget = 'menu';
let introHudWasVisible = false;
let gameOverTimeout = null;

function createMenuPreviewPlayers() {
  if (menuPreviewPlayers.length) return;
  const arg = getNationById('arg');
  const bra = getNationById('bra');
  const lineup = [
    { nation: arg, team: 'player', x: 0.45, z: 4.35, number: '7', profile: 0 },
    { nation: bra, team: 'cpu', x: 3.15, z: 1.55, number: '10', profile: 1 }
  ];

  lineup.forEach(({ nation, team, x, z, number, profile }) => {
    const visual = createPlayerMesh(scene, nation.color, nation.accent, number, PLAYER_APPEARANCE_PROFILES[profile]);
    visual.activeRing.visible = false;
    visual.root.scale.set(0.92, 0.92 * visual.heightScale, 0.92);
    visual.root.position.set(x, 0, z);
    menuPreviewPlayers.push({
      team,
      homeX: x,
      homeZ: z,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      diveTimer: 0,
      swingTimer: 0,
      landSquash: 0,
      animType: 'idle',
      runPhase: 0,
      visual
    });
  });

  menuRallyTime = 0;
  menuRallyLeg = -1;
  ballMesh.visible = true;
}

function updateMenuPreview(dt) {
  if (menuPreviewPlayers.length < 2) return;
  menuRallyTime += dt;

  // 5.2s repeating serve & receive practice drill on the right side of the court
  const cycle = 5.2;
  const t = menuRallyTime % cycle;
  const cycleIdx = Math.floor(menuRallyTime / cycle);
  const p0 = menuPreviewPlayers[0]; // Server / setter
  const p1 = menuPreviewPlayers[1]; // Receiver / passer

  // Determine target positions for each player across the 4 phases
  let p0TargetX = 0.55; let p0TargetZ = 4.35;
  let p1TargetX = 3.15; let p1TargetZ = 1.55;
  let previewState = 'rally';
  let previewServer = null;

  if (t < 0.55) {
    // Phase 0: Ready to serve
    previewState = 'serve';
    previewServer = p0;
    ballMesh.position.set(p0.x + 0.14, 1.18, p0.z - 0.34);
  } else if (t < 1.18) {
    // Phase 1: Serve toss
    previewState = 'serveToss';
    previewServer = p0;
    const u = (t - 0.55) / 0.63;
    const arc = Math.sin(u * Math.PI);
    ballMesh.position.set(p0.x + 0.08, 1.25 + arc * 1.65, p0.z - 0.36);
    if (menuRallyLeg !== cycleIdx * 10 + 1) {
      menuRallyLeg = cycleIdx * 10 + 1;
      p0.animType = 'serveToss';
      p0.swingTimer = 0.60;
    }
  } else if (t < 2.35) {
    // Phase 2: Serve strike -> Player 1 runs in to receive with a forearm bump
    const u = (t - 1.18) / 1.17;
    p1TargetX = 2.55;
    p1TargetZ = 2.05;
    if (menuRallyLeg !== cycleIdx * 10 + 2) {
      menuRallyLeg = cycleIdx * 10 + 2;
      p0.animType = 'serveHit';
      p0.swingTimer = 0.48;
    }
    const eased = u * u * (3 - 2 * u);
    const arc = Math.sin(u * Math.PI);
    ballMesh.position.set(
      THREE.MathUtils.lerp(0.60, 2.55, eased),
      THREE.MathUtils.lerp(2.25, 1.05, u) + arc * 1.25,
      THREE.MathUtils.lerp(4.0, 2.05, eased)
    );
  } else if (t < 3.70) {
    // Phase 3: Player 1 bumps high pass -> Player 0 jogs forward to set
    const u = (t - 2.35) / 1.35;
    p0TargetX = 1.25;
    p0TargetZ = 2.55;
    p1TargetX = 2.55;
    p1TargetZ = 2.05;
    if (menuRallyLeg !== cycleIdx * 10 + 3) {
      menuRallyLeg = cycleIdx * 10 + 3;
      p1.animType = 'bump';
      p1.swingTimer = 0.36;
    }
    const eased = u * u * (3 - 2 * u);
    const arc = Math.sin(u * Math.PI);
    ballMesh.position.set(
      THREE.MathUtils.lerp(2.55, 1.25, eased),
      THREE.MathUtils.lerp(1.05, 1.95, u) + arc * 1.45,
      THREE.MathUtils.lerp(2.05, 2.55, eased)
    );
  } else {
    // Phase 4: Player 0 sets back -> Player 1 bumps back to serve line while Player 0 resets
    const u = (t - 3.70) / 1.50;
    p0TargetX = 0.55;
    p0TargetZ = 4.35;
    p1TargetX = 3.15;
    p1TargetZ = 1.55;
    if (menuRallyLeg !== cycleIdx * 10 + 4) {
      menuRallyLeg = cycleIdx * 10 + 4;
      p0.animType = 'set';
      p0.swingTimer = 0.36;
    }
    const eased = u * u * (3 - 2 * u);
    const arc = Math.sin(u * Math.PI);
    ballMesh.position.set(
      THREE.MathUtils.lerp(1.25, 0.70, eased),
      THREE.MathUtils.lerp(1.95, 1.25, u) + arc * 1.15,
      THREE.MathUtils.lerp(2.55, 4.00, eased)
    );
  }

  ballMesh.visible = true;
  ballMesh.rotation.x += dt * 1.4;
  ballMesh.rotation.z += dt * 1.9;

  const stepPreviewPlayer = (pl, tx, tz) => {
    const dx = tx - pl.x;
    const dz = tz - pl.z;
    const dist = Math.hypot(dx, dz);
    const maxSpeed = 3.6;
    const desiredVx = dist > 0.06 ? (dx / dist) * Math.min(maxSpeed, dist * 4.5) : 0;
    const desiredVz = dist > 0.06 ? (dz / dist) * Math.min(maxSpeed, dist * 4.5) : 0;
    const blend = 1 - Math.exp(-10 * dt);
    pl.vx = THREE.MathUtils.lerp(pl.vx, desiredVx, blend);
    pl.vz = THREE.MathUtils.lerp(pl.vz, desiredVz, blend);
    pl.x += pl.vx * dt;
    pl.z += pl.vz * dt;
    const spd = Math.hypot(pl.vx, pl.vz);
    if (spd > 0.25) pl.runPhase += dt * (4.8 + spd * 1.5);
    if (pl.swingTimer > 0) pl.swingTimer = Math.max(0, pl.swingTimer - dt);

    animateModularPlayer(pl, {
      dt,
      state: previewState,
      activeServer: previewServer,
      replayActive: false,
      lastPointWinner: null,
      ballX: ballMesh.position.x,
      ballY: ballMesh.position.y,
      ballZ: ballMesh.position.z,
      nowSec: menuRallyTime
    });
  };

  stepPreviewPlayer(p0, p0TargetX, p0TargetZ);
  stepPreviewPlayer(p1, p1TargetX, p1TargetZ);
}

createMenuPreviewPlayers();

function makePlayer(team, controlType, homeX, homeZ, jersey, accent, numStr, playerName = '') {
  const appearance = PLAYER_APPEARANCE_PROFILES[players.length % PLAYER_APPEARANCE_PROFILES.length];
  const visual = createPlayerMesh(scene, jersey, accent, numStr, appearance);
  visual.body.rotation.y = team === 'player' ? Math.PI : 0;
  return {
    name: playerName,
    team,
    controlType, // 'p1' | 'p2' | 'ai'
    homeX,
    homeZ,
    x: homeX,
    y: 0,
    z: homeZ,
    vx: 0,
    vy: 0,
    vz: 0,
    wasAirborne: false,
    diveTimer: 0,
    swingTimer: 0,
    landSquash: 0,
    animType: 'idle',
    animVariant: 0,
    hitWindow: 0,
    feintWindow: 0,
    runPhase: 0,
    visual
  };
}

function rebuildTeams() {
  players.forEach((p) => {
    scene.remove(p.visual.root);
  });
  players = [];

  const p1Name = (nameP1Input?.value || '').trim() || 'Pablo';
  const p2Name = (nameP2Input?.value || '').trim() || 'Juan';
  const shuffledCpu = [...CPU_NAMES].sort(() => Math.random() - 0.5);

  if (matchConfig.is2PLocal) {
    players.push(makePlayer('player', 'p1', 0, 4.4, playerNation.color, playerNation.accent, '1', p1Name));
    players.push(makePlayer('cpu', 'p2', 0, -4.4, oppNation.color, oppNation.accent, '2', p2Name));
  } else if (matchConfig.teamMode === '1v1') {
    players.push(makePlayer('player', 'p1', 0, 4.4, playerNation.color, playerNation.accent, '1', p1Name));
    players.push(makePlayer('cpu', 'ai', 0, -4.4, oppNation.color, oppNation.accent, '9', shuffledCpu[0]));
  } else if (matchConfig.isCoop2P) {
    players.push(makePlayer('player', 'p1', -1.9, 4.6, playerNation.color, playerNation.accent, '1', p1Name));
    players.push(makePlayer('player', 'p2', 1.9, 2.8, playerNation.color, playerNation.accent, '7', p2Name));
    players.push(makePlayer('cpu', 'ai', -1.9, -4.4, oppNation.color, oppNation.accent, '4', shuffledCpu[0]));
    players.push(makePlayer('cpu', 'ai', 1.9, -2.6, oppNation.color, oppNation.accent, '9', shuffledCpu[1]));
  } else {
    players.push(makePlayer('player', 'p1', -1.9, 4.6, playerNation.color, playerNation.accent, '1', p1Name));
    players.push(makePlayer('player', 'ai', 1.9, 2.8, playerNation.color, playerNation.accent, '7', shuffledCpu[0]));
    players.push(makePlayer('cpu', 'ai', -1.9, -4.4, oppNation.color, oppNation.accent, '4', shuffledCpu[1]));
    players.push(makePlayer('cpu', 'ai', 1.9, -2.6, oppNation.color, oppNation.accent, '9', shuffledCpu[2]));
  }
  activePlayerIdx = 0;
  updateActiveRing();
}

function updateActiveRing() {
  players.forEach((p, idx) => {
    p.visual.activeRing.visible =
      p.controlType === 'p2' ||
      (p.team === 'player' && (matchConfig.isCoop2P || idx === activePlayerIdx));
  });
}

function clearIntroPlayers() {
  introPlayers.forEach(({ visual }) => {
    scene.remove(visual.root);
    visual.root.traverse((node) => {
      if (!node.isMesh) return;
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => {
        material?.map?.dispose();
        material?.dispose();
      });
    });
  });
  introPlayers = [];
}

function makeIntroPlayer(nation, side, number, slot = 0, playersPerSide = 1) {
  const appearanceIndex = side < 0 ? slot : slot + 2;
  const appearance = PLAYER_APPEARANCE_PROFILES[appearanceIndex];
  const teamCenterX = side * (playersPerSide === 2 ? 2.25 : 2.05);
  const lineupX = playersPerSide === 2 ? (slot === 0 ? -0.62 : 0.62) : 0;
  const lineupZ = playersPerSide === 2 ? (slot === 0 ? 2.55 : 2.78) : 2.65;
  const phase = (side < 0 ? 0 : Math.PI * 0.68) + slot * Math.PI * 0.72;
  const baseX = teamCenterX + lineupX;

  const visual = createPlayerMesh(scene, nation.color, nation.accent, number, appearance);
  visual.activeRing.visible = false;
  const size = playersPerSide === 2 ? 0.86 : 1.0;
  visual.root.position.set(baseX, 0, lineupZ);
  visual.root.scale.set(size, size * visual.heightScale, size);
  visual.root.rotation.y = side < 0 ? 0.22 : -0.22;
  introPlayers.push({ visual, side, phase, baseX, baseZ: lineupZ });
}

function rebuildIntroPlayers(cfg) {
  clearIntroPlayers();
  if (!cfg) return;
  const playersPerSide = cfg.teamMode === '2v2' && !cfg.is2PLocal ? 2 : 1;
  for (let slot = 0; slot < playersPerSide; slot += 1) {
    makeIntroPlayer(playerNation, -1, slot === 0 ? '1' : '7', slot, playersPerSide);
    makeIntroPlayer(oppNation, 1, slot === 0 ? '1' : '9', slot, playersPerSide);
  }
}

function updateIntroPreviews(dt = 0.016) {
  const elapsed = Math.max(0, (performance.now() - introSequenceStart) * 0.001);
  const moveDuration = 2.2;
  const movementIndex = Math.floor(elapsed / moveDuration) % 5;
  const movementProgress = (elapsed % moveDuration) / moveDuration;
  const intensity = Math.sin(movementProgress * Math.PI);
  const rhythm = Math.sin(movementProgress * Math.PI * 2);

  introPlayers.forEach(({ visual, side, phase, baseX, baseZ }) => {
    animateModularIntroPlayer(visual, {
      dt,
      side,
      phase,
      baseX,
      baseZ,
      movementIndex,
      intensity,
      rhythm
    });
  });
}

async function openMatchIntro(cfg, backTarget = 'menu') {
  pendingMatchConfig = cfg;
  introBackTarget = backTarget;
  introHudWasVisible = !hudTop.classList.contains('hidden');
  introHomeFlag.textContent = playerNation.flag;
  introHomeName.textContent = playerNation.name;
  introHomeCode.textContent = playerNation.code;
  introAwayFlag.textContent = oppNation.flag;
  introAwayName.textContent = oppNation.name;
  introAwayCode.textContent = oppNation.code;
  introHomeSide.textContent = cfg.isCoop2P ? 'J1 + J2 (CO-OP)' : (cfg.is2PLocal ? 'JUGADOR 1' : 'LOCAL');
  introAwaySide.textContent = cfg.isCoop2P ? 'CPU (2V2)' : (cfg.is2PLocal ? 'JUGADOR 2' : 'VISITANTE');
  introFormat.textContent = cfg.isTournament
    ? `${cfg.allowDraw ? 'FASE DE GRUPOS' : 'ELIMINACIÓN'} • ${cfg.pointsPerSet} PUNTOS`
    : `${cfg.maxSets === 1 ? '1 SET' : 'AL MEJOR DE 3'} • ${cfg.pointsPerSet} PUNTOS`;

  introSequenceStart = performance.now();
  rebuildIntroPlayers(cfg);
  menuPreviewPlayers.forEach(({ visual }) => { visual.root.visible = false; });
  players.forEach((p) => { p.visual.root.visible = false; });

  overlay.classList.add('hidden');
  tournOverlay.classList.add('hidden');
  hudTop.classList.add('hidden');
  hudBottom.classList.add('hidden');
  touchControlsEl.classList.add('hidden');
  calloutEl.classList.add('hidden');
  ballMesh.visible = false;
  targetRing.visible = false;
  landingRing.visible = false;
  trail.forEach((t) => { t.mesh.visible = false; });
  netGroup.visible = false;

  camera.fov = 42;
  camera.updateProjectionMatrix();
  matchIntroActive = true;
  matchIntro.classList.remove('hidden');
}

function closeMatchIntro() {
  matchIntroActive = false;
  pendingMatchConfig = null;
  matchIntro.classList.add('hidden');
  clearIntroPlayers();
  players.forEach((p) => { p.visual.root.visible = true; });
  menuPreviewPlayers.forEach(({ visual }) => { visual.root.visible = introBackTarget === 'menu'; });
  ballMesh.visible = true;
  targetRing.visible = true;
  netGroup.visible = true;
  camera.fov = 54;
  camera.updateProjectionMatrix();
  camera.position.set(0, 6.2, 13.8);
  camera.lookAt(0, 1.5, -1.5);

  if (introBackTarget === 'tournament') {
    openTournamentHub();
  } else {
    overlay.classList.remove('hidden');
    hudTop.classList.toggle('hidden', !introHudWasVisible);
    hudBottom.classList.toggle('hidden', !introHudWasVisible);
  }
}

function showCallout(text, duration = 1.15) {
  calloutEl.textContent = text;
  calloutEl.classList.remove('hidden');
  calloutEl.style.animation = 'none';
  void calloutEl.offsetWidth;
  calloutEl.style.animation = '';
  calloutTimer = duration;
}

function updateScoreHUD() {
  badgePlayerEl.textContent = `${playerNation.flag} ${playerNation.code}`;
  badgeCpuEl.textContent = matchConfig.is2PLocal
    ? `${oppNation.flag} J2`
    : `${oppNation.flag} ${oppNation.code}`;
  setsPlayerEl.textContent = setsPlayer;
  setsCpuEl.textContent = setsCpu;
  scorePlayerEl.textContent = scorePlayer;
  scoreCpuEl.textContent = scoreCpu;
  const tag = matchConfig.isPractice
    ? 'PRÁCTICA'
    : (matchConfig.isCoop2P ? '2P CO-OP' : (matchConfig.is2PLocal ? '2P LOCAL' : matchConfig.teamMode.toUpperCase()));
  modeLabelEl.textContent = matchConfig.isPractice ? 'PRÁCTICA • RALLY' : `SET ${currentSet} • ${tag}`;
  updateLedBoard(
    playerNation.code,
    scorePlayer,
    matchConfig.is2PLocal ? 'J2' : oppNation.code,
    scoreCpu,
    matchConfig.isPractice ? 'PRÁCTICA' : `SET ${currentSet} • ${tag}`
  );
}

function resetPositionsForServe() {
  replayActive = false;
  replayBuffer = [];
  replayCursor = 0;
  sideTouches = 0;
  lastTouchTeam = serveTeam;
  lastTouchPlayer = null;
  lastPointWinner = null;
  ball.isSpiked = false;
  ball.isSuperSpike = false;
  ball.hitCooldown = 0;

  players.forEach((p) => {
    p.visual.setNameTag?.(null);
    p.x = p.homeX;
    p.y = 0;
    p.z = p.homeZ;
    p.vx = p.vy = p.vz = 0;
    p.wasAirborne = false;
    p.diveTimer = 0;
    p.swingTimer = 0;
    p.landSquash = 0;
    p.animType = 'idle';
    p.hitWindow = 0;
    p.feintWindow = 0;
  });

  if (lastServeTeam && lastServeTeam !== serveTeam) {
    if (serveTeam === 'player') serveRotPlayer = (serveRotPlayer + 1) % 2;
    else serveRotCpu = (serveRotCpu + 1) % 2;
  }
  lastServeTeam = serveTeam;

  const pTeam = players.filter((p) => p.team === 'player');
  const cTeam = players.filter((p) => p.team === 'cpu');

  if (serveTeam === 'player') {
    const sIdx = matchConfig.teamMode === '2v2' ? (serveRotPlayer % pTeam.length) : 0;
    activePlayerIdx = sIdx;
    if (matchConfig.teamMode === '2v2' && !matchConfig.is2PLocal && !matchConfig.isCoop2P) {
      pTeam.forEach((m, i) => { m.controlType = i === sIdx ? 'p1' : 'ai'; });
    }
    updateActiveRing();
    const server = pTeam[sIdx];
    activeServer = server;
    server.x = sIdx === 0 ? 0.8 : -0.8;
    server.z = HALF_L - 0.35;
    ball.x = server.x;
    ball.y = 1.55;
    ball.z = server.z - 0.45;
    ball.vx = ball.vy = ball.vz = 0;
    serveLabelEl.textContent = server.controlType === 'p2'
      ? 'LANZAR SAQUE J2 (Enter)'
      : 'LANZAR SAQUE (Espacio / Click)';
    serveBarWrap.classList.remove('hidden');
    serveOscTime = 0;
  } else {
    const cIdx = matchConfig.teamMode === '2v2' ? (serveRotCpu % cTeam.length) : 0;
    const cpuServer = cTeam[cIdx];
    activeServer = cpuServer;
    cpuServer.x = cIdx === 0 ? -0.8 : 0.8;
    cpuServer.z = -HALF_L + 0.35;
    ball.x = cpuServer.x;
    ball.y = 1.55;
    ball.z = cpuServer.z + 0.45;
    ball.vx = ball.vy = ball.vz = 0;
    if (matchConfig.is2PLocal) {
      serveLabelEl.textContent = 'LANZAR SAQUE J2 (Enter)';
      serveBarWrap.classList.remove('hidden');
      serveOscTime = 0;
    } else {
      serveBarWrap.classList.add('hidden');
      cpuServeTimer = 0.85;
    }
  }

  state = 'serve';
  refSignal = { type: 'whistle', winner: serveTeam, timer: 0.75 };
  updateScoreHUD();
}

async function launchMatch(cfg) {
  if (gameOverTimeout) {
    clearTimeout(gameOverTimeout);
    gameOverTimeout = null;
  }
  matchIntroActive = false;
  overlay.classList.remove('paused');
  pendingMatchConfig = null;
  matchIntro.classList.add('hidden');
  clearIntroPlayers();
  ballMesh.visible = true;
  targetRing.visible = true;
  trail.forEach((t) => {
    t.life = 0;
    t.mesh.visible = false;
  });
  netGroup.visible = true;
  camera.fov = camera.userData.baseFov || 54;
  camera.updateProjectionMatrix();
  fovPunch = 0;
  hitstopTimer = 0;
  matchConfig = cfg;
  menuPreviewPlayers.forEach(({ visual }) => { visual.root.visible = false; });
  scorePlayer = 0;
  scoreCpu = 0;
  setsPlayer = 0;
  setsCpu = 0;
  currentSet = 1;
  serveTeam = 'player';
  paused = false;
  matchStats = {
    player: { aces: 0, spikes: 0, blocks: 0, saves: 0 },
    cpu: { aces: 0, spikes: 0, blocks: 0, saves: 0 }
  };
  modalStatsEl.classList.add('hidden');

  let timePreset = selectedTime;
  if (cfg.isTournament && tournament?.stage === 'knockout') {
    if (tournament.knockoutRound === 2) timePreset = 'sunset';
    else if (tournament.knockoutRound === 3) timePreset = 'night';
  }
  setTimeOfDay(timePreset);
  setMatchFlags(playerNation.color, playerNation.accent, oppNation.color, oppNation.accent);

  rollBeachWind(cfg.isPractice);
  if (isTouchDevice && !cfg.is2PLocal) {
    touchControlsEl.classList.remove('hidden');
    tbtnSwitch.classList.toggle('hidden', cfg.teamMode !== '2v2' || cfg.isCoop2P);
  } else {
    touchControlsEl.classList.add('hidden');
  }

  rebuildTeams();
  updateScoreHUD();

  overlay.classList.add('hidden');
  tournOverlay.classList.add('hidden');
  hudTop.classList.remove('hidden');
  hudBottom.classList.remove('hidden');
  sfx.startMusic();

  if (cfg.is2PLocal || cfg.isCoop2P) {
    state = 'entrance';
    entranceTimer = 5.0;
    serveBarWrap.classList.add('hidden');
    players.forEach((p) => {
      p.x = p.homeX;
      p.y = 0;
      p.z = p.team === 'player' ? 2.4 : -2.4;
      p.visual.setNameTag?.(p.name, p.team === 'player' ? '#38bdf8' : '#fb923c');
    });
    ball.x = 0; ball.y = 0.34; ball.z = 0;
    const homeNames = players.filter((p) => p.team === 'player').map((p) => p.name).join(' & ');
    const awayNames = players.filter((p) => p.team === 'cpu').map((p) => p.name).join(' & ');
    showCallout(`${homeNames}  VS  ${awayNames}`, 4.8);
  } else {
    resetPositionsForServe();
    sfx.playWhistle();
    showCallout(cfg.isPractice ? '¡PRÁCTICA!' : '¡A JUGAR!', 1.0);
  }
}

function startQuickOr2P() {
  playerNation = getNationById(nationSelect.value);
  persistSaveData();

  if (selectedMode === 'tournament' || selectedMode === 'tournament2p') {
    tournament = new Tournament(playerNation.id, 21);
    tournament.isCoop = selectedMode === 'tournament2p';
    persistSaveData();
    openTournamentHub();
    return;
  }

  if (selectedMode === 'practice') {
    oppNation = getNationById('bra');
    if (oppNation.id === playerNation.id) oppNation = getNationById('ita');
    launchMatch({
      teamMode: '1v1',
      is2PLocal: false,
      isTournament: false,
      isPractice: true,
      pointsPerSet: 999,
      maxSets: 1,
      allowDraw: false
    });
    return;
  }

  if (oppSelect.value && oppSelect.value !== 'random') {
    oppNation = getNationById(oppSelect.value);
  } else {
    const rivalPool = NATIONS.filter((n) => n.id !== playerNation.id);
    oppNation = rivalPool[Math.floor(Math.random() * Math.min(8, rivalPool.length))];
  }

  const is3x21 = selectedFormat === '3x21';
  openMatchIntro({
    teamMode: (selectedMode === '1v1' || selectedMode === '2p') ? '1v1' : '2v2',
    is2PLocal: selectedMode === '2p',
    isCoop2P: selectedMode === 'coop2p',
    isTournament: false,
    isPractice: false,
    pointsPerSet: is3x21 ? 21 : 15,
    maxSets: is3x21 ? 3 : 1,
    allowDraw: false
  });
}

function openTournamentHub() {
  menuPreviewPlayers.forEach(({ visual }) => { visual.root.visible = false; });
  overlay.classList.add('hidden');
  hudTop.classList.add('hidden');
  hudBottom.classList.add('hidden');
  touchControlsEl.classList.add('hidden');
  tournOverlay.classList.remove('hidden');
  playerNation = getNationById(tournament.playerNationId);

  if (tournament.stage === 'groups') {
    tournHeading.textContent = tournGroupTab === 'my' ? 'Fase de Grupos — Grupo A' : 'Fase de Grupos — Todos los Grupos';
    tournSub.textContent = '3 partidos (2 sets de 21) • Victoria: 3 pts | Empate: 1 pt | Derrota: 0 pts • Pasan los 2 mejores';
    let html = `<div class="tourn-tabs">
      <button class="tourn-tab ${tournGroupTab === 'my' ? 'active' : ''}" data-tab="my">Mi Grupo (A)</button>
      <button class="tourn-tab ${tournGroupTab === 'all' ? 'active' : ''}" data-tab="all">Todos los Grupos (A-H)</button>
    </div>`;

    if (tournGroupTab === 'my') {
      const sorted = tournament.getSortedStandings(tournament.getPlayerGroup());
      html += `<table class="standings-table">
        <thead><tr><th>Selección</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>Sets</th><th>Pts</th></tr></thead><tbody>`;
      sorted.forEach((row, i) => {
        const n = getNationById(row.id);
        const cls = `${i < 2 ? 'row-qualify ' : ''}${row.id === tournament.playerNationId ? 'row-player' : ''}`;
        html += `<tr class="${cls}">
          <td>${i + 1}. ${n.flag} ${n.name}</td>
          <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
          <td>${row.setsWon}-${row.setsLost}</td><td><b>${row.pts}</b></td>
        </tr>`;
      });
      html += `</tbody></table>`;
    } else {
      html += `<div class="groups-all-grid">`;
      tournament.groups.forEach((g) => {
        const sorted = tournament.getSortedStandings(g);
        html += `<div class="group-mini"><div class="group-mini-title">GRUPO ${g.name}</div>`;
        sorted.forEach((row, i) => {
          const n = getNationById(row.id);
          const isP = row.id === tournament.playerNationId;
          html += `<div class="group-mini-row ${isP ? 'row-player' : ''}">
            <span>${i + 1}. ${n.flag} ${n.code}</span>
            <span>${row.setsWon}-${row.setsLost} • <b>${row.pts}</b></span>
          </div>`;
        });
        html += `</div>`;
      });
      html += `</div>`;
    }
    tournContent.innerHTML = html;
    tournContent.querySelectorAll('.tourn-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        tournGroupTab = btn.dataset.tab;
        openTournamentHub();
      });
    });
  } else if (tournament.stage === 'knockout') {
    tournHeading.textContent = KNOCKOUT_LABELS[tournament.knockoutRound];
    tournSub.textContent = 'Eliminación directa • Al mejor de 3 sets de 21 puntos';
    let html = `<div class="bracket-rounds">`;
    tournament.bracket.forEach((round, rIdx) => {
      html += `<div class="bracket-round-col"><div class="bracket-round-title">${KNOCKOUT_LABELS[rIdx]}</div>`;
      round.forEach((m) => {
        const nA = getNationById(m.a);
        const nB = getNationById(m.b);
        const isP = m.a === tournament.playerNationId || m.b === tournament.playerNationId;
        html += `<div class="bracket-card ${isP ? 'player-match' : ''}">
          <div>${nA.flag} ${nA.code} ${m.winner === m.a ? '✓' : ''}</div>
          <div>${nB.flag} ${nB.code} ${m.winner === m.b ? '✓' : ''}${m.scoreText ? `<span class="bracket-score">${m.scoreText}</span>` : ''}</div>
        </div>`;
      });
      html += `</div>`;
    });
    html += `</div>`;
    tournContent.innerHTML = html;
  } else if (tournament.stage === 'champion') {
    saveData.titles[tournament.playerNationId] = (saveData.titles[tournament.playerNationId] || 0) + 1;
    unlockBallSkin('gold', 'Dorada');
    spawnConfetti(playerNation.color, playerNation.accent);
    tournHeading.textContent = '🏆 ¡CAMPEÓN DEL MUNDO!';
    tournSub.textContent = `${playerNation.flag} ${playerNation.name} levantó la Copa Mundial de Vóley 3D (Títulos: ${saveData.titles[tournament.playerNationId]}).`;
    tournContent.innerHTML = '';
  } else {
    tournHeading.textContent = 'Eliminado del Torneo';
    tournSub.textContent = 'Tu selección quedó fuera de la competencia. ¡Podés intentarlo de nuevo!';
    tournContent.innerHTML = '';
  }
  persistSaveData();

  const next = tournament.getNextPlayerMatch();
  if (next) {
    tournNextBox.classList.remove('hidden');
    tournNextLabel.textContent = next.label;
    tournNextMatch.textContent = `${playerNation.flag} ${playerNation.code}  vs  ${next.opponent.flag} ${next.opponent.code}`;
    btnTournPlay.classList.remove('hidden');
    btnTournSim.classList.remove('hidden');
  } else {
    tournNextBox.classList.add('hidden');
    btnTournPlay.classList.add('hidden');
    btnTournSim.classList.add('hidden');
  }
}

function launchBallTo(tx, tz, flightTime, isSpike = false, isSuper = false) {
  const dx = tx - ball.x;
  const dz = tz - ball.z;
  const dy = 0.3 - ball.y;
  ball.vx = dx / flightTime;
  ball.vz = dz / flightTime;
  ball.vy = (dy - 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
  ball.isSpiked = isSpike;
  ball.isSuperSpike = isSuper;
  ball.isFloatServe = false;
  ball.hitCooldown = 0.28;
}

function startServeToss(server) {
  if (!server) return;
  activeServer = server;
  serveBarPower = 0.5 + 0.5 * Math.sin(serveOscTime * 4.2);
  state = 'serveToss';
  ball.vy = 8.8;
  ball.vx = 0;
  ball.vz = 0;
  server.animType = 'serveToss';
  server.swingTimer = 0.62;
  const isP2Serve = server.controlType === 'p2';
  serveLabelEl.textContent = isP2Serve
    ? '¡GOLPEÁ EN EL AIRE J2! (Enter)'
    : '¡GOLPEÁ EN EL AIRE! (Espacio / Click)';
}

function computeServeTarget(team, power01, isJumpServe = false) {
  const dirZ = team === 'player' ? -1 : 1;
  let aimX = 0;
  let depthBias = 0;

  if (team === 'player') {
    const axes = getMoveInputAxes(activeServer?.controlType || 'p1');
    aimX = axes.moveX * (HALF_W - 0.32);
    depthBias = -axes.moveZ * 2.1;
  } else if (matchConfig.is2PLocal) {
    const axes = getMoveInputAxes('p2');
    aimX = axes.moveX * (HALF_W - 0.32);
    depthBias = axes.moveZ * 2.1;
  } else {
    aimX = (Math.random() - 0.5) * (HALF_W * 1.72);
    depthBias = (Math.random() - 0.5) * 2.4;
  }

  const baseDepth = 3.4 + power01 * 3.2 + (isJumpServe ? 0.55 : 0) + depthBias;
  const tx = THREE.MathUtils.clamp(aimX, -HALF_W + 0.35, HALF_W - 0.35);
  const tz = dirZ * THREE.MathUtils.clamp(baseDepth, 2.1, HALF_L - 0.25);
  return { tx, tz };
}

function performServe(power01, isJumpServe = false) {
  const { tx, tz: targetZ } = computeServeTarget(serveTeam, power01, isJumpServe);
  const isPowerServe = isJumpServe || power01 > 0.78;
  const flightTime = isJumpServe ? 0.78 : (1.24 - power01 * 0.34);

  const server = activeServer || (serveTeam === 'player' ? players[0] : players.find((p) => p.team === 'cpu'));
  if (server) {
    server.animType = isJumpServe ? 'serveJump' : 'serveHit';
    server.swingTimer = isJumpServe ? 0.62 : 0.56;
    if (isJumpServe && server.y <= 0.1) {
      server.vy = 6.2;
      spawnSand(server.x, 0.05, server.z, 8);
    }
  }
  if (isJumpServe && ball.y < 2.85) {
    ball.y = 2.85;
  } else if (!isJumpServe && isPowerServe && ball.y < 1.85) {
    ball.y = 1.85;
  }

  launchBallTo(tx, targetZ, flightTime, isPowerServe, isJumpServe);
  ball.isFloatServe = !isJumpServe && !isPowerServe;
  lastTouchTeam = serveTeam;
  lastTouchPlayer = null;
  sideTouches = 0;
  isServeAceCandidate = true;
  serveBarWrap.classList.add('hidden');
  state = 'rally';
  if (isJumpServe) {
    sfx.playSuperSpike();
    shakeAmount = 0.16;
    fovPunch = 3.2;
    triggerImpact(ball.x, ball.y, ball.z, 0xfacc15, 1.3, 14);
    showCallout('¡SAQUE EN SALTO!', 0.9);
  } else {
    sfx.playSpike();
    if (power01 > 0.82) {
      fovPunch = 1.8;
      triggerImpact(ball.x, ball.y, ball.z, 0xf97316, 1.0, 10);
      showCallout('¡SAQUE POTENTE!', 0.85);
    } else {
      triggerImpact(ball.x, ball.y, ball.z, 0x38bdf8, 0.8, 7);
    }
  }
  updateScoreHUD();
}

function triggerPlayerJumpOrAction(p, isFeint = false) {
  if (!p || paused) return;
  if (state === 'serve') {
    const canServe = matchConfig.isCoop2P
      ? (serveTeam === 'player' && p === activeServer)
      : ((p.team === 'player' && serveTeam === 'player') || (matchConfig.is2PLocal && p.team === 'cpu' && serveTeam === 'cpu'));
    if (canServe) {
      startServeToss(activeServer || p);
    }
    return;
  }
  if (state === 'serveToss') {
    const canServeHit = matchConfig.isCoop2P
      ? (serveTeam === 'player' && p === activeServer)
      : ((p.team === 'player' && serveTeam === 'player') || (matchConfig.is2PLocal && p.team === 'cpu' && serveTeam === 'cpu'));
    if (canServeHit) {
      const heightRatio = THREE.MathUtils.clamp((ball.y - 1.5) / 2.3, 0, 1);
      const combinedPower = Math.max(0.42, heightRatio * 0.6 + serveBarPower * 0.4);
      const isJumpServe = ball.y > 2.35 && serveBarPower > 0.55;
      performServe(combinedPower, isJumpServe);
    }
    return;
  }
  if (state !== 'rally') return;

  if (isFeint) {
    p.feintWindow = 0.28;
    p.hitWindow = 0.28;
    return;
  }
  if (p.y <= 0.08 && p.diveTimer <= 0) {
    const stats = getNationStats(p.team === 'player' ? playerNation : oppNation);
    p.vy = 8.5 * stats.jumpMult;
    spawnSand(p.x, 0.05, p.z, 7);
    // If ball is already low/close on takeoff, allow immediate hit; otherwise wait for apex or mid-air swing
    if (ball.y < 2.2) p.hitWindow = 0.24;
  } else {
    // Mid-air manual swing / spike / block
    p.hitWindow = 0.36;
    p.swingTimer = 0.24;
    p.animType = Math.abs(p.z) < 1.35 && lastTouchTeam !== p.team ? 'block' : 'spike';
    p.animVariant = Math.floor(Math.random() * 3);
  }
}

function triggerDive(p, isP2 = false) {
  if (!p || paused || state !== 'rally' || p.y > 0.15 || p.diveTimer > 0) return;

  let { moveX: dx, moveZ: dz } = getMoveInputAxes(isP2 ? 'p2' : 'p1');

  if (dx === 0 && dz === 0) {
    dx = ball.x - p.x;
    dz = ball.z - p.z;
  }
  const len = Math.hypot(dx, dz) || 1;
  p.vx = (dx / len) * 11.5;
  p.vz = (dz / len) * 11.5;
  p.vy = 3.2;
  p.diveTimer = 0.38;
  p.hitWindow = 0.32;
  spawnSand(p.x, 0.06, p.z, 10);
  sfx.playSandLand();
}

function switchActivePlayer() {
  if (matchConfig.teamMode !== '2v2' || matchConfig.is2PLocal || matchConfig.isCoop2P || state === 'menu') return;
  activePlayerIdx = activePlayerIdx === 0 ? 1 : 0;
  players[0].controlType = activePlayerIdx === 0 ? 'p1' : 'ai';
  players[1].controlType = activePlayerIdx === 1 ? 'p1' : 'ai';
  updateActiveRing();
}

function hitBallByPlayer(p, isHumanAction = false) {
  if (ball.hitCooldown > 0) return;
  const wasPowerServe = isServeAceCandidate && (ball.isSpiked || ball.isSuperSpike) && lastTouchTeam !== p.team;
  if (lastTouchTeam !== p.team) isServeAceCandidate = false;

  // 1) Check Net Block first! Airborne near the net when ball comes from opponent
  if (lastTouchTeam !== p.team && p.y > 0.45 && Math.abs(p.z) < 1.35 && Math.abs(ball.z) < 1.35) {
    const enemyDir = p.team === 'player' ? -1 : 1;
    const blockX = THREE.MathUtils.clamp(ball.x + (Math.random() - 0.5) * 2.0, -HALF_W + 0.5, HALF_W - 0.5);
    const blockZ = enemyDir * (2.0 + Math.random() * 2.2);
    p.animType = 'block';
    p.animVariant = Math.floor(Math.random() * 2);
    p.swingTimer = 0.26;
    lastTouchTeam = p.team;
    lastTouchPlayer = p;
    sideTouches = 1;
    matchStats[p.team].blocks += 1;
    launchBallTo(blockX, blockZ, 0.52, true, false);
    sfx.playBlock();
    shakeAmount = 0.18;
    hitstopTimer = 0.042;
    fovPunch = 2.8;
    slowMoTimer = 0.24;
    triggerImpact(ball.x, ball.y, ball.z, 0x38bdf8, 1.25, 14);
    showCallout('¡BLOQUEO!', 0.9);
    updateScoreHUD();
    return;
  }

  // 2) Enforce 1 touch in a row per teammate in 2v2
  if (matchConfig.teamMode === '2v2' && lastTouchTeam === p.team && lastTouchPlayer === p) {
    sfx.playWhistle();
    awardPoint(p.team === 'player' ? 'cpu' : 'player', '¡DOBLE TOQUE!');
    return;
  }

  if (lastTouchTeam === p.team) {
    sideTouches += 1;
  } else {
    lastTouchTeam = p.team;
    sideTouches = 1;
  }
  lastTouchPlayer = p;
  updateScoreHUD();

  if (sideTouches > 3) {
    sfx.playWhistle();
    awardPoint(p.team === 'player' ? 'cpu' : 'player', '¡4 TOQUES!');
    return;
  }

  const enemyDir = p.team === 'player' ? -1 : 1;
  const isAirborne = p.y > 0.42;

  // Auto-switch in 2v2 so human can play next touch seamlessly
  if (matchConfig.teamMode === '2v2' && !matchConfig.is2PLocal && !matchConfig.isCoop2P && p.team === 'player' && sideTouches < 3) {
    const otherIdx = players[0] === p ? 1 : 0;
    if (activePlayerIdx !== otherIdx) {
      activePlayerIdx = otherIdx;
      players[0].controlType = activePlayerIdx === 0 ? 'p1' : 'ai';
      players[1].controlType = activePlayerIdx === 1 ? 'p1' : 'ai';
      updateActiveRing();
    }
  }

  // Feint / Drop shot (E or M)
  if (p.feintWindow > 0) {
    p.feintWindow = 0;
    p.animType = 'set';
    p.swingTimer = 0.25;
    const dropX = THREE.MathUtils.clamp(ball.x + (Math.random() - 0.5) * 1.4, -HALF_W + 0.5, HALF_W - 0.5);
    const dropZ = enemyDir * (1.4 + Math.random() * 1.0);
    launchBallTo(dropX, dropZ, 0.95, false, false);
    sfx.playFeint();
    showCallout('¡DEJADA!', 0.75);
    return;
  }

  const teammate = players.find((m) => m.team === p.team && m !== p);

  // Power serve reception: reward active reaction (hitWindow/dive) and punish passive hits
  if (wasPowerServe && p.diveTimer <= 0) {
    const reacted = p.controlType !== 'ai' && p.hitWindow > 0;
    const shankChance = p.controlType === 'ai'
      ? (diffKey === 'easy' ? 0.55 : (diffKey === 'normal' ? 0.35 : 0.18))
      : (reacted ? 0 : 0.45);

    if (Math.random() < shankChance) {
      p.animType = 'bump';
      p.animVariant = 1;
      p.swingTimer = 0.28;
      const wildX = THREE.MathUtils.clamp(p.x + (Math.random() - 0.5) * 4.5, -HALF_W - 0.3, HALF_W + 0.3);
      const wildZ = p.team === 'player' ? (2.2 + Math.random() * 4.2) : (-2.2 - Math.random() * 4.2);
      launchBallTo(wildX, wildZ, 1.35, false, false);
      sfx.playBump();
      showCallout('¡MALA RECEPCIÓN!', 0.8);
      return;
    }

    if (reacted) {
      p.animType = 'bump';
      p.animVariant = 0;
      p.swingTimer = 0.28;
      if (matchConfig.teamMode === '2v2' && teammate) {
        const setX = THREE.MathUtils.clamp(teammate.x * 0.7, -2.5, 2.5);
        const setZ = p.team === 'player' ? 2.1 : -2.1;
        launchBallTo(setX, setZ, 1.28, false, false);
      } else if (matchConfig.teamMode === '1v1') {
        const setX = THREE.MathUtils.clamp(p.x * 0.75, -2.5, 2.5);
        const setZ = p.team === 'player' ? 2.3 : -2.3;
        launchBallTo(setX, setZ, 1.28, false, false);
      } else {
        const { moveX, moveZ } = getMoveInputAxes(p.controlType);
        const retX = THREE.MathUtils.clamp(moveX * (HALF_W - 0.4), -HALF_W + 0.4, HALF_W - 0.4);
        const retZ = enemyDir * THREE.MathUtils.clamp(4.8 - moveZ * 2.2, 2.2, HALF_L - 0.4);
        launchBallTo(retX, retZ, 0.76, true, false);
      }
      sfx.playBump();
      showCallout('¡RECEPCIÓN PERFECTA!', 0.8);
      return;
    }
  }

  // Diving defensive save ("¡SALVADA!"): high arc to buy recovery time
  if (p.diveTimer > 0) {
    matchStats[p.team].saves += 1;
    p.animType = 'bump';
    p.swingTimer = 0.28;
    if (matchConfig.teamMode === '2v2' && teammate && sideTouches < 3) {
      const saveX = THREE.MathUtils.clamp(teammate.x * 0.5, -2.4, 2.4);
      const saveZ = p.team === 'player' ? 3.2 : -3.2;
      launchBallTo(saveX, saveZ, 1.38, false, false);
    } else if (matchConfig.teamMode === '1v1' && sideTouches < 3) {
      const saveX = THREE.MathUtils.clamp(p.x * 0.5, -2.4, 2.4);
      const saveZ = p.team === 'player' ? 2.6 : -2.6;
      launchBallTo(saveX, saveZ, 1.38, false, false);
    } else {
      const saveX = THREE.MathUtils.clamp(p.x * 0.4, -2.5, 2.5);
      const saveZ = enemyDir * 4.2;
      launchBallTo(saveX, saveZ, 1.42, false, false);
    }
    sfx.playBump();
    showCallout('¡SALVADA!', 0.75);
    return;
  }

  // Self-receive (touch 1) and self-set (touch 2) in 1v1
  if (
    matchConfig.teamMode === '1v1' &&
    sideTouches < 3 &&
    !isAirborne &&
    !(isHumanAction && sideTouches === 2 && Math.abs(p.z) < 2.1)
  ) {
    const dirX = p.controlType === 'ai' ? 0 : getMoveInputAxes(p.controlType).moveX;
    const setX = THREE.MathUtils.clamp(p.x + dirX * 1.4, -HALF_W + 0.7, HALF_W - 0.7);
    const setZ = sideTouches === 1
      ? (p.team === 'player' ? THREE.MathUtils.clamp(p.z - 1.1, 1.5, 4.2) : THREE.MathUtils.clamp(p.z + 1.1, -4.2, -1.5))
      : (p.team === 'player' ? 1.55 : -1.55);
    p.animType = sideTouches === 1 ? 'bump' : 'set';
    p.animVariant = 0;
    p.swingTimer = 0.28;
    const setFlight = sideTouches === 2 ? 1.32 : 1.15;
    launchBallTo(setX, setZ, setFlight, false, false);
    sfx.playBump();
    return;
  }

  // Pass to teammate in 2v2
  const canSetTeammate =
    matchConfig.teamMode === '2v2' &&
    teammate &&
    sideTouches < 3 &&
    !isAirborne &&
    !(isHumanAction && Math.abs(p.z) < 2.1);

  if (canSetTeammate && (p.team === 'cpu' || sideTouches === 1 || sideTouches === 2)) {
    const leadZ = p.team === 'player'
      ? THREE.MathUtils.clamp(teammate.z - 0.75, 1.35, 3.4)
      : THREE.MathUtils.clamp(teammate.z + 0.75, -3.4, -1.35);
    const setX = THREE.MathUtils.clamp(teammate.x * 0.85, -3.1, 3.1);
    const setZ = sideTouches === 2
      ? (p.team === 'player' ? 1.55 : -1.55)
      : leadZ;
    p.animType = sideTouches === 1 ? 'bump' : 'set';
    p.animVariant = Math.floor(Math.random() * 2);
    p.swingTimer = 0.28;
    const setFlight = sideTouches === 2 ? 1.30 : 1.22;
    launchBallTo(setX, setZ, setFlight, false, false);
    sfx.playBump();
    return;
  }

  // Send over the net
  let aimX = 0;
  let aimZ = enemyDir * 4.5;

  const doSpike = !(matchConfig.isPractice && p.team === 'cpu') &&
    isAirborne && (p.controlType !== 'ai' || Math.random() < DIFFICULTY[diffKey].spikeProb);
  const isSuper = doSpike && p.y > 1.25 && Math.abs(p.vy) < 3.0;
  const edgeSpread = isSuper ? 0.55 : (doSpike ? 0.42 : 0.25);

  if (p.controlType === 'p1') {
    const { moveX: steerX, moveZ: steerZ } = getMoveInputAxes('p1');
    aimX = steerX * (HALF_W - 0.25) + (Math.random() - 0.5) * edgeSpread;
    aimZ = -4.8 + steerZ * 3.1 + (Math.random() - 0.5) * (doSpike ? 0.5 : 0.2);
  } else if (p.controlType === 'p2') {
    const { moveX: steerX, moveZ: steerZ } = getMoveInputAxes('p2');
    aimX = steerX * (HALF_W - 0.25) + (Math.random() - 0.5) * edgeSpread;
    const baseZ = p.team === 'player' ? -4.8 : 4.8;
    aimZ = baseZ + steerZ * 3.1 + (Math.random() - 0.5) * (doSpike ? 0.5 : 0.2);
  } else if (matchConfig.isPractice) {
    aimX = (Math.random() - 0.5) * 3.2;
    aimZ = 3.8 + Math.random() * 1.4;
  } else {
    const cfg = DIFFICULTY[diffKey];
    aimX = (Math.random() - 0.5) * (HALF_W * 1.65) + (Math.random() - 0.5) * cfg.error;
    aimZ = 2.6 + Math.random() * 5.0 + (Math.random() - 0.5) * cfg.error * 0.5;
  }

  // Spikes aimed near the lines carry real out-of-bounds risk
  const maxW = doSpike ? HALF_W + 0.28 : HALF_W - 0.35;
  const maxL = doSpike ? HALF_L + 0.34 : HALF_L - 0.35;
  aimX = THREE.MathUtils.clamp(aimX, -maxW, maxW);
  aimZ = p.team === 'player'
    ? THREE.MathUtils.clamp(aimZ, -maxL, -1.3)
    : THREE.MathUtils.clamp(aimZ, 1.3, maxL);
  const pStats = getNationStats(p.team === 'player' ? playerNation : oppNation);
  const baseFlight = (matchConfig.isPractice && p.team === 'cpu')
    ? 1.15
    : (isSuper ? 0.41 : (doSpike ? 0.54 : 1.02));
  const flightTime = doSpike ? baseFlight / pStats.powerMult : baseFlight;

  p.animType = doSpike ? 'spike' : (ball.y > 1.7 ? 'set' : 'bump');
  p.animVariant = Math.floor(Math.random() * (doSpike ? 3 : 2));
  p.swingTimer = 0.3;
  if (doSpike) matchStats[p.team].spikes += 1;

  launchBallTo(aimX, aimZ, flightTime, doSpike, isSuper);

  if (isSuper) {
    sfx.playSuperSpike();
    shakeAmount = 0.34;
    hitstopTimer = 0.048;
    fovPunch = 4.2;
    triggerImpact(ball.x, ball.y, ball.z, 0xfacc15, 1.45, 18);
    showCallout('¡SÚPER REMATE!', 0.85);
  } else if (doSpike) {
    sfx.playSpike();
    shakeAmount = 0.2;
    hitstopTimer = 0.025;
    fovPunch = 2.0;
    triggerImpact(ball.x, ball.y, ball.z, 0xf97316, 1.05, 11);
    if (p.team === 'player') showCallout('¡REMATE!', 0.7);
  } else {
    sfx.playBump();
    triggerImpact(ball.x, ball.y, ball.z, 0x7dd3fc, 0.55, 5);
  }
}

function awardPoint(winner, reasonText) {
  if (state === 'pointPause' || state === 'gameover') return;
  const upperReason = (reasonText || '').toUpperCase();
  const isAce = isServeAceCandidate && !upperReason.includes('AFUERA') && winner === lastTouchTeam;
  if (isAce) matchStats[winner].aces += 1;
  isServeAceCandidate = false;

  if (matchConfig.isPractice) {
    serveTeam = 'player';
    showCallout(isAce ? '¡ACE!' : (reasonText || '¡BIEN!'), 0.85);
    state = 'pointPause';
    pointPauseTimer = 0.85;
    return;
  }

  if (winner === 'player') scorePlayer += 1;
  else scoreCpu += 1;

  lastPointWinner = winner;
  serveTeam = winner;
  const sigType = upperReason.includes('AFUERA') ? 'out'
    : (upperReason.includes('DOBLE') || upperReason.includes('4 TOQUES')) ? 'fault'
      : 'in';
  refSignal = { type: sigType, winner, timer: 2.2 };
  updateScoreHUD();
  sfx.playPoint(winner === 'player');
  sfx.playCrowdCheer(0.85);

  const ptsTarget = matchConfig.pointsPerSet;
  const wonSet =
    (scorePlayer >= ptsTarget || scoreCpu >= ptsTarget) &&
    Math.abs(scorePlayer - scoreCpu) >= 2;

  if (wonSet) {
    slowMoTimer = 0.35;
    sfx.playCrowdCheer(1.4);
    if (scorePlayer > scoreCpu) setsPlayer += 1;
    else setsCpu += 1;

    const totalSetsPlayed = setsPlayer + setsCpu;
    const neededSetsToWin = Math.ceil(matchConfig.maxSets / 2);
    const matchOver = matchConfig.allowDraw
      ? totalSetsPlayed >= matchConfig.maxSets
      : (setsPlayer >= neededSetsToWin || setsCpu >= neededSetsToWin);

    if (matchOver) {
      state = 'gameover';
      if (setsPlayer > setsCpu) {
        saveData.wins += 1;
        if (saveData.wins >= 1) unlockBallSkin('sunset', 'Atardecer');
        if (saveData.wins >= 3) unlockBallSkin('neon', 'Neón');
        spawnConfetti(playerNation.color, playerNation.accent);
      } else if (setsCpu > setsPlayer) {
        saveData.losses += 1;
      }
      persistSaveData();

      const titleMsg = setsPlayer > setsCpu
        ? '¡VICTORIA!'
        : (setsPlayer === setsCpu ? '¡EMPATE!' : 'FIN DEL PARTIDO');
      showCallout(titleMsg, 1.8);

      if (gameOverTimeout) clearTimeout(gameOverTimeout);
      gameOverTimeout = setTimeout(() => {
        gameOverTimeout = null;
        if (matchConfig.isTournament && tournament) {
          tournament.submitPlayerMatchResult(setsPlayer, setsCpu);
          openTournamentHub();
          return;
        }
        modalTitle.textContent = titleMsg;
        modalSubtitle.textContent = `Sets: ${setsPlayer} - ${setsCpu} (Último set: ${scorePlayer}-${scoreCpu})`;
        modalStatsEl.innerHTML = `
          <div class="stat-cell"><span class="stat-label">Aces</span><span class="stat-val">${matchStats.player.aces}</span></div>
          <div class="stat-cell"><span class="stat-label">Remates</span><span class="stat-val">${matchStats.player.spikes}</span></div>
          <div class="stat-cell"><span class="stat-label">Bloqueos</span><span class="stat-val">${matchStats.player.blocks}</span></div>
          <div class="stat-cell"><span class="stat-label">Salvadas</span><span class="stat-val">${matchStats.player.saves}</span></div>
        `;
        modalStatsEl.classList.remove('hidden');
        modalSetup.classList.remove('hidden');
        btnPlay.textContent = 'JUGAR REVANCHA';
        btnResume.classList.add('hidden');
        overlay.classList.remove('hidden');
        touchControlsEl.classList.add('hidden');
      }, 1200);
      return;
    }

    // Start next set
    currentSet += 1;
    scorePlayer = 0;
    scoreCpu = 0;
    rollBeachWind(matchConfig.isPractice);
    showCallout(`¡SET PARA ${winner === 'player' ? playerNation.code : oppNation.code}!`, 1.4);
    state = 'pointPause';
    pointPauseTimer = 1.5;
    updateScoreHUD();
    return;
  }

  if (!wonSet && (isAce || upperReason.includes('BLOQUEO')) && replayBuffer.length > 24) {
    replayActive = true;
    replayCursor = Math.max(0, replayBuffer.length - 65);
    pointPauseTimer = 1.65;
    showCallout(isAce ? 'REPLAY • ¡ACE!' : 'REPLAY', 1.5);
  } else {
    showCallout(isAce ? '¡ACE!' : (reasonText || (winner === 'player' ? '¡PUNTO!' : 'PUNTO RIVAL')), 1.1);
    pointPauseTimer = 1.2;
  }
  state = 'pointPause';
}

function predictBallLanding() {
  const a = 0.5 * GRAVITY;
  const b = ball.vy;
  const c = ball.y - 0.85;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return { x: ball.x, z: ball.z, t: 0.2 };
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  const ft = Math.max(0.05, t);
  return {
    x: ball.x + ball.vx * ft,
    z: ball.z + ball.vz * ft,
    t: ft
  };
}

function lerpJoint(obj, rx, ry, rz, alpha) {
  obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, rx, alpha);
  obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ry, alpha);
  obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, rz, alpha);
}

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function updateReferee(dt) {
  if (!referee) return;
  const alpha = 1 - Math.exp(-10 * dt);
  if (refSignal.timer > 0) refSignal.timer = Math.max(0, refSignal.timer - dt);

  // Track the ball with referee's head
  const dz = ball.z;
  const dx = ball.x - (-HALF_W - 1.05);
  const targetYaw = THREE.MathUtils.clamp(Math.atan2(-dz, Math.max(1.5, dx)) * 0.75, -0.85, 0.85);
  const targetPitch = THREE.MathUtils.clamp(-Math.atan2(ball.y - 3.0, Math.max(2.0, dx)) * 0.5, -0.35, 0.35);
  referee.headGroup.rotation.y = THREE.MathUtils.lerp(referee.headGroup.rotation.y, targetYaw, alpha);
  referee.headGroup.rotation.x = THREE.MathUtils.lerp(referee.headGroup.rotation.x, targetPitch, alpha);

  if (refSignal.timer > 0 && refSignal.type !== 'none') {
    if (refSignal.type === 'whistle') {
      // Raise right hand to whistle
      lerpJoint(referee.rightArm.shoulder, -1.35, 0, -0.35, alpha);
      lerpJoint(referee.rightArm.elbow, -1.65, 0, 0, alpha);
      lerpJoint(referee.leftArm.shoulder, -0.15, 0, -0.15, alpha);
      lerpJoint(referee.leftArm.elbow, -0.25, 0, 0, alpha);
      return;
    }

    // Winner arm points horizontally toward winning side (player is +Z -> left side of ref, cpu is -Z -> right side of ref)
    const winIsPlayer = refSignal.winner === 'player';
    if (refSignal.type === 'out') {
      // Official "Ball Out": both forearms raised vertically
      lerpJoint(referee.leftArm.shoulder, -1.45, 0, -0.2, alpha);
      lerpJoint(referee.leftArm.elbow, -1.55, 0, 0, alpha);
      lerpJoint(referee.rightArm.shoulder, -1.45, 0, 0.2, alpha);
      lerpJoint(referee.rightArm.elbow, -1.55, 0, 0, alpha);
    } else if (refSignal.type === 'fault') {
      // Point to winning side + raise other hand for fault (double / 4 touches)
      if (winIsPlayer) {
        lerpJoint(referee.leftArm.shoulder, 0, 0, -1.48, alpha);
        lerpJoint(referee.leftArm.elbow, 0, 0, 0, alpha);
        lerpJoint(referee.rightArm.shoulder, -2.55, 0, 0.15, alpha);
        lerpJoint(referee.rightArm.elbow, -0.35, 0, 0, alpha);
      } else {
        lerpJoint(referee.rightArm.shoulder, 0, 0, 1.48, alpha);
        lerpJoint(referee.rightArm.elbow, 0, 0, 0, alpha);
        lerpJoint(referee.leftArm.shoulder, -2.55, 0, -0.15, alpha);
        lerpJoint(referee.leftArm.elbow, -0.35, 0, 0, alpha);
      }
    } else {
      // Point + "Ball In" (other arm angled down toward court)
      if (winIsPlayer) {
        lerpJoint(referee.leftArm.shoulder, 0, 0, -1.52, alpha);
        lerpJoint(referee.leftArm.elbow, 0, 0, 0, alpha);
        lerpJoint(referee.rightArm.shoulder, -0.75, 0, 0.15, alpha);
        lerpJoint(referee.rightArm.elbow, -0.1, 0, 0, alpha);
      } else {
        lerpJoint(referee.rightArm.shoulder, 0, 0, 1.52, alpha);
        lerpJoint(referee.rightArm.elbow, 0, 0, 0, alpha);
        lerpJoint(referee.leftArm.shoulder, -0.75, 0, -0.15, alpha);
        lerpJoint(referee.leftArm.elbow, -0.1, 0, 0, alpha);
      }
    }
  } else {
    // Relaxed neutral stance on the stand
    const sway = Math.sin(performance.now() * 0.0022) * 0.03;
    lerpJoint(referee.leftArm.shoulder, -0.18 + sway, 0, -0.12, alpha);
    lerpJoint(referee.leftArm.elbow, -0.35, 0, 0, alpha);
    lerpJoint(referee.rightArm.shoulder, -0.18 - sway, 0, 0.12, alpha);
    lerpJoint(referee.rightArm.elbow, -0.35, 0, 0, alpha);
  }
}

function animatePlayerVisual(p, dt = 0.016) {
  animateModularPlayer(p, {
    dt,
    state,
    activeServer,
    replayActive,
    lastPointWinner,
    ballX: ball.x,
    ballY: ball.y,
    ballZ: ball.z,
    nowSec: performance.now() * 0.001
  });
}

function updatePlayers(dt) {
  const cfg = DIFFICULTY[diffKey];

  players.forEach((p, idx) => {
    if (p.diveTimer > 0) p.diveTimer -= dt;
    if (p.swingTimer > 0) p.swingTimer -= dt;
    if (p.hitWindow > 0) p.hitWindow -= dt;
    if (p.feintWindow > 0) p.feintWindow -= dt;

    let moveX = 0;
    let moveZ = 0;

    if (p.controlType === 'p1' || p.controlType === 'p2') {
      const axes = getMoveInputAxes(p.controlType);
      if (state === 'rally') {
        moveX = axes.moveX;
        moveZ = axes.moveZ;
      } else if (state === 'serve') {
        if (p === activeServer) {
          p.x = THREE.MathUtils.clamp(p.x + axes.moveX * 4.5 * dt, -HALF_W + 0.5, HALF_W - 0.5);
          ball.x = p.x;
        } else if (matchConfig.isCoop2P) {
          p.x = THREE.MathUtils.clamp(p.x + axes.moveX * 4.5 * dt, -HALF_W + 0.5, HALF_W - 0.5);
          p.z = THREE.MathUtils.clamp(p.z + axes.moveZ * 4.5 * dt, 0.8, HALF_L - 0.5);
        }
      }
    } else if (state === 'rally') {
      const isMySide = (p.team === 'player' && ball.z >= 0) || (p.team === 'cpu' && ball.z <= 0);
      const landing = predictBallLanding();
      const targetOnMySide = (p.team === 'player' && landing.z > 0) || (p.team === 'cpu' && landing.z < 0);

      let targetX = p.homeX;
      let targetZ = p.homeZ;

      if (isMySide || targetOnMySide) {
        const eligible = players.filter((m) => {
          if (m.team !== p.team) return false;
          if (matchConfig.teamMode === '2v2' && lastTouchTeam === p.team && lastTouchPlayer === m) return false;
          return true;
        });

        let closest = null;
        let bestDist = Infinity;
        eligible.forEach((m) => {
          const d = Math.hypot(m.x - landing.x, m.z - landing.z);
          if (d < bestDist) {
            bestDist = d;
            closest = m;
          }
        });

        if (closest === p) {
          targetX = landing.x;
          targetZ = landing.z;
          if (
            p.team === 'cpu' &&
            p.y <= 0.02 &&
            ball.y > 1.8 &&
            ball.y < 3.1 &&
            Math.abs(ball.z) < 2.3 &&
            Math.hypot(p.x - ball.x, p.z - ball.z) < 1.5 &&
            Math.random() < cfg.spikeProb * 0.22
          ) {
            p.vy = 8.0;
          }
        }
      } else if (matchConfig.teamMode === '2v2') {
        // Active AI net blocker when opponent is preparing an attack
        const mates = players.filter((m) => m.team === p.team);
        const blocker = mates.reduce((best, m) => (Math.abs(m.z) < Math.abs(best.z) ? m : best), mates[0]);
        if (blocker === p && (sideTouches >= 2 || Math.abs(ball.z) < 2.6)) {
          targetX = THREE.MathUtils.clamp(ball.x * 0.8, -HALF_W + 0.85, HALF_W - 0.85);
          targetZ = p.team === 'player' ? 1.1 : -1.1;
          if (
            p.y <= 0.02 &&
            Math.abs(ball.z) < 2.1 &&
            ball.y > 2.05 &&
            Math.abs(p.x - ball.x) < 1.25 &&
            Math.random() < (p.team === 'cpu' ? cfg.spikeProb * 0.16 : 0.08)
          ) {
            p.vy = 8.2;
          }
        }
      }

      const dx = targetX - p.x;
      const dz = targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.18) {
        moveX = dx / dist;
        moveZ = dz / dist;
      }
    }

    if (p.diveTimer <= 0 && state === 'rally') {
      const nStats = getNationStats(p.team === 'player' ? playerNation : oppNation);
      const speed = (p.controlType !== 'ai' ? 7.6 : cfg.speed) * nStats.speedMult;
      const len = Math.hypot(moveX, moveZ);
      if (len > 0) {
        p.vx = (moveX / len) * speed;
        p.vz = (moveZ / len) * speed;
        p.runPhase += dt * 13;
      } else {
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
    }

    p.vy += GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;

    if (p.y < 0) {
      if (p.wasAirborne) {
        spawnSand(p.x, 0.04, p.z, 6);
        p.landSquash = 0.18;
      }
      p.y = 0;
      p.vy = 0;
      p.wasAirborne = false;
    } else if (p.y > 0.15) {
      p.wasAirborne = true;
    }

    p.x = THREE.MathUtils.clamp(p.x, -HALF_W - 1.2, HALF_W + 1.2);
    if (p.team === 'player') {
      p.z = THREE.MathUtils.clamp(p.z, 0.55, HALF_L + 1.2);
    } else {
      p.z = THREE.MathUtils.clamp(p.z, -HALF_L - 1.2, -0.55);
    }

    if (state === 'rally' && ball.hitCooldown <= 0) {
      const samePlayerIn2v2 = matchConfig.teamMode === '2v2' && lastTouchTeam === p.team && lastTouchPlayer === p;
      const takingOffForJump = p.vy > 2.5 && p.y < 0.45 && p.hitWindow <= 0;
      const isHuman = p.controlType !== 'ai';
      // In mid-air: either press Space/Click again (hitWindow > 0) OR reach near the jump apex (vy <= 4.0)
      const airborneNeedsManual = isHuman && p.y > 0.38 && p.vy > 4.0 && p.hitWindow <= 0 && p.diveTimer <= 0;

      if (!samePlayerIn2v2 && !takingOffForJump && !airborneNeedsManual) {
        const isIncomingPowerServe = isServeAceCandidate && (ball.isSpiked || ball.isSuperSpike) && lastTouchTeam !== p.team;
        const horizDist = Math.hypot(ball.x - p.x, ball.z - p.z);
        const vertDist = Math.abs(ball.y - (p.y + 1.25));
        const passiveHumanReach = isIncomingPowerServe ? 0.92 : 1.42;
        const aiReach = isIncomingPowerServe ? (diffKey === 'hard' ? 1.12 : 0.98) : 1.32;
        const reach = p.diveTimer > 0 ? 2.15 : (isHuman ? (p.hitWindow > 0 ? 2.0 : passiveHumanReach) : aiReach);
        const maxVert = p.diveTimer > 0 ? 1.65 : (p.hitWindow > 0 ? 1.85 : 1.45);

        if (horizDist < reach && vertDist < maxVert) {
          hitBallByPlayer(p, isHuman && (p.hitWindow > 0 || p.y > 0.38));
        }
      }
    }

    animatePlayerVisual(p, dt);
  });
}

function updateBall(dt) {
  if (ball.hitCooldown > 0) ball.hitCooldown -= dt;

  if ((state === 'serve' || state === 'serveToss') && (serveTeam === 'player' || matchConfig.is2PLocal)) {
    const { tx, tz } = computeServeTarget(serveTeam, 0.72, false);
    landingRing.visible = true;
    landingRing.position.set(tx, 0.035, tz);
    const pulse = 0.9 + Math.sin(performance.now() * 0.014) * 0.15;
    landingRing.scale.set(pulse, pulse, 1);
    landingRing.material.color.setHex(0xfacc15);
  } else if (state === 'rally') {
    const prevZ = ball.z;
    const windScale = ball.y > 1.8 ? (ball.isSpiked ? 0.22 : 0.85) : 0.35;
    ball.vx += wind.x * windScale * dt;
    ball.vz += wind.z * windScale * dt;
    if (ball.isFloatServe && isServeAceCandidate) {
      ball.vx += Math.sin(performance.now() * 0.011) * (1.85 + Math.abs(wind.x) * 0.45) * dt;
    }
    ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    ballMesh.rotation.x += ball.vz * dt * 1.4;
    ballMesh.rotation.z -= ball.vx * dt * 1.4;

    const crossedNet = (prevZ <= 0 && ball.z >= 0) || (prevZ >= 0 && ball.z <= 0) || Math.abs(ball.z) < 0.16;
    if (crossedNet && Math.abs(ball.x) <= HALF_W + 0.42 && ball.y < NET_HEIGHT + BALL_RADIUS) {
      sfx.playNet();
      triggerNetHit(ball.isSpiked ? 1.35 : 0.85, ball.x);
      if (isServeAceCandidate) {
        ball.vz = -ball.vz * 0.35;
        ball.z = prevZ >= 0 ? 0.22 : -0.22;
        ball.isSpiked = false;
        ball.isSuperSpike = false;
        isServeAceCandidate = false;
        sfx.playWhistle();
        awardPoint(lastTouchTeam === 'player' ? 'cpu' : 'player', '¡RED EN SAQUE!');
        return;
      }
      if (Math.abs(ball.x) > HALF_W + 0.18) {
        // Metallic net post ricochet
        ball.vz = -ball.vz * 0.72;
        ball.vx += (ball.x > 0 ? 1.5 : -1.5);
        ball.z = prevZ >= 0 ? 0.24 : -0.24;
      } else if (ball.y > NET_HEIGHT - 0.15) {
        ball.vy = Math.max(2.2, Math.abs(ball.vy) * 0.5);
        ball.vz *= 0.65;
      } else {
        ball.vz = -ball.vz * 0.45;
        ball.vx *= 0.6;
        ball.z = prevZ >= 0 ? 0.22 : -0.22;
      }
      ball.isSpiked = false;
      ball.isSuperSpike = false;
    }

    if (ball.y <= BALL_RADIUS) {
      ball.y = BALL_RADIUS;
      spawnSand(ball.x, 0.05, ball.z, 14);
      const inBounds = Math.abs(ball.x) <= HALF_W + 0.12 && Math.abs(ball.z) <= HALF_L + 0.12;
      triggerLandingMark(ball.x, ball.z, inBounds);

      if (!inBounds) {
        const winner = lastTouchTeam === 'player' ? 'cpu' : 'player';
        awardPoint(winner, '¡AFUERA!');
      } else if (ball.z > 0) {
        awardPoint('cpu', matchConfig.is2PLocal ? '¡PUNTO J2!' : 'PUNTO RIVAL');
      } else {
        awardPoint('player', matchConfig.is2PLocal ? '¡PUNTO J1!' : '¡PUNTO!');
      }
    }
  }

  ballMesh.position.set(ball.x, ball.y, ball.z);

  targetRing.position.set(ball.x, 0.03, ball.z);
  const scale = THREE.MathUtils.clamp(1.3 - ball.y * 0.1, 0.45, 1.3);
  targetRing.scale.set(scale, scale, 1);
  targetRing.material.color.setHex(ball.isSuperSpike ? 0xfacc15 : (ball.isSpiked ? 0xef4444 : 0x0f172a));

  if ((state === 'serve' || state === 'serveToss') && (serveTeam === 'player' || matchConfig.is2PLocal)) {
    const { tx, tz } = computeServeTarget(serveTeam, 0.72, false);
    landingRing.visible = true;
    landingRing.position.set(tx, 0.035, tz);
    const pulse = 0.9 + Math.sin(performance.now() * 0.014) * 0.15;
    landingRing.scale.set(pulse, pulse, 1);
    landingRing.material.color.setHex(0xfacc15);
  } else if (state === 'rally') {
    const pred = predictBallLanding();
    landingRing.visible = true;
    landingRing.position.set(pred.x, 0.035, pred.z);
    const pulse = 0.9 + Math.sin(performance.now() * 0.014) * 0.15;
    landingRing.scale.set(pulse, pulse, 1);
    const inCourt = Math.abs(pred.x) <= HALF_W && Math.abs(pred.z) <= HALF_L;
    const isSetReady = lastTouchTeam === 'player' && sideTouches >= 1 && sideTouches < 3 && pred.z > 0.5 && pred.z < 5.5;
    landingRing.material.color.setHex(isSetReady ? 0xa3e635 : (inCourt ? 0x38bdf8 : 0xf97316));
  } else {
    landingRing.visible = false;
  }

  if (state === 'rally' && (ball.isSpiked || ball.isSuperSpike)) {
    trailTick += dt;
    if (trailTick > 0.022) {
      trailTick = 0;
      const slot = trail.find((t) => t.life <= 0);
      if (slot) {
        slot.life = 0.28;
        slot.mesh.position.set(ball.x, ball.y, ball.z);
        slot.mesh.material.color.setHex(ball.isSuperSpike ? 0xfacc15 : 0xf97316);
        slot.mesh.visible = true;
      }
    }
  }
  trail.forEach((t) => {
    if (t.life > 0) {
      t.life -= dt;
      const alpha = Math.max(0, t.life / 0.28);
      t.mesh.material.opacity = alpha * 0.78;
      t.mesh.scale.setScalar(0.5 + alpha * 0.9);
      if (t.life <= 0) t.mesh.visible = false;
    }
  });
}

function updateCamera(dt) {
  const baseFov = camera.userData.baseFov || 54;
  if (fovPunch > 0.01) {
    fovPunch = Math.max(0, fovPunch - dt * 16);
  } else {
    fovPunch = 0;
  }
  const desiredFov = baseFov + fovPunch;
  if (Math.abs(camera.fov - desiredFov) > 0.05) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, Math.min(1, dt * 14));
    camera.updateProjectionMatrix();
  }

  if (state === 'entrance') {
    const t = 5.0 - entranceTimer;
    const camX = Math.sin(t * 0.85) * 4.2;
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, camX, dt * 3.5);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, 3.6, dt * 3.5);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 8.6, dt * 3.5);
    camera.lookAt(0, 1.35, 0);
    return;
  }
  if (state === 'pointPause' && replayActive) {
    // Low-angle cinematic replay tracking the ball
    const camX = THREE.MathUtils.clamp(ball.x * 0.75 + (ball.x >= 0 ? -2.8 : 2.8), -5.6, 5.6);
    const camY = 2.65 + Math.max(0, (ball.y - 1.5) * 0.35);
    const camZ = THREE.MathUtils.clamp(ball.z + 5.6, 2.2, 11.4);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, camX, dt * 5.2);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, camY, dt * 5.2);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, camZ, dt * 5.2);
    camera.lookAt(ball.x * 0.65, Math.max(1.0, ball.y * 0.6), ball.z * 0.65);
    return;
  }
  if (matchConfig.is2PLocal) {
    // Side-view camera for fair 2-player local play
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, 15.8, dt * 4);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, 6.8, dt * 4);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, ball.z * 0.25, dt * 4);
    camera.lookAt(0, 1.4, ball.z * 0.15);
    return;
  }

  const portraitPad = camera.userData.isPortrait ? 2.4 : 0;
  const focusX = ball.x * 0.32;
  const targetCamX = THREE.MathUtils.clamp(focusX, -2.5, 2.5);
  const targetCamZ = 13.8 + portraitPad + Math.max(0, ball.z * 0.15);
  const targetCamY = 6.1 + portraitPad * 0.35 + Math.max(0, (ball.y - 2.5) * 0.22);

  camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, dt * 4.5);
  camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, dt * 4.5);
  camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, dt * 4.5);

  if (shakeAmount > 0) {
    camera.position.x += (Math.random() - 0.5) * shakeAmount;
    camera.position.y += (Math.random() - 0.5) * shakeAmount;
    shakeAmount = Math.max(0, shakeAmount - dt * 1.4);
  }

  camera.lookAt(ball.x * 0.2, 1.4, -1.2);
}

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  let dt = rawDt;
  if (hitstopTimer > 0) {
    hitstopTimer = Math.max(0, hitstopTimer - rawDt);
    dt = 0;
  } else if (slowMoTimer > 0) {
    slowMoTimer = Math.max(0, slowMoTimer - rawDt);
    dt = rawDt * 0.35;
  }

  if (state === 'menu' && !paused && !matchIntroActive) {
    updateMenuPreview(dt);
    updateParticles(rawDt, false, 1.2);
  }

  if (!paused && state !== 'menu' && !matchIntroActive) {
    pollGamepads();
    updateReferee(rawDt);
    if (calloutTimer > 0) {
      calloutTimer -= dt;
      if (calloutTimer <= 0) calloutEl.classList.add('hidden');
    }

    if (state === 'entrance') {
      entranceTimer -= dt;
      if (entranceTimer <= 0) {
        resetPositionsForServe();
        sfx.playWhistle();
        showCallout('¡A JUGAR!', 1.0);
      }
    } else if (state === 'serve') {
      if (serveTeam === 'player' || matchConfig.is2PLocal) {
        serveOscTime += dt;
        const pct = Math.round((0.5 + 0.5 * Math.sin(serveOscTime * 4.2)) * 100);
        serveBarFill.style.width = `${pct}%`;
      } else {
        cpuServeTimer -= dt;
        if (cpuServeTimer <= 0) {
          const cpuJump = diffKey !== 'easy' && Math.random() < DIFFICULTY[diffKey].spikeProb * 0.45;
          performServe(0.5 + Math.random() * 0.42, cpuJump);
        }
      }
    } else if (state === 'serveToss') {
      ball.vy += GRAVITY * dt;
      ball.y += ball.vy * dt;
      ballMesh.position.set(ball.x, ball.y, ball.z);
      const pct = Math.round(THREE.MathUtils.clamp((ball.y - 1.3) / 2.6, 0, 1) * 100);
      serveBarFill.style.width = `${pct}%`;
      if (ball.y <= 1.25 && ball.vy < 0) {
        performServe(0.42, false);
      }
    } else if (state === 'pointPause') {
      pointPauseTimer -= dt;
      if (replayActive && replayBuffer.length > 0) {
        const frame = replayBuffer[Math.min(Math.floor(replayCursor), replayBuffer.length - 1)];
        replayCursor += dt * 38; // ~0.63x slow-motion replay
        ball.x = frame.bx;
        ball.y = frame.by;
        ball.z = frame.bz;
        frame.players.forEach((fp, i) => {
          if (players[i]) {
            players[i].x = fp.x;
            players[i].y = fp.y;
            players[i].z = fp.z;
          }
        });
      }
      if (pointPauseTimer <= 0) {
        resetPositionsForServe();
      }
    }

    if ((state === 'serve' || state === 'serveToss') && (serveTeam === 'player' || matchConfig.is2PLocal)) {
    const { tx, tz } = computeServeTarget(serveTeam, 0.72, false);
    landingRing.visible = true;
    landingRing.position.set(tx, 0.035, tz);
    const pulse = 0.9 + Math.sin(performance.now() * 0.014) * 0.15;
    landingRing.scale.set(pulse, pulse, 1);
    landingRing.material.color.setHex(0xfacc15);
  } else if (state === 'rally') {
      replayBuffer.push({
        bx: ball.x,
        by: ball.y,
        bz: ball.z,
        players: players.map((p) => ({ x: p.x, y: p.y, z: p.z }))
      });
      if (replayBuffer.length > 90) replayBuffer.shift();
    }

    if (dt > 0) {
      if (!replayActive) updatePlayers(dt);
      else players.forEach((p) => animatePlayerVisual(p, dt));
      updateBall(dt);
    }
    updateCamera(rawDt);
    updateParticles(rawDt, state === 'pointPause', Math.hypot(wind.x, wind.z));
  }

  if (matchIntroActive) {
    updateIntroPreviews(dt);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, 0, dt * 4);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, 3.5, dt * 4);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 8.1, dt * 4);
    camera.lookAt(0, 1.25, 1.35);
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

// Input handlers
window.addEventListener('keydown', (e) => {
  if (matchIntroActive) {
    if (e.code === 'Escape') closeMatchIntro();
    return;
  }
  keys[e.code] = true;
  const p1 = matchConfig.isCoop2P ? players[0] : players[activePlayerIdx];
  if (state === 'entrance' && (e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    e.preventDefault();
    entranceTimer = 0;
    resetPositionsForServe();
    sfx.playWhistle();
    showCallout('¡A JUGAR!', 1.0);
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) triggerPlayerJumpOrAction(p1, false);
  } else if (e.code === 'KeyE') {
    if (!e.repeat) triggerPlayerJumpOrAction(p1, true);
  } else if (e.code === 'ShiftLeft') {
    if (!e.repeat) triggerDive(p1, false);
  } else if (e.code === 'KeyQ' || e.code === 'Tab') {
    e.preventDefault();
    if (!e.repeat) switchActivePlayer();
  } else if (matchConfig.is2PLocal || matchConfig.isCoop2P) {
    const p2 = players.find((p) => p.controlType === 'p2');
    if (e.code === 'Enter' && !e.repeat) triggerPlayerJumpOrAction(p2, false);
    else if ((e.code === 'KeyM' || e.code === 'Slash') && !e.repeat) triggerPlayerJumpOrAction(p2, true);
    else if (e.code === 'ShiftRight' && !e.repeat) triggerDive(p2, true);
  }
  if (
    e.code === 'KeyR' &&
    state !== 'menu' &&
    overlay.classList.contains('hidden') &&
    tournOverlay.classList.contains('hidden')
  ) {
    launchMatch(matchConfig);
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('blur', () => {
  Object.keys(keys).forEach((k) => { keys[k] = false; });
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (state === 'menu' || paused || matchConfig.is2PLocal) return;
  if (e.button === 0) triggerPlayerJumpOrAction(players[activePlayerIdx], false);
  if (e.button === 2) triggerDive(players[activePlayerIdx], false);
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch controls bindings
let joyPointerId = null;
const updateTouchJoystick = (clientX, clientY) => {
  const rect = touchJoyEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = 40;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  touchAxes.x = dx / maxR;
  touchAxes.y = dy / maxR;
  touchKnobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
};

touchJoyEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  joyPointerId = e.pointerId;
  touchJoyEl.setPointerCapture(e.pointerId);
  updateTouchJoystick(e.clientX, e.clientY);
});
touchJoyEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  updateTouchJoystick(e.clientX, e.clientY);
});
const resetTouchJoy = (e) => {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  touchAxes.x = 0;
  touchAxes.y = 0;
  touchKnobEl.style.transform = 'translate(-50%, -50%)';
};
touchJoyEl.addEventListener('pointerup', resetTouchJoy);
touchJoyEl.addEventListener('pointercancel', resetTouchJoy);

tbtnJump.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const p1 = matchConfig.isCoop2P ? players[0] : players[activePlayerIdx];
  triggerPlayerJumpOrAction(p1, false);
});
tbtnFeint.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const p1 = matchConfig.isCoop2P ? players[0] : players[activePlayerIdx];
  triggerPlayerJumpOrAction(p1, true);
});
tbtnDive.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const p1 = matchConfig.isCoop2P ? players[0] : players[activePlayerIdx];
  triggerDive(p1, false);
});
tbtnSwitch.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  switchActivePlayer();
});

// Menu UI bindings
function updateMenuVisibility() {
  const isTourn = selectedMode === 'tournament' || selectedMode === 'tournament2p';
  const showNames = selectedMode === '2p' || selectedMode === 'coop2p' || selectedMode === 'tournament2p';
  groupSetsEl.classList.toggle('hidden', isTourn || selectedMode === 'practice');
  groupDiffEl.classList.toggle('hidden', selectedMode === '2p' || selectedMode === 'practice');
  groupOppEl.classList.toggle('hidden', isTourn || selectedMode === 'practice');
  groupNamesEl.classList.toggle('hidden', !showNames);
  oppLabelEl.textContent = selectedMode === '2p' ? 'Selección J2' : 'Rival';
}

function selectMenuMode(mode) {
  selectedMode = mode;
  document.querySelectorAll('#mode-select button').forEach((button) => {
    button.classList.toggle('active', button.dataset.mode === mode);
  });
  updateMenuVisibility();
}

function openMenuConfig(mode, title, subtitle, playLabel = 'JUGAR') {
  selectMenuMode(mode);
  modalTitle.textContent = title;
  modalSubtitle.textContent = subtitle;
  btnPlay.textContent = playLabel;
  btnResume.classList.add('hidden');
  btnContinueTourn.classList.add('hidden');
  modalStatsEl.classList.add('hidden');
  menuConfig.classList.remove('hidden');
  overlay.classList.remove('paused');
}

function closeMenuConfig() {
  menuConfig.classList.add('hidden');
  modalTitle.textContent = 'VÓLEY 3D';
  modalSubtitle.textContent = 'Elegí tu partido.';
  btnPlay.textContent = 'Jugar';
}

function syncMenuSoundIcon() {
  menuSoundToggle.textContent = btnSound.textContent;
  menuSoundToggle.classList.toggle('muted', btnSound.classList.contains('muted'));
}

const TIME_ICONS = { day: '☀️', sunset: '🌅', night: '🌙' };
const TIME_LABELS = { day: 'DÍA', sunset: 'TARDE', night: 'NOCHE' };

function updateMenuBadges() {
  const home = getNationById(nationSelect.value) || NATIONS[0];
  const oppVal = oppSelect.value;
  const awayLabel = oppVal === 'random' ? 'ALEATORIO' : (getNationById(oppVal)?.code || 'BRA');
  const modeLabel = selectedMode === '1v1' ? '1V1' : '2V2';
  if (menuMatchupPill) {
    menuMatchupPill.textContent = `${home.code} vs ${awayLabel} • ${modeLabel} • ${TIME_LABELS[selectedTime] || 'DÍA'}`;
  }
  if (menuTimeToggle) {
    menuTimeToggle.textContent = TIME_ICONS[selectedTime] || '☀️';
  }
  if (menuTournBadge) {
    const hasActiveTourn = Boolean(tournament && (tournament.stage === 'groups' || tournament.stage === 'knockout'));
    menuTournBadge.classList.toggle('hidden', !hasActiveTourn);
  }
}

menuQuickButton.addEventListener('click', () => {
  selectMenuMode(selectedMode === '1v1' ? '1v1' : '2v2');
  startQuickOr2P();
});

menuQuickEdit?.addEventListener('click', () => {
  openMenuConfig(selectedMode === '1v1' ? '1v1' : '2v2', 'PARTIDO RÁPIDO', 'Elegí equipos, estadio y sets.');
});

menuTimeToggle?.addEventListener('click', () => {
  const order = ['day', 'sunset', 'night'];
  selectedTime = order[(order.indexOf(selectedTime) + 1) % order.length];
  setTimeOfDay(selectedTime);
  document.querySelectorAll('#time-select button').forEach((b) => {
    b.classList.toggle('active', b.dataset.time === selectedTime);
  });
  updateMenuBadges();
  persistSaveData();
});

menuTournamentButton.addEventListener('click', () => {
  if (tournament && (tournament.stage === 'groups' || tournament.stage === 'knockout')) {
    openTournamentHub();
    return;
  }
  selectMenuMode('tournament');
  startQuickOr2P();
});

menuPracticeButton.addEventListener('click', () => {
  selectMenuMode('practice');
  startQuickOr2P();
});

menuTwoPlayerButton.addEventListener('click', () => {
  openMenuConfig('2p', '2 JUGADORES', 'Elegí los equipos y los nombres.', 'JUGAR 2 JUGADORES');
});

const openSettings = () => openMenuConfig('2v2', 'AJUSTES', 'Personalizá gráficos, estadio y dificultad.');
menuSettingsButton.addEventListener('click', openSettings);
menuSettingsShortcut.addEventListener('click', openSettings);
menuConfigBack.addEventListener('click', closeMenuConfig);
menuSoundToggle.addEventListener('click', () => btnSound.click());

document.querySelectorAll('#mode-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mode-select button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.dataset.mode;
    updateMenuVisibility();
    updateMenuBadges();
  });
});

document.querySelectorAll('#format-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#format-select button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedFormat = btn.dataset.fmt;
  });
});

document.querySelectorAll('#time-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#time-select button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedTime = btn.dataset.time;
    setTimeOfDay(selectedTime);
    updateMenuBadges();
    persistSaveData();
  });
});

document.querySelectorAll('#diff-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#diff-select button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    diffKey = btn.dataset.diff;
    persistSaveData();
  });
});

document.querySelectorAll('#graphics-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#graphics-select button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    graphicsQuality = btn.dataset.gfx;
    setGraphicsQuality(graphicsQuality);
    persistSaveData();
  });
});

document.querySelectorAll('#ball-select button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.ball;
    if (!(saveData.unlockedBalls || ['classic']).includes(id)) return;
    selectedBall = id;
    setBallSkin(selectedBall);
    updateBallSelectorUI();
    persistSaveData();
  });
});

nationSelect.addEventListener('change', () => {
  updateMenuBadges();
  persistSaveData();
});
oppSelect.addEventListener('change', () => updateMenuBadges());
btnPlay.addEventListener('click', startQuickOr2P);
btnContinueTourn.addEventListener('click', () => {
  if (tournament) openTournamentHub();
});

btnIntroBack.addEventListener('click', closeMatchIntro);
btnIntroPlay.addEventListener('click', () => {
  if (!pendingMatchConfig) return;
  launchMatch(pendingMatchConfig);
});

btnResume.addEventListener('click', () => {
  paused = false;
  overlay.classList.remove('paused');
  overlay.classList.add('hidden');
});

btnMenu.addEventListener('click', () => {
  if (state === 'menu') return;
  paused = true;
  modalTitle.textContent = 'PAUSA';
  modalSubtitle.textContent = 'Seguí jugando o empezá otro partido.';
  modalSetup.classList.remove('hidden');
  menuConfig.classList.remove('hidden');
  overlay.classList.add('paused');
  btnPlay.textContent = 'NUEVO PARTIDO';
  btnResume.classList.remove('hidden');
  overlay.classList.remove('hidden');
});

btnMusic.addEventListener('click', () => {
  sfx.musicEnabled = !sfx.musicEnabled;
  btnMusic.classList.toggle('muted', !sfx.musicEnabled);
  if (sfx.musicEnabled) sfx.startMusic();
  else sfx.stopMusic();
  persistSaveData();
});

btnSound.addEventListener('click', () => {
  sfx.enabled = !sfx.enabled;
  btnSound.textContent = sfx.enabled ? '🔊' : '🔇';
  syncMenuSoundIcon();
  if (!sfx.enabled) sfx.stopMusic();
  else if (sfx.musicEnabled) sfx.startMusic();
  persistSaveData();
});

// Tournament Hub bindings
btnTournPlay.addEventListener('click', () => {
  const next = tournament?.getNextPlayerMatch();
  if (!next) return;
  oppNation = next.opponent;
  openMatchIntro({
    teamMode: '2v2',
    is2PLocal: false,
    isCoop2P: Boolean(tournament.isCoop),
    isTournament: true,
    isPractice: false,
    pointsPerSet: tournament.pointsPerSet,
    maxSets: next.maxSets,
    allowDraw: next.allowDraw
  }, 'tournament');
});

btnTournSim.addEventListener('click', () => {
  const next = tournament?.getNextPlayerMatch();
  if (!next) return;
  const res = tournament._simulateMatch(playerNation.id, next.opponent.id, next.allowDraw);
  tournament.submitPlayerMatchResult(res.setsA, res.setsB);
  openTournamentHub();
});

btnTournExit.addEventListener('click', () => {
  tournOverlay.classList.add('hidden');
  menuPreviewPlayers.forEach(({ visual }) => { visual.root.visible = true; });
  modalTitle.textContent = 'VÓLEY 3D';
  modalSubtitle.textContent = 'Elegí tu partido.';
  modalStatsEl.classList.add('hidden');
  menuConfig.classList.add('hidden');
  overlay.classList.remove('paused');
  btnPlay.textContent = 'Jugar';
  btnResume.classList.add('hidden');
  overlay.classList.remove('hidden');
});

// Initialize saved settings & UI
loadSaveData();
syncMenuSoundIcon();
setTimeOfDay(selectedTime);
setGraphicsQuality(graphicsQuality);
setBallSkin(selectedBall);
const totalTitles = Object.values(saveData.titles || {}).reduce((s, v) => s + v, 0);
if (saveData.wins > 0 || saveData.losses > 0 || totalTitles > 0) {
  modalSubtitle.textContent = `Récord: ${saveData.wins}V - ${saveData.losses}D • Copas del Mundo: ${totalTitles}`;
}
document.querySelectorAll('#diff-select button').forEach((b) => {
  b.classList.toggle('active', b.dataset.diff === diffKey);
});
document.querySelectorAll('#time-select button').forEach((b) => {
  b.classList.toggle('active', b.dataset.time === selectedTime);
});
document.querySelectorAll('#graphics-select button').forEach((b) => {
  b.classList.toggle('active', b.dataset.gfx === graphicsQuality);
});
updateBallSelectorUI();
updateMenuVisibility();
updateMenuBadges();

// Intro de arranque (se salta con cualquier tecla; ?nointro la desactiva)
playIntro();
