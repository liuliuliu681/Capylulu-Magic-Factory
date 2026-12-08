import * as THREE from 'three';

export interface ParticleTextureBundle {
  star4: THREE.CanvasTexture;
  sparkStreak: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates crisp procedural Canvas2D sprite textures for three.quarks
 * so zero external PNG downloads can fail or stall.
 */
export function createParticleTextures(): ParticleTextureBundle {
  const star4 = buildStar4Texture();
  const sparkStreak = buildStreakTexture();
  const softGlow = buildSoftGlowTexture();

  return {
    star4,
    sparkStreak,
    softGlow,
    dispose: () => {
      star4.dispose();
      sparkStreak.dispose();
      softGlow.dispose();
    }
  };
}

function buildStar4Texture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const halo = ctx.createRadialGradient(c, c, 2, c, c, c);
  halo.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  halo.addColorStop(0.24, 'rgba(255, 245, 220, 0.72)');
  halo.addColorStop(0.65, 'rgba(255, 230, 195, 0.14)');
  halo.addColorStop(1.0, 'rgba(255, 230, 195, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point star flare
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(c, 6);
  ctx.quadraticCurveTo(c + 6, c - 6, size - 6, c);
  ctx.quadraticCurveTo(c + 6, c + 6, c, size - 6);
  ctx.quadraticCurveTo(c - 6, c + 6, 6, c);
  ctx.quadraticCurveTo(c - 6, c - 6, c, 6);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStreakTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.35, 'rgba(255,244,216,0.55)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.98)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1, 0.45);
  const rad = ctx.createRadialGradient(0, 0, 4, 0, 0, w * 0.48);
  rad.addColorStop(0.0, 'rgba(255,255,255,1)');
  rad.addColorStop(0.45, 'rgba(255,245,220,0.65)');
  rad.addColorStop(1.0, 'rgba(255,240,210,0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSoftGlowTexture(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 2, c, c, c);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,246,228,0.65)');
  g.addColorStop(0.75, 'rgba(255,235,205,0.16)');
  g.addColorStop(1.0, 'rgba(255,235,205,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
