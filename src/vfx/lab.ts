import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { REWARD_LID_OPEN_RAD } from '../config/defaultConfig';
import { OrangeBlossom, BLOSSOM_END } from './OrangeBlossom';
import { StarlightSpell } from './StarlightSpell';
import { CollectorProcession } from './CollectorProcession';
import { DreamVaultCeremony } from './DreamVaultCeremony';
import { SoundEngine } from '../audio/SoundEngine';
import { RewardNotice } from '../ui/RewardNotice';
import { dreamThemeFor } from '../ui/DreamCardThemes';
import { loadCardCatalog } from '../cards/cardCatalog';
import type { UrFxOverride } from '../cards/HoloCardRenderer';
import type { CardRevealOverlay, RevealEntry } from '../ui/CardRevealOverlay';
import type { WorkshopThemeName } from '../scene/WorkshopTheme';
import '../styles/main.css';
import '../styles/starlight.css';
import './lab.css';

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const canvas = element<HTMLCanvasElement>('preview');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setClearColor(0x272335);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(37, 1, 0.05, 40);
const fx = new OrangeBlossom();
const starlight = new StarlightSpell();
const procession = new CollectorProcession();
const dreamCeremony = new DreamVaultCeremony();
scene.add(fx.group, starlight.group, procession.group, dreamCeremony.group);

const base = new THREE.Mesh(
  new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.55), new THREE.Vector2(0.82, -0.55), new THREE.Vector2(1.00, -0.47),
    new THREE.Vector2(1.05, -0.36), new THREE.Vector2(1.04, -0.25), new THREE.Vector2(0.94, -0.19),
    new THREE.Vector2(0.87, -0.21), new THREE.Vector2(0.78, -0.35), new THREE.Vector2(0, -0.36)
  ], 96),
  new THREE.MeshStandardMaterial({ color: '#bc6948', roughness: 0.28, metalness: 0.18 })
);
scene.add(base);
const rim = new THREE.Mesh(
  new THREE.TorusGeometry(1.035, 0.014, 10, 96),
  new THREE.MeshStandardMaterial({ color: '#e9ba7c', metalness: 0.66, roughness: 0.27 })
);
rim.rotation.x = Math.PI / 2;
rim.position.y = -0.28;
scene.add(rim);

let lid: THREE.Object3D | undefined;
let hingeY = 0;
let seam: THREE.MeshStandardMaterial | undefined;
const origSeamColor = new THREE.Color('#ff8c38');
const seamAccentColor = new THREE.Color();
const status = element('status');

void new GLTFLoader().loadAsync('./assets/workshop/orange-reward-pod.glb').then(({ scene: pod }) => {
  lid = pod.getObjectByName('RewardLidPivot');
  hingeY = lid?.position.y ?? 0;
  const seamMesh = pod.getObjectByName('SeamGlow');
  if (seamMesh instanceof THREE.Mesh && seamMesh.material instanceof THREE.MeshStandardMaterial) {
    seam = seamMesh.material;
    origSeamColor.copy(seam.emissive);
  }
  pod.position.y = -0.64;
  base.visible = rim.visible = false;
  scene.add(pod);
}).catch(() => {
  status.textContent = '宝盒模型不可用，当前使用实验台底座。';
});

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: '#383349', roughness: 0.82 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.56;
scene.add(floor);
scene.fog = new THREE.FogExp2(0x282336, 0.084);
scene.add(new THREE.HemisphereLight('#ffe0b5', '#866787', 1.7));
const light = new THREE.DirectionalLight('#ffdfb0', 3);
light.position.set(2, 4, 3);
scene.add(light);
const bounce = new THREE.PointLight('#ffbb6f', 0, 4, 2);
bounce.position.y = 0.28;
scene.add(bounce);

const inputs = {
  time: element<HTMLInputElement>('time'),
  loop: element<HTMLInputElement>('loop'),
  compare: element<HTMLInputElement>('compare'),
  density: element<HTMLInputElement>('density'),
  palette: element<HTMLSelectElement>('palette'),
  mode: element<HTMLSelectElement>('mode'),
  gentle: element<HTMLInputElement>('gentle')
};

const urControls = {
  emissiveOnly: element<HTMLInputElement>('ur-emissive-only'),
  showEmissive: element<HTMLInputElement>('ur-show-emissive'),
  showFg: element<HTMLInputElement>('ur-show-fg'),
  showParticles: element<HTMLInputElement>('ur-show-particles'),
  glowMode: element<HTMLSelectElement>('ur-glow-mode'),
  particleType: element<HTMLSelectElement>('ur-particle-type'),
  glowStrength: element<HTMLInputElement>('ur-glow-strength'),
  fgSway: element<HTMLInputElement>('ur-fg-sway'),
  fgSpeed: element<HTMLInputElement>('ur-fg-speed'),
  reset: element<HTMLButtonElement>('ur-reset')
};
let slidersEdited = false;

const button = element<HTMLButtonElement>('play');
const record = element<HTMLButtonElement>('record');
const themeSelect = element<HTMLSelectElement>('theme');
const previewStage = element('lab-reward-stage');
const previewNotice = new RewardNotice(previewStage);
const sound = new SoundEngine();
const hasSound = () => element<HTMLInputElement>('lab-sound').checked;

function applyPreviewLayers(): void {
  for (const key of ['theme', 'rim', 'aura', 'burst']) {
    previewStage.setAttribute('data-hide-' + key, String(!element<HTMLInputElement>('lab-' + key).checked));
  }
  const noticeEnabled = element<HTMLInputElement>('lab-notice').checked;
  previewNotice.enabled = noticeEnabled;
  appraisal?.setRewardNoticeEnabled(noticeEnabled);
}
let isPreviewOpen = false;
let appraisal: CardRevealOverlay | undefined;
const stageColors = { day: new THREE.Color('#465166'), night: new THREE.Color('#221d41') };
const stageFloor = { day: new THREE.Color('#514958'), night: new THREE.Color('#2b2545') };
const nightStage = () => themeSelect.value === 'night';

function buildUrOverride(): UrFxOverride {
  const override: UrFxOverride = {
    emissiveOnly: urControls.emissiveOnly.checked,
    showEmissive: urControls.showEmissive.checked,
    showFg: urControls.showFg.checked,
    showParticles: urControls.showParticles.checked
  };
  if (urControls.glowMode.value !== '') override.glowMode = Number(urControls.glowMode.value);
  if (urControls.particleType.value !== '') override.particleType = Number(urControls.particleType.value);
  if (slidersEdited) {
    override.glowStrength = Number(urControls.glowStrength.value);
    override.fgSway = Number(urControls.fgSway.value);
    override.fgSpeed = Number(urControls.fgSpeed.value);
  }
  return override;
}

function pushUrOverride(): void {
  appraisal?.getRenderer().setUrFxOverride(buildUrOverride());
}

void loadCardCatalog().then((catalog) => {
  const select = element<HTMLSelectElement>('card');
  const second = element<HTMLSelectElement>('card-second');
  const third = element<HTMLSelectElement>('card-third');
  const link = element<HTMLAnchorElement>('card-preview');

  const syncSlidersFromCard = () => {
    const card = catalog.byId.get(select.value);
    const ur = card?.params.urFx;
    if (ur && !slidersEdited) {
      urControls.glowStrength.value = String(ur.glowStrength);
      urControls.fgSway.value = String(ur.fgSway);
      urControls.fgSpeed.value = String(ur.fgSpeed);
    }
  };

  for (const field of [second, third]) field.add(new Option('—', ''));
  for (const card of catalog.cards) {
    const label = `#${card.index} ${card.title} (${card.rarity})`;
    select.add(new Option(label, card.id));
    second.add(new Option(label, card.id));
    third.add(new Option(label, card.id));
  }
  select.value = 'card_26';
  select.onchange = () => {
    link.href = `./?cardtest=1&card=${select.value}`;
    syncSlidersFromCard();
  };
  select.onchange(new Event('change'));

  const resetUrControls = () => {
    slidersEdited = false;
    urControls.emissiveOnly.checked = false;
    urControls.showEmissive.checked = true;
    urControls.showFg.checked = true;
    urControls.showParticles.checked = true;
    urControls.glowMode.value = '';
    urControls.particleType.value = '';
    syncSlidersFromCard();
    appraisal?.getRenderer().clearUrFxOverride();
  };

  for (const ctrl of [urControls.emissiveOnly, urControls.showEmissive, urControls.showFg, urControls.showParticles, urControls.glowMode, urControls.particleType]) {
    ctrl.addEventListener('change', pushUrOverride);
  }
  for (const slider of [urControls.glowStrength, urControls.fgSway, urControls.fgSpeed]) {
    slider.addEventListener('input', () => {
      slidersEdited = true;
      pushUrOverride();
    });
  }
  urControls.reset.addEventListener('click', resetUrControls);

  const applyPreset = (modeVal: string, c1: string, c2 = '', c3 = '') => {
    inputs.mode.value = modeVal;
    select.value = c1;
    second.value = c2;
    third.value = c3;
    select.onchange?.(new Event('change'));
    t = playbackStart();
    draw();
  };
  element('preset-ur').onclick = () => applyPreset('1u', 'card_25');
  element('preset-xr').onclick = () => applyPreset('1c', 'card_17');
  element('preset-mix3').onclick = () => applyPreset('3u', 'card_05', 'card_17', 'card_32');
  element('preset-dream3').onclick = () => applyPreset('3u', 'card_25', 'card_26', 'card_30');

  const close = () => {
    appraisal?.getRenderer().clearUrFxOverride();
    appraisal?.hide();
    previewNotice.clear();
    previewStage.hidden = true;
    isPreviewOpen = false;
  };
  element('lab-exit-preview').onclick = close;
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isPreviewOpen) close();
  });

  const open = async (isAppraisal: boolean) => {
    if (isPreviewOpen) return;
    const ids = [select.value];
    if (!isAppraisal && (second.value || third.value)) ids.push(second.value || 'card_01', third.value || 'card_02');
    const entries: RevealEntry[] = ids.map((id) => {
      const card = catalog.byId.get(id)!;
      return { card, isNew: true, ownedCount: 1, flavorText: card.subtitle };
    });
    isPreviewOpen = true;
    if (hasSound()) {
      sound.setTheme(themeSelect.value as WorkshopThemeName, true);
      sound.unlock(false);
    }
    previewStage.hidden = false;
    previewStage.dataset.theme = themeSelect.value;
    try {
      if (!appraisal) {
        const { CardRevealOverlay } = await import('../ui/CardRevealOverlay');
        if (!isPreviewOpen) return;
        appraisal = new CardRevealOverlay(previewStage, {
          onCloseToWorkshop: close,
          onReturnCollected: close,
          onCollect: async () => ({ isNew: true }),
          onFlipAudio: () => { if (hasSound()) sound.playCardFlip(); },
          onRevealResultAudio: (isNew, premium, card) => {
            if (!hasSound()) return;
            if (premium) sound.playPremiumReveal(card);
            else if (isNew) sound.playNewCardChime();
            else sound.playDuplicateChime();
          },
          onUiClick: () => {},
          onCardPreviewAudio: () => {},
          onCollected: (ordinal, isNew, _premium, card) => {
            if (!hasSound()) return;
            sound.playCardCollected(ordinal, isNew, card.tier, card.rarity === 'UR');
            if (card.rarity === 'UR') sound.playDreamMotif(dreamThemeFor(card.id), true, true);
          },
          onCardArrival: (index) => { if (hasSound()) sound.playSpreadLanding(index); },
          onCardFlight: (card) => { if (hasSound()) sound.playCardFlight(card.rarity); }
        });
        appraisal.setCatalog(catalog);
      }
      appraisal.setLighting(themeSelect.value as WorkshopThemeName);
      appraisal.setReducedFlash(inputs.gentle.checked);
      applyPreviewLayers();
      pushUrOverride();
      if (isAppraisal) {
        await appraisal.openDirectAppraisal(entries[0]);
      } else {
        const rarity = entries.some(({ card }) => card.rarity === 'UR') ? 'UR'
          : entries.some(({ card }) => card.rarity === 'XR') ? 'XR' : 'R';
        previewNotice.show(rarity, 'omen', false);
        if (hasSound() && rarity !== 'R') sound.playRewardOmen(rarity);
        await appraisal.startRevealSequence(
          entries,
          {
            x: innerWidth * 0.5 - 1,
            y: innerHeight * 0.67 - 1,
            width: 2,
            height: 2,
            centerX: innerWidth * 0.5,
            centerY: innerHeight * 0.67
          },
          { id: 'vfx-preview', cardIds: ids, claimed: 0 }
        );
      }
    } catch {
      close();
      status.textContent = '试验卡面未能加载。';
    }
  };

  for (const [id, direct] of [['preview-reveal', false], ['preview-ambient', true]] as const) {
    const action = element<HTMLButtonElement>(id);
    action.disabled = false;
    action.onclick = () => void open(direct);
  }
}).catch(() => {
  status.textContent = '卡牌目录暂不可用';
});

let t = 0;
let playing = true;
let recorder: MediaRecorder | undefined;

const playbackStart = () => {
  const m = inputs.mode.value;
  if (m.endsWith('u')) return -0.74;
  return m.startsWith('3') && (m.endsWith('c') || inputs.compare.checked) ? -0.61 : 0;
};

function playback(active: boolean) {
  playing = active;
  button.textContent = active ? '暂停' : '播放';
}

function resolveMode(val: string): { count: 1 | 3; kind: 'basic' | 'collector' | 'ur' } {
  const count: 1 | 3 = val.startsWith('3') ? 3 : 1;
  const kind = val.endsWith('u') ? 'ur' : val.endsWith('c') ? 'collector' : 'basic';
  return { count, kind };
}

function draw() {
  const environment = nightStage() ? 'night' : 'day';
  renderer.setClearColor(stageColors[environment]);
  (scene.fog as THREE.FogExp2).color.copy(stageColors[environment]);
  floor.material.color.copy(stageFloor[environment]);
  light.intensity = nightStage() ? 1.6 : 3;

  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) renderer.setSize(w, h, false);

  const n = inputs.compare.checked ? 2 : 1;
  const primary = Number(inputs.palette.value);
  const { count, kind } = resolveMode(inputs.mode.value);
  const density = Number(inputs.density.value);
  const night = nightStage() ? 1 : 0;

  renderer.setScissorTest(n === 2);
  let lastWellLight = 0;
  let lastDreamGrade: 0 | 2 = 0;

  for (let pass = 0; pass < n; pass++) {
    const x = Math.round((pass * w) / n);
    const width = Math.round(((pass + 1) * w) / n) - x;
    camera.aspect = width / h;
    camera.position.set(0.6, 1.93, Math.max(5.5, 7.55 / camera.aspect));
    camera.lookAt(0, 0.64, -0.45);
    camera.updateProjectionMatrix();
    renderer.setViewport(x, 0, width, h);
    renderer.setScissor(x, 0, width, h);

    const passKind = pass === 0 ? kind : kind === 'ur' ? 'collector' : 'ur';
    const dreamGrade: 0 | 2 = passKind === 'ur' ? 2 : 0;
    const collectorFlag = passKind === 'collector' ? 1 : 0;
    lastDreamGrade = dreamGrade;

    if (dreamGrade > 0) {
      fx.group.visible = starlight.group.visible = procession.group.visible = false;
      dreamCeremony.evaluate(t, density, count, dreamGrade, inputs.gentle.checked, h * dpr, night);
      lastWellLight = dreamCeremony.light.well * 2.6;
    } else if (count === 3 && collectorFlag > 0) {
      fx.group.visible = starlight.group.visible = dreamCeremony.group.visible = false;
      procession.evaluate(t, density, inputs.gentle.checked, h * dpr);
      lastWellLight = procession.light.well * 2.1;
    } else {
      dreamCeremony.group.visible = procession.group.visible = false;
      fx.evaluate(t, density, collectorFlag ? 0.33 : primary, inputs.gentle.checked, count);
      starlight.evaluate(t, density, count, collectorFlag, inputs.gentle.checked, h * dpr);
      lastWellLight = fx.stageLight.well * (collectorFlag ? 2.1 : 1.6);
    }

    bounce.intensity = 0.12 + lastWellLight * (inputs.gentle.checked ? 0.45 : 1);
    const lidProgress = THREE.MathUtils.smoothstep(t, 2.0, 2.54);
    if (lid) {
      lid.rotation.x = -REWARD_LID_OPEN_RAD * lidProgress;
      lid.position.y = hingeY + 0.06 * THREE.MathUtils.smoothstep(lidProgress, 0, 1);
    }
    if (seam) {
      seam.emissive.copy(origSeamColor);
      if (dreamGrade > 0) {
        seamAccentColor.set('#ff84d8');
        seam.emissive.lerp(seamAccentColor, THREE.MathUtils.smoothstep(t, -0.5, 1.5) * 0.8);
      }
      seam.emissiveIntensity = 0.12 + THREE.MathUtils.smoothstep(t, 0.42, 2.0) * (2.25 - 1.2 * lidProgress) + (dreamGrade > 0 ? 0.8 : 0);
    }
    renderer.render(scene, camera);
  }

  const labelFor = (k: 'basic' | 'collector' | 'ur') =>
    k === 'ur' ? '幻梦秘藏 · UR' : k === 'collector' ? '星光典藏 · XR' : '基础收藏 · R';
  const compareKind = kind === 'ur' ? 'collector' : 'ur';
  element('variant').textContent = `${labelFor(kind)} · ${count === 1 ? '单抽' : '三连'}${lastDreamGrade === 2 ? ' ★' : ''}`;
  element('other').textContent = `${labelFor(compareKind)} · ${count === 1 ? '单抽' : '三连'}`;
  element('other').hidden = n === 1;
  inputs.time.value = String(t);
  element('clock').textContent = t.toFixed(2) + ' s';
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function seek(v: number) {
  playback(false);
  t = v;
  draw();
}

inputs.time.oninput = () => seek(inputs.time.valueAsNumber);
document.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) => {
  b.onclick = () => seek(Number(b.dataset.time));
});
button.onclick = () => {
  if (t >= BLOSSOM_END) t = playbackStart();
  playback(!playing);
};
element('shot').onclick = () => {
  draw();
  canvas.toBlob((blob) => {
    if (blob) save(blob, 'orange-blossom-' + t.toFixed(2) + '.png');
  }, 'image/png');
};

const format = typeof MediaRecorder === 'undefined'
  ? undefined
  : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
if (!format || !canvas.captureStream) {
  record.disabled = true;
  status.textContent = '当前浏览器无法录制 WebM，可使用截图。';
}
record.onclick = () => {
  if (!format || recorder) return;
  const stream = canvas.captureStream(30);
  const parts: Blob[] = [];
  try {
    const active = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 5000000 });
    recorder = active;
    active.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    active.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      save(new Blob(parts, { type: format }), 'orange-blossom.webm');
      status.textContent = '录制完成';
      recorder = undefined;
      lock(false);
    };
    t = playbackStart();
    draw();
    active.start();
    lock(true);
    playback(true);
    status.textContent = '正在录制…';
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    recorder = undefined;
    lock(false);
    status.textContent = String(error);
  }
};

function lock(locked: boolean) {
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('input,select,button')) {
    control.disabled = locked;
  }
}

let last = performance.now();
function frame(now: number) {
  if (isPreviewOpen) {
    last = now;
    requestAnimationFrame(frame);
    return;
  }
  if (playing) {
    t += Math.min((now - last) / 1000, 0.08);
    if (t >= BLOSSOM_END) {
      if (recorder) {
        t = BLOSSOM_END;
        playback(false);
        draw();
        recorder.stop();
      } else if (inputs.loop.checked) {
        t = playbackStart();
      } else {
        t = BLOSSOM_END;
        playback(false);
      }
    }
  }
  last = now;
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
