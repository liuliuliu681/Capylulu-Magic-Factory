import { CardNormalizer } from './CardNormalizer';
import { makeCardSilhouette } from './CardSilhouette';
import { CardCatalogItem, HoloCardLayers, HoloCardParams, HoloUrFxParams } from './types';

export interface UrFxOverride {
  emissiveOnly?: boolean;
  showEmissive?: boolean;
  showFg?: boolean;
  showParticles?: boolean;
  glowMode?: number;
  glowStrength?: number;
  particleType?: number;
  fgSway?: number;
  fgSpeed?: number;
}

const DEFAULT_UR_LAYERS: HoloCardLayers = {
  bg: { scale: 1.05, offsetX: 0, offsetY: 0, visible: true },
  sub: { scale: 1, offsetX: 0, offsetY: 0, visible: true },
  frame: { scale: 1, offsetX: 0, offsetY: 0, visible: true },
  foil: { scale: 1, offsetX: 0, offsetY: 0, visible: true },
  emissive: { scale: 1, offsetX: 0, offsetY: 0, visible: true },
  fg: { scale: 1, offsetX: 0, offsetY: 0, visible: true }
};

const DEFAULT_UR_FX: HoloUrFxParams = {
  seasonPreset: '',
  glowStrength: 0.65,
  glowRadius: 1.2,
  glowMode: 1,
  glowSpeed: 1,
  particleType: 1,
  particleDensity: 0.75,
  particleSize: 0.9,
  particleSpeed: 1,
  fgSway: 0.6,
  fgSpeed: 1
};

const DEFAULT_PARAMS: HoloCardParams = {
  subScale: 1.0,
  subOffsetX: 0.0,
  subOffsetY: 0.0,
  bgScale: 1.04,
  depth: 1.5,
  subZ: 0.7,
  shadow: 0.55,
  thickness: 0.01,
  holo: 0.55,
  holoHue: 0,
  sparkle: 0.65,
  faceProtect: 0.72,
  useFoil: true,
  foilStr: 0.85,
  foilColor: '#ffbf3c',
  backHolo: 0.65
};

const VS_SRC = /* glsl */ `
attribute vec2 aPos;
attribute vec2 aUv;
uniform float uFlip;
uniform vec2 uTilt;
uniform float uAspect;
uniform float uCanvasAspect;
uniform float uSliceZ;
uniform float uCardScale;
uniform vec2 uCardOffset;

varying vec2 vUv;
varying vec2 vLocalPos;
varying vec3 vLocalCam;

vec3 rotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
vec3 rotX(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

void main() {
  float halfH = 0.76;
  float halfW = halfH * uAspect;
  vec3 p = vec3(aPos.x * halfW, aPos.y * halfH, uSliceZ);

  vec3 pWorld = rotY(rotX(rotY(p, uFlip), uTilt.x), uTilt.y);

  float camZ = 4.4;
  float fitScale = min(1.0, (uCanvasAspect * 0.92) / max(uAspect, 0.1));
  float fovScale = 4.05 * fitScale * max(uCardScale, 0.01);
  float zDist = camZ - pWorld.z;

  gl_Position = vec4(
    ((pWorld.x * fovScale) / uCanvasAspect) + uCardOffset.x * zDist,
    (pWorld.y * fovScale) + uCardOffset.y * zDist,
    (zDist - camZ) * 0.1,
    zDist
  );

  vUv = aUv;
  vLocalPos = p.xy;
  vLocalCam = rotY(rotX(rotY(vec3(0.0, 0.0, camZ), -uTilt.y), -uTilt.x), -uFlip);
}
`;

const FS_SRC = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec2 vLocalPos;
varying vec3 vLocalCam;

uniform sampler2D uBg;
uniform sampler2D uSub;
uniform sampler2D uFrame;
uniform sampler2D uFoil;
uniform sampler2D uMask;
uniform sampler2D uBack;

uniform float uAspect;
uniform float uPass; // 0 = 正面, 1 = 金属厚度侧边, 2 = 卡背
uniform float uSliceZ;
uniform float uThickness;
uniform float uGlobalAlpha;

uniform float uHasBg;
uniform float uHasSub;
uniform float uHasFrame;
uniform float uHasFoil;
uniform float uHasMask;
uniform float uHasBack;

uniform float uSubScale;
uniform vec2 uSubOffset;
uniform float uBgScale;
uniform float uBackScale;
uniform vec2 uBackOffset;
uniform float uDepth;
uniform float uSubZ;
uniform float uShadow;
uniform float uHolo;
uniform float uHoloHue;
uniform float uSparkle;
uniform float uFaceProtect;
uniform float uFoilStr;
uniform float uUseFoil;
uniform vec3 uFoilColor;
uniform float uBackHolo;
uniform vec2 uTilt;
uniform float uFlip;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 rainbow(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + uHoloHue + vec3(0.0, 0.33, 0.67)));
}

vec3 sparkleLayer(vec2 uv, vec3 viewDir, float scale, float threshold) {
  vec2 st = uv * scale;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 rnd = hash22(id);
  float seed = hash12(id + 17.3);

  vec2 pos = f - (rnd - 0.5) * 0.48;
  float d = length(pos);
  float core = smoothstep(0.30, 0.02, d);
  float crossStar = exp(-abs(pos.x) * 28.0) * exp(-abs(pos.y) * 5.2)
                  + exp(-abs(pos.y) * 28.0) * exp(-abs(pos.x) * 5.2);
  float shape = core + crossStar * 0.55;

  vec3 flakeN = normalize(vec3((rnd.x - 0.5) * 1.45, (rnd.y - 0.5) * 1.45, 1.0));
  vec3 lightDir = normalize(vec3(0.35, 0.55, 1.0));
  vec3 halfVec = normalize(viewDir + lightDir);

  float spec = max(dot(flakeN, halfVec), 0.0);
  float flash = pow(spec, 30.0);
  float twinkle = 0.5 + 0.5 * sin(seed * 6.283 + (viewDir.x * 26.0 + viewDir.y * 22.0));
  float glint = smoothstep(threshold, 1.0, flash * 1.65 + twinkle * 0.48) * pow(twinkle, 2.8);

  vec3 col = mix(vec3(1.0, 0.96, 0.88), rainbow(seed + viewDir.x * 1.5 - viewDir.y), 0.65);
  return col * shape * glint * 1.9;
}

float sampleSoftAlpha(sampler2D tex, vec2 uv, float radius) {
  float a = texture2D(tex, uv).a * 0.36;
  a += texture2D(tex, uv + vec2(radius, 0.0)).a * 0.16;
  a += texture2D(tex, uv + vec2(-radius, 0.0)).a * 0.16;
  a += texture2D(tex, uv + vec2(0.0, radius)).a * 0.16;
  a += texture2D(tex, uv + vec2(0.0, -radius)).a * 0.16;
  return a;
}

vec2 toSubTexUv(vec2 uv) {
  return (uv - 0.5 - uSubOffset) / max(uSubScale, 0.1) + 0.5;
}

vec2 toBackTexUv(vec2 uv) {
  return (uv - 0.5 - uBackOffset) / max(uBackScale, 0.1) + 0.5;
}

vec3 proceduralBack(vec2 uv) {
  vec2 p = uv - 0.5;
  float r = length(p * vec2(uAspect, 1.0));
  vec3 bg = mix(vec3(0.99, 0.94, 0.85), vec3(0.92, 0.81, 0.68), smoothstep(0.0, 0.68, r));

  vec2 grid = abs(fract((uv * vec2(uAspect, 1.0)) * 11.0) - 0.5);
  float diamond = smoothstep(0.47, 0.44, grid.x + grid.y);
  bg = mix(bg, bg * 0.945, diamond);

  vec2 e = min(uv, 1.0 - uv);
  float edgeD = min(e.x * uAspect, e.y);
  float borderOuter = smoothstep(0.008, 0.002, abs(edgeD - 0.062));
  float borderInner = smoothstep(0.005, 0.001, abs(edgeD - 0.086));
  float goldLine = max(borderOuter, borderInner * 0.85);

  float ring1 = smoothstep(0.010, 0.002, abs(r - 0.16));
  float ring2 = smoothstep(0.006, 0.001, abs(r - 0.19));
  float coreDot = smoothstep(0.09, 0.082, r);
  float angle = atan(p.y, p.x * uAspect);
  float rays = smoothstep(0.55, 0.95, cos(angle * 12.0)) * smoothstep(0.28, 0.19, r) * smoothstep(0.16, 0.20, r);

  float emblem = max(max(ring1, ring2 * 0.75), rays * 0.65);
  bg = mix(bg, vec3(0.98, 0.73, 0.34), coreDot * 0.85);
  bg = mix(bg, uFoilColor * 0.92 + vec3(0.08), clamp(max(goldLine, emblem), 0.0, 1.0));
  return bg;
}

void main() {
  float frameBaseA = uHasFrame > 0.5 ? texture2D(uFrame, vUv).a : 0.0;
  float cardMask = uHasMask > 0.5 ? texture2D(uMask, vUv).a : frameBaseA;
  if (cardMask < 0.02) discard;

  // ========== PASS 1: 实体金属侧边厚度（精修薄刷金细边） ==========
  if (uPass > 0.5 && uPass < 1.5) {
    if (cardMask < 0.58) discard;
    float wave = 0.5 + 0.5 * sin((vUv.x * 7.0 + vUv.y * 10.0) + (uTilt.y + uFlip) * 6.0 - uTilt.x * 4.5);
    float specBand = pow(wave, 5.0);
    float tNorm = uThickness > 0.0005 ? clamp((uSliceZ / uThickness) + 0.5, 0.0, 1.0) : 0.5;
    float bevelShade = mix(0.84, 1.08, sin(tNorm * 3.14159));

    vec3 edgeBase = mix(uFoilColor * 0.68, mix(uFoilColor, vec3(1.0, 0.96, 0.86), 0.45), wave);
    vec3 metalEdge = (edgeBase + vec3(1.0, 0.97, 0.88) * specBand * 0.42) * bevelShade;
    float edgeAlpha = smoothstep(0.58, 0.82, cardMask) * uGlobalAlpha;
    gl_FragColor = vec4(metalEdge * edgeAlpha, edgeAlpha);
    return;
  }

  vec3 localView = normalize(vLocalCam - vec3(vLocalPos, uSliceZ));

  // ========== PASS 2: 卡背面（支持缩放与 X/Y 位置调节） ==========
  if (uPass > 1.5) {
    vec2 backUv = vec2(1.0 - vUv.x, vUv.y);
    vec2 backTexUv = clamp(toBackTexUv(backUv), 0.001, 0.999);
    vec3 backBase = uHasBack > 0.5 ? texture2D(uBack, backTexUv).rgb : proceduralBack(backTexUv);

    vec3 bv = normalize(vec3(-localView.x, localView.y, abs(localView.z)));
    float diag = backUv.x * 0.78 + backUv.y * 0.62;
    float lightPos = 0.5 + bv.x * 0.95 - bv.y * 0.72;

    float holoBand = exp(-pow((diag - lightPos) * 3.6, 2.0));
    float fineLines = 0.65 + 0.35 * sin((backUv.x * 165.0 - backUv.y * 130.0) + bv.x * 22.0);
    vec3 prism = rainbow(diag * 2.2 + bv.x * 2.0 - bv.y * 1.3) * holoBand * fineLines * uBackHolo * 0.52;
    vec3 sp = sparkleLayer(backUv, bv, 56.0, 0.64) * uBackHolo * 0.55 * mix(0.25, 1.0, holoBand);

    float blade = exp(-pow((diag - lightPos * 1.05) * 12.0, 2.0));
    float fresnel = pow(1.0 - clamp(bv.z, 0.0, 1.0), 2.6);
    vec3 spec = vec3(1.0, 0.97, 0.90) * blade * 0.28 * (0.35 + 0.65 * uBackHolo)
              + mix(uFoilColor, vec3(1.0), 0.35) * fresnel * 0.20;

    vec3 finalBack = 1.0 - (1.0 - backBase) * exp(-(prism + sp + spec) * 1.05);
    float a = cardMask * uGlobalAlpha;
    gl_FragColor = vec4(finalBack * a, a);
    return;
  }

  // ========== PASS 0: 立体闪卡正面 ==========
  float cardH = 1.52;
  float cardW = cardH * uAspect;
  float edgeDamp = smoothstep(0.12, 0.45, abs(localView.z));
  vec2 raySlope = (localView.xy / max(abs(localView.z), 0.45)) * edgeDamp;
  vec2 uvParallax = raySlope / vec2(cardW, cardH);

  float dBg  = 0.155 * uDepth;
  float dSub = mix(0.115, 0.014, clamp(uSubZ, 0.0, 1.0)) * uDepth;

  float effBgScale = uBgScale + max(0.0, uDepth - 1.0) * 0.045;
  vec2 uvBg = (vUv - 0.5) / effBgScale + 0.5 - uvParallax * dBg;
  uvBg = clamp(uvBg, 0.002, 0.998);

  vec2 uvSubPlane = vUv - uvParallax * dSub;
  vec2 texUvSub = toSubTexUv(uvSubPlane);

  vec4 bgCol = uHasBg > 0.5 ? vec4(texture2D(uBg, uvBg).rgb * cardMask, cardMask) : vec4(0.0);

  vec4 subCol = vec4(0.0);
  if (uHasSub > 0.5 && texUvSub.x > 0.0 && texUvSub.x < 1.0 && texUvSub.y > 0.0 && texUvSub.y < 1.0) {
    subCol = texture2D(uSub, texUvSub) * cardMask;
  }

  vec4 frameCol = uHasFrame > 0.5 ? texture2D(uFrame, vUv) : vec4(0.0);

  // 精准光线追踪层间阴影（随主体缩放/偏移同步移动）
  vec3 shadowLight = normalize(vec3(localView.xy, abs(localView.z)) + vec3(-0.20, 0.26, 0.50));
  vec2 shadowRay = ((shadowLight.xy / max(shadowLight.z, 0.45)) / vec2(cardW, cardH)) * edgeDamp;
  float subShadow = 0.0;
  if (uHasSub > 0.5) {
    vec2 sPlaneUv = vUv - uvParallax * dBg + shadowRay * max(dBg - dSub, 0.018);
    vec2 sTexUv = toSubTexUv(sPlaneUv);
    if (sTexUv.x > 0.0 && sTexUv.x < 1.0 && sTexUv.y > 0.0 && sTexUv.y < 1.0) {
      subShadow = sampleSoftAlpha(uSub, sTexUv, 0.012 / max(uSubScale, 0.5)) * cardMask;
    }
  }
  vec3 shadowTint = vec3(0.42, 0.18, 0.14);
  bgCol.rgb = mix(bgCol.rgb, bgCol.rgb * shadowTint, subShadow * clamp(uShadow * 0.62, 0.0, 0.78));

  // 背景内部深层光栅微闪
  float tiltPhase = (vUv.x * 1.15 - vUv.y * 0.85) + localView.x * 2.2 - localView.y * 1.6;
  float bgGrating = 0.5 + 0.5 * sin(vUv.x * 130.0 + vUv.y * 90.0 + localView.x * 18.0);
  vec3 bgHolo = rainbow(tiltPhase * 1.35) * (0.45 + 0.55 * bgGrating);
  float sweepBg = pow(clamp(1.0 - abs(fract(tiltPhase * 0.55 + 0.25) - 0.5) * 3.4, 0.0, 1.0), 2.5);
  bgCol.rgb += bgHolo * sweepBg * uHolo * 0.38 * bgCol.a;

  // 合成主体
  vec4 comp = subCol + bgCol * (1.0 - subCol.a);

  // 金框向内投射立体内阴影
  if (uHasFrame > 0.5) {
    vec2 fShadowUv = vUv + shadowRay * max(dSub, 0.018);
    float fShadow = sampleSoftAlpha(uFrame, clamp(fShadowUv, 0.0, 1.0), 0.007);
    comp.rgb = mix(comp.rgb, comp.rgb * vec3(0.46, 0.26, 0.15), fShadow * clamp(uShadow * 0.45, 0.0, 0.65) * (1.0 - frameCol.a));
  }

  // 合成前景金框
  comp = frameCol + comp * (1.0 - frameCol.a);
  if (comp.a < 0.01) discard;

  // ========== 高级闪卡光效 ==========
  vec3 baseCol = comp.rgb / max(comp.a, 0.0001);
  float faceFactor = mix(1.0, 1.0 - uFaceProtect, subCol.a * (1.0 - frameCol.a));

  float diag = vUv.x * 0.78 + vUv.y * 0.62;
  float lightPos = 0.5 + localView.x * 0.95 - localView.y * 0.72;

  float holoBand = exp(-pow((diag - lightPos) * 3.6, 2.0));
  float holoBand2 = exp(-pow((diag - (1.0 - lightPos * 0.85)) * 4.8, 2.0)) * 0.5;
  float fineLines = 0.65 + 0.35 * sin((vUv.x * 185.0 - vUv.y * 145.0) + localView.x * 26.0);
  vec3 prismCol = rainbow(diag * 2.4 + localView.x * 2.2 - localView.y * 1.4);
  vec3 holoLight = prismCol * (holoBand + holoBand2) * fineLines * uHolo * 0.68 * faceFactor;

  vec3 sparkleLight = vec3(0.0);
  if (uSparkle > 0.01) {
    vec3 sp1 = sparkleLayer(vUv, localView, 46.0, 0.62);
    vec3 sp2 = sparkleLayer(vUv + vec2(0.37, 0.19), localView * 1.15, 98.0, 0.58);
    float spMask = mix(0.28, 1.0, clamp(holoBand * 1.35 + frameCol.a * 0.85, 0.0, 1.0));
    sparkleLight = (sp1 * 0.95 + sp2 * 0.75) * uSparkle * spMask * faceFactor;
  }

  float blade = exp(-pow((diag - lightPos * 1.06) * 13.0, 2.0));
  float bladeSoft = exp(-pow((diag - lightPos * 1.06) * 4.0, 2.0));
  float fresnel = pow(1.0 - clamp(abs(localView.z), 0.0, 1.0), 2.8);
  vec3 specLight = (vec3(1.0, 0.97, 0.90) * (blade * 0.34 + bladeSoft * 0.07)
                  + mix(uFoilColor, vec3(1.0), 0.35) * fresnel * 0.18) * (0.45 + 0.55 * uHolo);

  // 第 4 层智能双深度烫金扫光
  float foilMask = 0.0;
  if (uHasFoil > 0.5 && uUseFoil > 0.5) {
    float frameRegion = sampleSoftAlpha(uFrame, vUv, 0.006);
    vec4 fFrame = texture2D(uFoil, vUv);
    float mFrame = max(fFrame.a, dot(fFrame.rgb, vec3(0.333)) * fFrame.a) * smoothstep(0.04, 0.30, frameRegion);

    float mSub = 0.0;
    if (uHasSub > 0.5 && texUvSub.x > 0.0 && texUvSub.x < 1.0 && texUvSub.y > 0.0 && texUvSub.y < 1.0) {
      vec4 fSub = texture2D(uFoil, texUvSub);
      float subRegion = sampleSoftAlpha(uSub, texUvSub, 0.010);
      mSub = max(fSub.a, dot(fSub.rgb, vec3(0.333)) * fSub.a) * smoothstep(0.05, 0.35, subRegion) * (1.0 - frameCol.a);
    }
    foilMask = max(mFrame, mSub);
  }

  float frameGoldHint = frameCol.a * smoothstep(0.12, 0.42, baseCol.r - baseCol.b * 0.78);
  float foilSweep1 = exp(-pow((diag - lightPos * 1.08) * 8.0, 2.0));
  float foilSweep2 = exp(-pow((diag - (lightPos * 1.08 - 0.22)) * 15.0, 2.0)) * 0.6;
  float goldShimmer = 0.4 + 0.6 * sin(vUv.x * 40.0 + vUv.y * 30.0 + localView.x * 16.0);

  vec3 hotFoil = mix(uFoilColor, mix(uFoilColor, vec3(1.0), 0.72), clamp(foilSweep1, 0.0, 1.0));
  vec3 foilLight = hotFoil * (foilMask * (0.18 + foilSweep1 * 1.35 + foilSweep2 * 0.85) * (0.75 + 0.25 * goldShimmer)
                            + frameGoldHint * (foilSweep1 * 0.36 + blade * 0.28)) * uFoilStr;

  vec3 totalGlow = holoLight + sparkleLight + specLight + foilLight;
  vec3 finalRgb = 1.0 - (1.0 - baseCol) * exp(-totalGlow * 1.15);
  float a = comp.a * uGlobalAlpha;

  gl_FragColor = vec4(finalRgb * a, a);
}
`;

const VS_UR_SRC = /* glsl */ `
attribute vec2 aPos;
attribute vec2 aUv;
uniform float uFlip;
uniform vec2 uTilt;
uniform float uAspect;
uniform float uCanvasAspect;
uniform float uSliceZ;
uniform float uCardScale;
uniform vec2 uCardOffset;

varying vec2 vUv;
varying vec2 vLocalPos;
varying vec3 vLocalCam;

vec3 rotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
vec3 rotX(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}

void main() {
  float halfH = 0.76;
  float halfW = halfH * uAspect;
  vec3 p = vec3(aPos.x * halfW, aPos.y * halfH, uSliceZ);
  vec3 pWorld = rotY(rotX(rotY(p, uFlip), uTilt.x), uTilt.y);

  float camZ = 4.4;
  float fitScale = min(1.0, (uCanvasAspect * 0.92) / max(uAspect, 0.1));
  float fovScale = 4.05 * fitScale * max(uCardScale, 0.01);
  float zDist = camZ - pWorld.z;

  gl_Position = vec4(
    ((pWorld.x * fovScale) / uCanvasAspect) + uCardOffset.x * zDist,
    (pWorld.y * fovScale) + uCardOffset.y * zDist,
    (zDist - camZ) * 0.1,
    zDist
  );

  vUv = aUv;
  vLocalPos = p.xy;
  vLocalCam = rotY(rotX(rotY(vec3(0.0, 0.0, camZ), -uTilt.y), -uTilt.x), -uFlip);
}
`;

const FS_UR_SRC = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec2 vLocalPos;
varying vec3 vLocalCam;

uniform sampler2D uBg;
uniform sampler2D uSub;
uniform sampler2D uFrame;
uniform sampler2D uFoil;
uniform sampler2D uMask;
uniform sampler2D uBack;
uniform sampler2D uEmissive;
uniform sampler2D uFg;

uniform float uTime;
uniform float uAspect;
uniform float uPass; // 0 = front, 1 = brushed gold bevel edge, 2 = back
uniform float uSliceZ;
uniform float uThickness;
uniform float uGlobalAlpha;

uniform vec4 uHasA; // (bg, sub, frame, foil)
uniform vec4 uHasB; // (mask, back, emissive, fg)
uniform vec4 uNormRect;

uniform vec4 uBgXform;
uniform vec4 uSubXform;
uniform vec4 uFrameXform;
uniform vec4 uFoilXform;
uniform vec4 uEmissiveXform;
uniform vec4 uFgXform;
uniform vec4 uBackXform;

uniform vec4 uDepthParams;    // (depth, subZ, fgZ, shadow)
uniform vec4 uHoloParams;     // (holo, holoHue, sparkle, faceProtect)
uniform vec4 uFoilParams;     // (foilStr, useFoil, backHolo, 0)
uniform vec3 uFoilColor;
uniform vec2 uTilt;
uniform float uFlip;

uniform vec4 uGlowParams;     // (strength, radius, mode, speed)
uniform vec4 uFgSwayParams;   // (swayAmp, swaySpeed, 0, 0)
uniform vec4 uPartParams;     // (type, density, size, speed)
uniform vec4 uUrBoost;        // (emissiveMult, fgSwayMult, partMult, emissiveOnly)

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 rainbow(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + uHoloParams.y + vec3(0.0, 0.33, 0.67)));
}

vec2 applyXform(vec2 uv, vec4 xf) {
  return (uv - 0.5 - xf.yz) / max(xf.x, 0.1) + 0.5;
}

vec2 toRawUv(vec2 canonUv) {
  return canonUv * uNormRect.xy + uNormRect.zw;
}

bool inUnit(vec2 uv) {
  return uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0;
}

float sampleAlphaClamped(sampler2D tex, vec2 uv) {
  return inUnit(uv) ? texture2D(tex, uv).a : 0.0;
}

float sampleSoftAlpha(sampler2D tex, vec2 uv, vec2 radius) {
  float a = sampleAlphaClamped(tex, uv) * 0.36;
  a += sampleAlphaClamped(tex, uv + vec2(radius.x, 0.0)) * 0.16;
  a += sampleAlphaClamped(tex, uv + vec2(-radius.x, 0.0)) * 0.16;
  a += sampleAlphaClamped(tex, uv + vec2(0.0, radius.y)) * 0.16;
  a += sampleAlphaClamped(tex, uv + vec2(0.0, -radius.y)) * 0.16;
  return a;
}

vec3 sampleEmissiveRaw(vec2 uv) {
  if (!inUnit(uv)) return vec3(0.0);
  vec3 c = texture2D(uEmissive, uv).rgb;
  float lum = max(c.r, max(c.g, c.b));
  return c * smoothstep(0.055, 0.16, lum);
}

vec3 sampleEmissiveBloom(vec2 uv, float radiusNorm) {
  vec3 center = sampleEmissiveRaw(uv);
  vec2 r = vec2(radiusNorm / max(uAspect, 0.5), radiusNorm) * 0.015 * uNormRect.xy;
  vec3 halo = vec3(0.0);
  halo += sampleEmissiveRaw(uv + vec2( r.x,  0.0));
  halo += sampleEmissiveRaw(uv + vec2(-r.x,  0.0));
  halo += sampleEmissiveRaw(uv + vec2( 0.0,  r.y));
  halo += sampleEmissiveRaw(uv + vec2( 0.0, -r.y));
  halo += sampleEmissiveRaw(uv + vec2( r.x,  r.y) * 0.72);
  halo += sampleEmissiveRaw(uv + vec2(-r.x,  r.y) * 0.72);
  halo += sampleEmissiveRaw(uv + vec2( r.x, -r.y) * 0.72);
  halo += sampleEmissiveRaw(uv + vec2(-r.x, -r.y) * 0.72);

  vec3 outer = vec3(0.0);
  outer += sampleEmissiveRaw(uv + vec2( r.x * 2.0,  0.0));
  outer += sampleEmissiveRaw(uv + vec2(-r.x * 2.0,  0.0));
  outer += sampleEmissiveRaw(uv + vec2( 0.0,  r.y * 2.0));
  outer += sampleEmissiveRaw(uv + vec2( 0.0, -r.y * 2.0));

  return center * 0.72 + (halo / 8.0) * 0.78 + (outer / 4.0) * 0.42;
}

float calcGlowPulse(vec2 uv, float mode, float spd) {
  float t = uTime * spd;
  if (mode < 0.5) return 1.0;
  if (mode < 1.5) return 0.72 + 0.36 * sin(t * 1.85 + uv.x * 1.2);
  if (mode < 2.5) {
    float f = 0.78 + 0.16 * sin(t * 6.8 + uv.x * 7.0)
                   + 0.11 * sin(t * 12.7 + uv.y * 9.0)
                   + 0.08 * cos(t * 18.3);
    return clamp(f, 0.52, 1.32);
  }
  float wave = clamp(0.5 + 0.5 * sin(t * 2.9 - length(uv - vec2(0.68, 0.74)) * 10.5), 0.0, 1.0);
  float twinkle = clamp(0.5 + 0.5 * sin(t * 7.5 + uv.x * 16.0 + uv.y * 12.0), 0.0, 1.0);
  return 0.58 + 0.55 * pow(max(0.0001, wave), 1.8) + 0.22 * pow(max(0.0001, twinkle), 3.0);
}

vec3 sparkleLayer(vec2 uv, vec3 viewDir, float scale, float threshold) {
  vec2 st = uv * scale;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 rnd = hash22(id);
  float seed = hash12(id + 17.3);

  vec2 pos = f - (rnd - 0.5) * 0.48;
  float d = length(pos);
  float core = smoothstep(0.30, 0.02, d);
  float crossStar = exp(-abs(pos.x) * 28.0) * exp(-abs(pos.y) * 5.2)
                  + exp(-abs(pos.y) * 28.0) * exp(-abs(pos.x) * 5.2);
  float shape = core + crossStar * 0.55;

  vec3 flakeN = normalize(vec3((rnd.x - 0.5) * 1.45, (rnd.y - 0.5) * 1.45, 1.0));
  vec3 lightDir = normalize(vec3(0.35, 0.55, 1.0));
  vec3 halfVec = normalize(viewDir + lightDir);

  float spec = max(dot(flakeN, halfVec), 0.0);
  float flash = pow(max(0.0001, spec), 30.0);
  float twinkle = clamp(0.5 + 0.5 * sin(seed * 6.283 + (viewDir.x * 26.0 + viewDir.y * 22.0)), 0.0, 1.0);
  float glint = smoothstep(threshold, 1.0, flash * 1.65 + twinkle * 0.48) * pow(max(0.0001, twinkle), 2.8);

  vec3 col = mix(vec3(1.0, 0.96, 0.88), rainbow(seed + viewDir.x * 1.5 - viewDir.y), 0.65);
  return col * shape * glint * 1.9;
}

vec4 evalParticles(vec2 uv, float pType, float density, float pSize, float pSpeed, float gridN, float seedOffset) {
  if (pType < 0.5 || density < 0.01) return vec4(0.0);

  vec2 vel = vec2(-0.14, -0.26);
  float swayAmt = 0.28;
  float rotSpd = 1.2;

  if (pType < 1.5)      { vel = vec2(-0.16, -0.26); swayAmt = 0.32; rotSpd = 1.4; }
  else if (pType < 2.5) { vel = vec2( 0.00, -0.10); swayAmt = 0.25; rotSpd = 0.6; }
  else if (pType < 3.5) { vel = vec2(-0.12, -0.21); swayAmt = 0.36; rotSpd = 1.7; }
  else if (pType < 4.5) { vel = vec2(-0.06, -0.19); swayAmt = 0.28; rotSpd = 0.7; }
  else if (pType < 5.5) { vel = vec2(-0.08, -0.13); swayAmt = 0.26; rotSpd = 1.1; }
  else if (pType < 6.5) { vel = vec2( 0.05,  0.22); swayAmt = 0.22; rotSpd = 0.4; }
  else if (pType < 7.5) { vel = vec2( 0.03,  0.17); swayAmt = 0.24; rotSpd = 0.2; }
  else                  { vel = vec2( 0.02,  0.07); swayAmt = 0.26; rotSpd = 0.5; }

  float t = uTime * pSpeed;
  vec2 st = uv * vec2(uAspect, 1.0) * gridN - vel * t;
  vec2 baseId = floor(st);

  vec4 acc = vec4(0.0);
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 id = baseId + vec2(float(ox), float(oy));
      float prob = hash12(id + seedOffset + 31.7);
      if (prob > density * 0.78) continue;

      vec2 rnd = hash22(id + seedOffset);
      vec2 sway = vec2(
        sin(t * (1.2 + rnd.x * 1.1) + prob * 6.283),
        cos(t * (0.9 + rnd.y * 0.9) + prob * 6.283) * 0.45
      ) * swayAmt;

      vec2 center = id + 0.5 + (rnd - 0.5) * 0.62 + sway;
      float scaleRnd = pSize * (0.62 + 0.68 * rnd.y);
      vec2 diff = (st - center) / max(scaleRnd, 0.15);

      float ang = prob * 6.283 + t * rotSpd * (rnd.x > 0.5 ? 1.0 : -1.0);
      float ca = cos(ang), sa = sin(ang);
      vec2 p = vec2(diff.x * ca - diff.y * sa, diff.x * sa + diff.y * ca);

      float r = length(p);
      if (r > 0.62) continue;

      float a = 0.0;
      vec3 col = vec3(1.0);

      if (pType < 1.5) {
        float flipScale = 0.45 + 0.55 * abs(sin(t * 2.0 + prob * 12.0));
        vec2 q = vec2(p.x / flipScale, p.y);
        float d = length(vec2(q.x * 1.48, q.y - abs(q.x) * 0.38));
        a = smoothstep(0.32, 0.18, d) * 0.92;
        col = mix(vec3(1.0, 0.72, 0.84), vec3(1.0, 0.95, 0.97), smoothstep(-0.18, 0.22, q.y));
      } else if (pType < 2.5) {
        float twinkle = 0.4 + 0.6 * sin(t * 6.5 + prob * 25.0);
        float core = exp(-r * 9.5);
        float star = (exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 5.5) + exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 5.5)) * 0.75;
        a = clamp((core + star) * (0.55 + 0.65 * twinkle), 0.0, 1.0);
        vec3 c1 = vec3(1.0, 0.82, 0.35);
        vec3 c2 = vec3(1.0, 0.45, 0.82);
        vec3 c3 = vec3(0.68, 0.58, 1.0);
        col = rnd.x < 0.45 ? c1 : (rnd.x < 0.75 ? c2 : c3);
        col *= 1.35;
      } else if (pType < 3.5) {
        float flipScale = 0.5 + 0.5 * abs(sin(t * 1.7 + prob * 11.0));
        vec2 q = vec2(p.x / flipScale, p.y);
        float qa = atan(q.y, q.x + 1e-5);
        float qr = length(q);
        float leafR = 0.24 + 0.11 * cos(qa * 5.0);
        a = smoothstep(leafR + 0.05, leafR - 0.04, qr) * 0.94;
        col = mix(vec3(0.92, 0.24, 0.14), vec3(1.0, 0.62, 0.16), rnd.x * 0.7 + smoothstep(-0.2, 0.2, q.y) * 0.3);
      } else if (pType < 4.5) {
        float sa6 = atan(p.y, p.x + 1e-5);
        float spoke = pow(max(0.0001, abs(cos(sa6 * 3.0))), 9.0) * smoothstep(0.38, 0.04, r);
        float soft = smoothstep(0.34, 0.04, r);
        a = clamp(soft * 0.78 + spoke * 0.55, 0.0, 1.0);
        col = mix(vec3(0.84, 0.94, 1.0), vec3(1.0), 0.7);
      } else if (pType < 5.5) {
        float ga = atan(p.y, p.x + 1e-5);
        float gR = 0.17 + 0.08 * cos(ga * 4.0);
        float petal = smoothstep(gR + 0.04, gR - 0.03, r);
        float dust = exp(-r * 9.0) * (0.5 + 0.5 * sin(t * 4.5 + prob * 19.0));
        a = clamp(petal * 0.85 + dust * 0.65, 0.0, 1.0);
        col = mix(vec3(1.0, 0.80, 0.26), vec3(1.0, 0.96, 0.76), smoothstep(0.22, 0.0, r));
      } else if (pType < 6.5) {
        float drop = smoothstep(0.26, 0.16, r);
        float rim = smoothstep(0.25, 0.19, r) * smoothstep(0.10, 0.19, r);
        float hi = smoothstep(0.09, 0.02, length(p - vec2(-0.07, 0.07)));
        a = clamp(drop * 0.45 + rim * 0.45 + hi * 0.85, 0.0, 0.95);
        col = mix(vec3(0.55, 0.88, 1.0), vec3(1.0), clamp(hi * 1.1 + rim * 0.4, 0.0, 1.0));
      } else if (pType < 7.5) {
        float pulse = 0.75 + 0.25 * sin(t * 5.2 + prob * 20.0);
        if (rnd.x > 0.42) {
          float ld = length(vec2(diff.x * 1.45, diff.y * 0.92));
          float body = smoothstep(0.24, 0.12, ld);
          float halo = exp(-ld * 4.8) * 0.58;
          a = clamp((body * 0.95 + halo) * pulse, 0.0, 1.0);
          col = mix(vec3(1.0, 0.48, 0.12), vec3(1.0, 0.93, 0.56), smoothstep(0.22, 0.04, ld));
        } else {
          a = clamp(exp(-r * 8.5) * pulse, 0.0, 1.0);
          col = vec3(1.0, 0.78, 0.30) * 1.3;
        }
      } else {
        float orb = smoothstep(0.42, 0.28, r) * (0.45 + 0.35 * smoothstep(0.15, 0.32, r));
        float star = (exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 5.0) + exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 5.0)) * 0.6;
        float tw = 0.55 + 0.45 * sin(t * 3.8 + prob * 18.0);
        a = clamp((rnd.x > 0.35 ? orb * 0.65 : star * 0.9) * tw, 0.0, 0.92);
        col = mix(rainbow(prob + t * 0.04), vec3(1.0, 0.95, 0.85), 0.35);
      }

      vec4 pCol = vec4(col * a, a);
      acc = pCol + acc * (1.0 - pCol.a);
    }
  }
  return acc;
}

vec3 proceduralBack(vec2 uv) {
  vec2 p = uv - 0.5;
  float r = length(p * vec2(uAspect, 1.0));
  vec3 bg = mix(vec3(0.99, 0.94, 0.85), vec3(0.92, 0.81, 0.68), smoothstep(0.0, 0.68, r));
  vec2 grid = abs(fract((uv * vec2(uAspect, 1.0)) * 11.0) - 0.5);
  bg = mix(bg, bg * 0.945, smoothstep(0.47, 0.44, grid.x + grid.y));
  vec2 e = min(uv, 1.0 - uv);
  float edgeD = min(e.x * uAspect, e.y);
  float goldLine = max(smoothstep(0.008, 0.002, abs(edgeD - 0.062)), smoothstep(0.005, 0.001, abs(edgeD - 0.086)) * 0.85);
  float ring1 = smoothstep(0.010, 0.002, abs(r - 0.16));
  float ring2 = smoothstep(0.006, 0.001, abs(r - 0.19));
  float coreDot = smoothstep(0.09, 0.082, r);
  float angle = atan(p.y, p.x * uAspect + 1e-5);
  float rays = smoothstep(0.55, 0.95, cos(angle * 12.0)) * smoothstep(0.28, 0.19, r) * smoothstep(0.16, 0.20, r);
  bg = mix(bg, vec3(0.98, 0.73, 0.34), coreDot * 0.85);
  bg = mix(bg, uFoilColor * 0.92 + vec3(0.08), clamp(max(goldLine, max(max(ring1, ring2 * 0.75), rays * 0.65)), 0.0, 1.0));
  return bg;
}

void main() {
  vec2 frameCanonUv = applyXform(vUv, uFrameXform);
  vec2 frameRawUv = toRawUv(frameCanonUv);
  float frameBaseA = (uHasA.z > 0.5 && inUnit(frameRawUv)) ? texture2D(uFrame, frameRawUv).a : 0.0;
  float cardMask = (uHasB.x > 0.5 && inUnit(frameRawUv)) ? texture2D(uMask, frameRawUv).a : frameBaseA;
  if (cardMask < 0.02) discard;

  if (uPass > 0.5 && uPass < 1.5) {
    if (cardMask < 0.58) discard;
    float wave = clamp(0.5 + 0.5 * sin((vUv.x * 7.0 + vUv.y * 10.0) + (uTilt.y + uFlip) * 6.0 - uTilt.x * 4.5), 0.0, 1.0);
    float specBand = pow(max(0.0001, wave), 5.0);
    float tNorm = uThickness > 0.0005 ? clamp((uSliceZ / uThickness) + 0.5, 0.0, 1.0) : 0.5;
    float bevelShade = mix(0.84, 1.08, sin(tNorm * 3.14159));
    vec3 edgeBase = mix(uFoilColor * 0.68, mix(uFoilColor, vec3(1.0, 0.96, 0.86), 0.45), wave);
    vec3 metalEdge = (edgeBase + vec3(1.0, 0.97, 0.88) * specBand * 0.42) * bevelShade;
    float edgeAlpha = smoothstep(0.58, 0.82, cardMask) * uGlobalAlpha;
    gl_FragColor = vec4(metalEdge * edgeAlpha, edgeAlpha);
    return;
  }

  vec3 localView = normalize(vLocalCam - vec3(vLocalPos, uSliceZ));

  if (uPass > 1.5) {
    vec2 backUv = vec2(1.0 - vUv.x, vUv.y);
    vec2 backTexUv = clamp(applyXform(backUv, uBackXform), 0.001, 0.999);
    vec3 backBase = uHasB.y > 0.5 ? texture2D(uBack, backTexUv).rgb : proceduralBack(backTexUv);

    vec3 bv = normalize(vec3(-localView.x, localView.y, abs(localView.z)));
    float diag = backUv.x * 0.78 + backUv.y * 0.62;
    float lightPos = 0.5 + bv.x * 0.95 - bv.y * 0.72;
    float backHolo = uFoilParams.z;

    float holoBand = exp(-pow((diag - lightPos) * 3.6, 2.0));
    float fineLines = 0.65 + 0.35 * sin((backUv.x * 165.0 - backUv.y * 130.0) + bv.x * 22.0);
    vec3 prism = rainbow(diag * 2.2 + bv.x * 2.0 - bv.y * 1.3) * holoBand * fineLines * backHolo * 0.52;
    vec3 sp = sparkleLayer(backUv, bv, 56.0, 0.64) * backHolo * 0.55 * mix(0.25, 1.0, holoBand);
    float blade = exp(-pow((diag - lightPos * 1.05) * 12.0, 2.0));
    float fresnel = pow(max(0.0001, 1.0 - clamp(bv.z, 0.0, 1.0)), 2.6);
    vec3 spec = vec3(1.0, 0.97, 0.90) * blade * 0.28 * (0.35 + 0.65 * backHolo)
              + mix(uFoilColor, vec3(1.0), 0.35) * fresnel * 0.20;

    vec3 finalBack = 1.0 - (1.0 - backBase) * exp(-(prism + sp + spec) * 1.05);
    float a = cardMask * uGlobalAlpha;
    gl_FragColor = vec4(finalBack * a, a);
    return;
  }

  float cardH = 1.52;
  float cardW = cardH * uAspect;
  float edgeDamp = smoothstep(0.12, 0.45, abs(localView.z));
  vec2 raySlope = (localView.xy / max(abs(localView.z), 0.45)) * edgeDamp;
  vec2 uvParallax = raySlope / vec2(cardW, cardH);

  float depth = uDepthParams.x;
  float dBg  = 0.155 * depth;
  float dSub = mix(0.115, 0.018, clamp(uDepthParams.y, 0.0, 1.0)) * depth;
  float dFg  = mix(0.065, 0.004, clamp(uDepthParams.z, 0.0, 1.0)) * depth;
  float shadowStr = uDepthParams.w;

  vec2 bgPlaneUv = vUv - uvParallax * dBg;
  vec4 effBgXf = vec4(uBgXform.x + max(0.0, depth - 1.0) * 0.04, uBgXform.y, uBgXform.z, uBgXform.w);
  vec2 bgCanonUv = applyXform(bgPlaneUv, effBgXf);
  vec2 bgRawUv = clamp(toRawUv(bgCanonUv), 0.002, 0.998);
  vec4 bgCol = (uHasA.x > 0.5 && uBgXform.w > 0.5)
    ? vec4(texture2D(uBg, bgRawUv).rgb * cardMask, cardMask)
    : vec4(0.0);

  vec2 subPlaneUv = vUv - uvParallax * dSub;
  vec2 subCanonUv = applyXform(subPlaneUv, uSubXform);
  vec2 subRawUv = toRawUv(subCanonUv);
  vec4 subCol = vec4(0.0);
  if (uHasA.y > 0.5 && uSubXform.w > 0.5 && inUnit(subRawUv)) {
    subCol = texture2D(uSub, subRawUv) * cardMask;
  }

  vec4 frameCol = vec4(0.0);
  if (uHasA.z > 0.5 && uFrameXform.w > 0.5 && inUnit(frameRawUv)) {
    frameCol = texture2D(uFrame, frameRawUv);
  }

  vec2 fgPlaneUv = vUv - uvParallax * dFg;
  vec2 fgBaseCanonUv = applyXform(fgPlaneUv, uFgXform);
  float fgEdgeDist = min(min(fgBaseCanonUv.x, 1.0 - fgBaseCanonUv.x), min(fgBaseCanonUv.y, 1.0 - fgBaseCanonUv.y));
  float swayMask = smoothstep(0.025, 0.24, fgEdgeDist);
  float tSway = uTime * uFgSwayParams.y;
  vec2 windOffset = vec2(
    sin(tSway * 1.45 + fgBaseCanonUv.y * 7.5 + fgBaseCanonUv.x * 3.0),
    cos(tSway * 1.05 + fgBaseCanonUv.x * 6.5) * 0.55
  ) * (0.013 * uFgSwayParams.x * uUrBoost.y * swayMask);
  vec2 fgRawUv = toRawUv(fgBaseCanonUv + windOffset);

  vec4 fgCol = vec4(0.0);
  if (uHasB.w > 0.5 && uFgXform.w > 0.5 && inUnit(fgRawUv)) {
    fgCol = texture2D(uFg, fgRawUv) * cardMask;
  }

  vec3 shadowLight = normalize(vec3(localView.xy, abs(localView.z)) + vec3(-0.20, 0.26, 0.50));
  vec2 shadowRay = ((shadowLight.xy / max(shadowLight.z, 0.45)) / vec2(cardW, cardH)) * edgeDamp;

  if (uHasA.y > 0.5 && uSubXform.w > 0.5) {
    vec2 sPlane = bgPlaneUv + shadowRay * max(dBg - dSub, 0.018);
    vec2 sRawUv = toRawUv(applyXform(sPlane, uSubXform));
    if (inUnit(sRawUv)) {
      vec2 sRad = (0.012 / max(uSubXform.x, 0.5)) * uNormRect.xy;
      float subShadow = sampleSoftAlpha(uSub, sRawUv, sRad) * cardMask;
      bgCol.rgb = mix(bgCol.rgb, bgCol.rgb * vec3(0.42, 0.18, 0.14), subShadow * clamp(shadowStr * 0.62, 0.0, 0.78));
    }
  }

  float tiltPhase = (vUv.x * 1.15 - vUv.y * 0.85) + localView.x * 2.2 - localView.y * 1.6;
  float bgGrating = 0.5 + 0.5 * sin(vUv.x * 130.0 + vUv.y * 90.0 + localView.x * 18.0);
  vec3 bgHolo = rainbow(tiltPhase * 1.35) * (0.45 + 0.55 * bgGrating);
  float sweepBg = pow(max(0.0001, clamp(1.0 - abs(fract(tiltPhase * 0.55 + 0.25) - 0.5) * 3.4, 0.0, 1.0)), 2.5);
  bgCol.rgb += bgHolo * sweepBg * uHoloParams.x * 0.34 * bgCol.a;

  vec4 comp = bgCol;

  float pType = uPartParams.x;
  float pDens = uPartParams.y * uUrBoost.z;
  float pSize = uPartParams.z;
  float pSpd  = uPartParams.w;
  bool isGlowParticle = (pType > 1.5 && pType < 2.5) || (pType > 6.5);

  if (pType > 0.5 && pDens > 0.01) {
    vec2 pBackUv = vUv - uvParallax * mix(dBg, dSub, 0.42);
    vec4 backPart = evalParticles(pBackUv, pType, pDens, pSize * 0.82, pSpd * 0.82, 9.5, 11.3) * cardMask;
    if (isGlowParticle) comp.rgb += backPart.rgb * 0.85 * comp.a;
    else comp = backPart + comp * (1.0 - backPart.a);
  }

  comp = subCol + comp * (1.0 - subCol.a);

  if (pType > 0.5 && pDens > 0.01) {
    vec2 pFrontUv = vUv - uvParallax * mix(dSub, dFg, 0.65);
    vec4 frontPart = evalParticles(pFrontUv, pType, pDens * 0.82, pSize * 1.08, pSpd * 1.08, 6.2, 53.9) * cardMask;
    if (isGlowParticle) comp.rgb += frontPart.rgb * 0.95 * comp.a;
    else comp = frontPart + comp * (1.0 - frontPart.a);
  }

  if (fgCol.a > 0.001) {
    comp = fgCol + comp * (1.0 - fgCol.a);
  }

  if (uHasA.z > 0.5 && uFrameXform.w > 0.5) {
    vec2 fShadowRawUv = toRawUv(applyXform(vUv + shadowRay * max(dSub, 0.016), uFrameXform));
    if (inUnit(fShadowRawUv)) {
      float fShadow = sampleSoftAlpha(uFrame, fShadowRawUv, vec2(0.007) * uNormRect.xy);
      comp.rgb = mix(comp.rgb, comp.rgb * vec3(0.46, 0.26, 0.15), fShadow * clamp(shadowStr * 0.45, 0.0, 0.65) * (1.0 - frameCol.a));
    }
  }

  comp = frameCol + comp * (1.0 - frameCol.a);
  if (comp.a < 0.01) discard;

  vec3 baseCol = comp.rgb / max(comp.a, 0.0001);

  vec3 emissiveLight = vec3(0.0);
  if (uHasB.z > 0.5 && uEmissiveXform.w > 0.5 && uGlowParams.x > 0.01) {
    float gRadius = uGlowParams.y;
    float pulse = calcGlowPulse(vUv, uGlowParams.z, uGlowParams.w);

    vec2 emBgRawUv = toRawUv(applyXform(bgCanonUv, uEmissiveXform));
    vec3 emBg = sampleEmissiveBloom(emBgRawUv, gRadius);

    vec3 emSub = vec3(0.0);
    if (uHasA.y > 0.5 && uSubXform.w > 0.5) {
      vec2 emSubRawUv = toRawUv(applyXform(subCanonUv, uEmissiveXform));
      emSub = sampleEmissiveBloom(emSubRawUv, gRadius * 0.85);
    }

    float subArea = smoothstep(0.05, 0.45, subCol.a);
    vec3 rawBloom = mix(emBg, max(emSub, emBg * 0.35), subArea);
    emissiveLight = rawBloom * uGlowParams.x * uUrBoost.x * pulse * (1.0 - frameCol.a * 0.88);
  }

  float faceFactor = mix(1.0, 1.0 - uHoloParams.w, subCol.a * (1.0 - frameCol.a));
  float diag = vUv.x * 0.78 + vUv.y * 0.62;
  float lightPos = 0.5 + localView.x * 0.95 - localView.y * 0.72;

  float holoBand = exp(-pow((diag - lightPos) * 3.6, 2.0));
  float holoBand2 = exp(-pow((diag - (1.0 - lightPos * 0.85)) * 4.8, 2.0)) * 0.5;
  float fineLines = 0.65 + 0.35 * sin((vUv.x * 185.0 - vUv.y * 145.0) + localView.x * 26.0);
  vec3 prismCol = rainbow(diag * 2.4 + localView.x * 2.2 - localView.y * 1.4);
  vec3 holoLight = prismCol * (holoBand + holoBand2) * fineLines * uHoloParams.x * 0.64 * faceFactor;

  vec3 sparkleLight = vec3(0.0);
  if (uHoloParams.z > 0.01) {
    vec3 sp1 = sparkleLayer(vUv, localView, 46.0, 0.62);
    vec3 sp2 = sparkleLayer(vUv + vec2(0.37, 0.19), localView * 1.15, 98.0, 0.58);
    float spMask = mix(0.28, 1.0, clamp(holoBand * 1.35 + frameCol.a * 0.85, 0.0, 1.0));
    sparkleLight = (sp1 * 0.95 + sp2 * 0.75) * uHoloParams.z * spMask * faceFactor;
  }

  float blade = exp(-pow((diag - lightPos * 1.06) * 13.0, 2.0));
  float bladeSoft = exp(-pow((diag - lightPos * 1.06) * 4.0, 2.0));
  float fresnel = pow(max(0.0001, 1.0 - clamp(abs(localView.z), 0.0, 1.0)), 2.8);
  vec3 specLight = (vec3(1.0, 0.97, 0.90) * (blade * 0.32 + bladeSoft * 0.07)
                  + mix(uFoilColor, vec3(1.0), 0.35) * fresnel * 0.18) * (0.45 + 0.55 * uHoloParams.x);

  float foilMask = 0.0;
  if (uHasA.w > 0.5 && uFoilParams.y > 0.5 && uFoilXform.w > 0.5) {
    vec2 foilRawUv = toRawUv(applyXform(vUv, uFoilXform));
    if (inUnit(foilRawUv)) {
      vec4 fTex = texture2D(uFoil, foilRawUv);
      foilMask = max(fTex.a, dot(fTex.rgb, vec3(0.333)) * fTex.a);
    }
  }

  float frameGoldHint = frameCol.a * smoothstep(0.12, 0.42, baseCol.r - baseCol.b * 0.78);
  float foilSweep1 = exp(-pow((diag - lightPos * 1.08) * 8.0, 2.0));
  float foilSweep2 = exp(-pow((diag - (lightPos * 1.08 - 0.22)) * 15.0, 2.0)) * 0.6;
  float goldShimmer = 0.4 + 0.6 * sin(vUv.x * 40.0 + vUv.y * 30.0 + localView.x * 16.0);

  vec3 hotFoil = mix(uFoilColor, mix(uFoilColor, vec3(1.0), 0.72), clamp(foilSweep1, 0.0, 1.0));
  vec3 foilLight = hotFoil * (foilMask * (0.18 + foilSweep1 * 1.35 + foilSweep2 * 0.85) * (0.75 + 0.25 * goldShimmer)
                            + frameGoldHint * (foilSweep1 * 0.36 + blade * 0.28)) * uFoilParams.x;

  vec3 totalGlow = emissiveLight * 1.25 + holoLight + sparkleLight + specLight + foilLight;
  vec3 finalRgb = 1.0 - (1.0 - baseCol) * exp(-totalGlow * 1.15);
  finalRgb = min(vec3(1.0), finalRgb + emissiveLight * 0.22);
  vec3 emSolo = min(vec3(1.0), emissiveLight * 1.45);
  float solo = step(0.5, uUrBoost.w);
  vec3 outRgb = mix(finalRgb, emSolo, solo);
  float outA = mix(comp.a, cardMask, solo) * uGlobalAlpha;

  gl_FragColor = vec4(outRgb * outA, outA);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#ffbf3c');
  return m
    ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255]
    : [1, 0.75, 0.24];
}

interface TextureSlot {
  tex: WebGLTexture;
  unit: number;
  loaded: number;
}

type CardTextures = Record<'bg' | 'sub' | 'frame' | 'foil' | 'mask' | 'back' | 'emissive' | 'fg', TextureSlot>;

interface CardView {
  card: CardCatalogItem;
  renderSchema: 'v1' | 'v2';
  normRect: [number, number, number, number];
  aspect: number;
  textures: CardTextures;
  units: TextureSlot[];
  foilRgb: [number, number, number];
  flip: number;
  targetFlip: number;
  tiltX: number;
  tiltY: number;
  targetTiltX: number;
  targetTiltY: number;
  scale: number;
  x: number;
  y: number;
  alpha: number;
}

/** Dual-program native layered holo shaders (v1.2.0 4-layer + v2.1.0 6-layer lossless UR/XR). */
export class HoloCardRenderer {
  private gl: WebGLRenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private progUr: WebGLProgram | null = null;
  private vbo: WebGLBuffer | null = null;
  private locPosLegacy = -1;
  private locUvLegacy = -1;
  private locPosUr = -1;
  private locUvUr = -1;
  private U: Record<string, WebGLUniformLocation | null> = {};
  private Uur: Record<string, WebGLUniformLocation | null> = {};
  private views: CardView[] = [];
  private readonly allocatedTextures = new Set<WebGLTexture>();
  private readonly silhouettes = new Map<string, Promise<string | null>>();
  private activeSlot = 0;
  private raisedSlot: number | null = null;
  private loadSeq = 0;
  private loadingSeq = 0;
  private texturesReady = false;
  private readonly restoreWaiters: (() => void)[] = [];

  private readonly normalizer: CardNormalizer;
  private autoSway = false;
  private reducedMotion = false;
  private reducedFlash = false;
  private detailEnhance = false;
  private urFxOverride: UrFxOverride | null = null;
  private interactionEnabled = true;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragBaseTiltX = 0;
  private dragBaseTiltY = 0;

  private rafId = 0;
  private paused = true;
  private contextLost = false;
  private disposed = false;

  onFlipChanged?: (facingFront: boolean) => void;
  onBeforePresentationFrame?: (time: number) => void;
  onPresentationFrame?: (index: number, tiltX: number, tiltY: number, flip: number, front: boolean) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    maxCachedCards = 4
  ) {
    this.normalizer = new CardNormalizer(maxCachedCards);
    this.initGL();
    this.bindPointerEvents();
  }

  private initGL(): void {
    const gl = this.canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true
    });
    if (!gl) {
      throw new Error('WebGL unavailable for HoloCardRenderer.');
    }
    this.gl = gl;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(`Holo shader compile failed: ${gl.getShaderInfoLog(s)}`);
      }
      return s;
    };
    const buildProgram = (vsSrc: string, fsSrc: string) => {
      const p = gl.createProgram()!;
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(`Holo program link failed: ${gl.getProgramInfoLog(p)}`);
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return p;
    };

    const prog = buildProgram(VS_SRC, FS_SRC);
    const progUr = buildProgram(VS_UR_SRC, FS_UR_SRC);
    this.prog = prog;
    this.progUr = progUr;

    const quadData = new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1]);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);
    this.vbo = vbo;

    this.locPosLegacy = gl.getAttribLocation(prog, 'aPos');
    this.locUvLegacy = gl.getAttribLocation(prog, 'aUv');
    this.locPosUr = gl.getAttribLocation(progUr, 'aPos');
    this.locUvUr = gl.getAttribLocation(progUr, 'aUv');

    gl.useProgram(prog);
    gl.enableVertexAttribArray(this.locPosLegacy);
    gl.vertexAttribPointer(this.locPosLegacy, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(this.locUvLegacy);
    gl.vertexAttribPointer(this.locUvLegacy, 2, gl.FLOAT, false, 16, 8);

    const uniformNames = [
      'uFlip',
      'uTilt',
      'uAspect',
      'uCanvasAspect',
      'uPass',
      'uSliceZ',
      'uThickness',
      'uCardScale',
      'uCardOffset',
      'uGlobalAlpha',
      'uBg',
      'uSub',
      'uFrame',
      'uFoil',
      'uMask',
      'uBack',
      'uHasBg',
      'uHasSub',
      'uHasFrame',
      'uHasFoil',
      'uHasMask',
      'uHasBack',
      'uSubScale',
      'uSubOffset',
      'uBgScale',
      'uBackScale',
      'uBackOffset',
      'uDepth',
      'uSubZ',
      'uShadow',
      'uHolo',
      'uHoloHue',
      'uSparkle',
      'uFaceProtect',
      'uFoilStr',
      'uUseFoil',
      'uFoilColor',
      'uBackHolo'
    ];
    for (const name of uniformNames) {
      this.U[name] = gl.getUniformLocation(prog, name);
    }

    gl.uniform1i(this.U.uBg, 0);
    gl.uniform1i(this.U.uSub, 1);
    gl.uniform1i(this.U.uFrame, 2);
    gl.uniform1i(this.U.uFoil, 3);
    gl.uniform1i(this.U.uMask, 4);
    gl.uniform1i(this.U.uBack, 5);

    gl.useProgram(progUr);
    const urUniformNames = [
      'uFlip', 'uTilt', 'uAspect', 'uCanvasAspect', 'uPass', 'uSliceZ', 'uThickness', 'uTime',
      'uCardScale', 'uCardOffset', 'uGlobalAlpha',
      'uBg', 'uSub', 'uFrame', 'uFoil', 'uMask', 'uBack', 'uEmissive', 'uFg',
      'uHasA', 'uHasB', 'uNormRect',
      'uBgXform', 'uSubXform', 'uFrameXform', 'uFoilXform', 'uEmissiveXform', 'uFgXform', 'uBackXform',
      'uDepthParams', 'uHoloParams', 'uFoilParams', 'uFoilColor',
      'uGlowParams', 'uFgSwayParams', 'uPartParams', 'uUrBoost'
    ];
    for (const name of urUniformNames) {
      this.Uur[name] = gl.getUniformLocation(progUr, name);
    }
    gl.uniform1i(this.Uur.uBg, 0);
    gl.uniform1i(this.Uur.uSub, 1);
    gl.uniform1i(this.Uur.uFrame, 2);
    gl.uniform1i(this.Uur.uFoil, 3);
    gl.uniform1i(this.Uur.uMask, 4);
    gl.uniform1i(this.Uur.uBack, 5);
    gl.uniform1i(this.Uur.uEmissive, 6);
    gl.uniform1i(this.Uur.uFg, 7);
    gl.useProgram(prog);
  }

  private texture(unit: number, source: TexImageSource | null, premultiply = false): TextureSlot {
    const gl = this.gl!;
    const tex = gl.createTexture()!;
    this.allocatedTextures.add(tex);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (source) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    return { tex, unit, loaded: source ? 1 : 0 };
  }

  private freeTextures(): void {
    for (const texture of this.allocatedTextures) this.gl?.deleteTexture(texture);
    this.allocatedTextures.clear();
  }

  async preloadCard(card: CardCatalogItem): Promise<void> {
    await Promise.all([
      this.normalizer.getNormalizedCard(card, card.renderGlobal),
      card.renderGlobal.useCustomBack ? this.normalizer.getCardBack(card.cardBackUrl) : Promise.resolve(null)
    ]);
  }

  async preloadSharedBacks(cards: readonly CardCatalogItem[]): Promise<void> {
    const urls = new Set(cards.filter((card) => card.renderGlobal.useCustomBack).map((card) => card.cardBackUrl));
    await Promise.all([...urls].map((url) => this.normalizer.getCardBack(url)));
  }

  async loadCard(card: CardCatalogItem): Promise<void> {
    await this.loadCards([card]);
  }

  async loadCards(cards: CardCatalogItem[], restore = false): Promise<void> {
    const seq = ++this.loadSeq;
    this.loadingSeq = seq;
    try {
      await this.uploadCards(cards, seq, restore);
    } finally {
      if (this.loadingSeq === seq) this.loadingSeq = 0;
    }
  }

  private async uploadCards(cards: CardCatalogItem[], seq: number, restore: boolean): Promise<void> {
    const uniqueCards = [...new Map(cards.map((card) => [card.id, card])).values()];
    const backUrls = [...new Set(uniqueCards.filter((card) => card.renderGlobal.useCustomBack).map((card) => card.cardBackUrl))];
    const [bundles, backCanvases] = await Promise.all([
      Promise.all(uniqueCards.map((card) => this.normalizer.getNormalizedCard(card, card.renderGlobal))),
      Promise.all(backUrls.map((url) => this.normalizer.getCardBack(url)))
    ]);
    if (this.disposed || seq !== this.loadSeq) return;
    if (this.contextLost || this.gl?.isContextLost()) {
      await new Promise<void>((resolve) => this.restoreWaiters.push(resolve));
    }
    if (seq !== this.loadSeq || this.disposed || !this.gl || this.gl.isContextLost()) return;

    this.freeTextures();
    const backs = new Map(backUrls.map((url, i) => [url, this.texture(5, backCanvases[i])]));
    const placeholderBack = uniqueCards.some((card) => !card.renderGlobal.useCustomBack) ? this.texture(5, null) : undefined;
    const sharedBlankEmissive = this.texture(6, null);
    const sharedBlankFg = this.texture(7, null);
    const resources = new Map(bundles.map((bundle, i) => {
      const card = uniqueCards[i];
      const textures: CardTextures = {
        bg: this.texture(0, bundle.bgSource),
        sub: this.texture(1, bundle.subSource, true),
        frame: this.texture(2, bundle.frameSource, true),
        foil: this.texture(3, bundle.foilSource, true),
        mask: this.texture(4, bundle.maskSource),
        back: (card.renderGlobal.useCustomBack ? backs.get(card.cardBackUrl) : placeholderBack)!,
        emissive: bundle.emissiveSource ? this.texture(6, bundle.emissiveSource, true) : sharedBlankEmissive,
        fg: bundle.fgSource ? this.texture(7, bundle.fgSource, true) : sharedBlankFg
      };
      return [bundle.cardId, {
        renderSchema: bundle.renderSchema,
        normRect: bundle.normRect,
        aspect: bundle.aspect,
        textures,
        units: Object.values(textures),
        foilRgb: hexToRgb01((card.params ?? DEFAULT_PARAMS).foilColor)
      }] as const;
    }));
    this.views = cards.map((card, i) => ({
      ...(restore ? this.views[i] : {
        flip: 0, targetFlip: 0, tiltX: 0, tiltY: 0,
        targetTiltX: 0, targetTiltY: 0, x: 0, y: 0, scale: 1, alpha: 1
      }),
      card,
      ...resources.get(card.id)!
    }));
    if (!restore) {
      this.activeSlot = 0;
      this.raisedSlot = null;
    }
    this.texturesReady = true;
  }

  getLoadedStatus(index = this.activeSlot) {
    const view = this.views[index];
    return {
      cardId: view?.card.id ?? null,
      renderSchema: view?.renderSchema ?? 'v1',
      rarity: view?.card.rarity ?? 'R',
      aspect: Number((view?.aspect ?? 0.74).toFixed(4)),
      hasBg: Boolean(view?.textures.bg.loaded),
      hasSub: Boolean(view?.textures.sub.loaded),
      hasFrame: Boolean(view?.textures.frame.loaded),
      hasFoil: Boolean(view?.textures.foil.loaded),
      hasMask: Boolean(view?.textures.mask.loaded),
      hasBack: Boolean(view?.textures.back.loaded),
      hasEmissive: Boolean(view?.textures.emissive.loaded),
      hasFg: Boolean(view?.textures.fg.loaded),
      urFx: view?.card.params.urFx ?? null
    };
  }

  setReducedFlash(reduced: boolean): void {
    this.reducedFlash = reduced;
  }

  setDetailEnhance(enabled: boolean): void {
    this.detailEnhance = enabled;
  }

  setUrFxOverride(override: UrFxOverride | null): void {
    this.urFxOverride = override ? { ...override } : null;
  }

  clearUrFxOverride(): void {
    this.urFxOverride = null;
  }

  activateSlot(index: number): void {
    this.activeSlot = index;
    this.isDragging = false;
  }

  raiseSlot(index: number | null): void {
    this.raisedSlot = index;
  }

  getSilhouette(index: number): Promise<string | null> {
    const view = this.views[index];
    const card = view?.card;
    if (!card || (card.tier !== 'collector' && card.tier !== 'dream') || typeof OffscreenCanvas === 'undefined') {
      return Promise.resolve(null);
    }
    const cached = this.silhouettes.get(card.id);
    if (cached) return cached;
    const load = this.normalizer.getNormalizedCard(card, card.renderGlobal)
      .then(({ maskSource, aspect, normRect, silhouette }) =>
        silhouette !== undefined ? silhouette : maskSource ? makeCardSilhouette(maskSource, aspect, normRect) : null
      )
      .catch(() => null);
    this.silhouettes.set(card.id, load);
    return load;
  }

  setFlip(radians: number, immediate = false, index = this.activeSlot): void {
    const view = this.views[index];
    if (!view) return;
    view.targetFlip = radians;
    if (immediate) view.flip = radians;
  }

  toggleFlip(): boolean {
    const view = this.views[this.activeSlot];
    if (!view) return true;
    view.targetFlip = view.targetFlip < Math.PI * 0.5 ? Math.PI : 0;
    return view.targetFlip < Math.PI * 0.5;
  }

  setTilt(x: number, y: number, immediate = false, index = this.activeSlot): void {
    const view = this.views[index];
    if (!view) return;
    view.targetTiltX = x;
    view.targetTiltY = y;
    if (immediate) {
      view.tiltX = x;
      view.tiltY = y;
    }
  }

  resetView(): void {
    this.setTilt(0, 0);
    this.autoSway = false;
  }

  setAutoSway(enabled: boolean): void {
    this.autoSway = enabled;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  setInteractionEnabled(enabled: boolean): void {
    this.interactionEnabled = enabled;
    if (!enabled) this.isDragging = false;
  }

  setPresentation(scale: number, x = 0, y = 0, alpha = 1, index = this.activeSlot): void {
    const view = this.views[index];
    if (!view) return;
    view.scale = scale;
    view.x = x;
    view.y = y;
    view.alpha = alpha;
  }

  private frontNormalZ(view: CardView): number {
    const n0x = Math.sin(view.flip);
    const n1z = Math.cos(view.flip) * Math.cos(view.tiltX);
    return -n0x * Math.sin(view.tiltY) + n1z * Math.cos(view.tiltY);
  }

  getFacingFront(index = this.activeSlot): boolean {
    const view = this.views[index];
    if (!view) return true;
    return this.frontNormalZ(view) >= 0;
  }

  resize(): void {
    if (!this.gl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  resume(): void {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    this.scheduleFrames();
  }

  private scheduleFrames(): void {
    if (this.contextLost || this.paused || this.disposed) return;
    cancelAnimationFrame(this.rafId);
    this.resize();
    const tick = (t: number) => {
      if (this.paused || this.disposed) return;
      this.renderFrame(t);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  pause(): void {
    this.paused = true;
    cancelAnimationFrame(this.rafId);
  }

  /** Renders all visible cards using v1 or v2 shaders on the same WebGL surface. */
  renderFrame(timeMs = performance.now()): void {
    const gl = this.gl;
    if (!gl || !this.prog || !this.progUr || this.contextLost || !this.texturesReady) return;
    this.onBeforePresentationFrame?.(timeMs);

    const active = this.views[this.activeSlot];
    if (active && this.autoSway && !this.reducedMotion && !this.isDragging) {
      active.targetTiltY = Math.sin(timeMs * 0.0014) * 0.42;
      active.targetTiltX = Math.cos(timeMs * 0.0011) * 0.25;
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    let currentProgram: WebGLProgram | null = null;
    const useProg = (target: WebGLProgram, posLoc: number, uvLoc: number) => {
      if (currentProgram === target) return;
      currentProgram = target;
      gl.useProgram(target);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);
    };

    const frontSlot = this.raisedSlot ?? this.views.length - 1;
    for (let order = 0; order < this.views.length; order++) {
      const index = order === this.views.length - 1 ? frontSlot : order >= frontSlot ? order + 1 : order;
      const view = this.views[index];
      const prevFront = this.getFacingFront(index);
      view.tiltX += (view.targetTiltX - view.tiltX) * 0.14;
      view.tiltY += (view.targetTiltY - view.tiltY) * 0.14;
      view.flip += (view.targetFlip - view.flip) * 0.13;
      const front = this.getFacingFront(index);
      if (index === this.activeSlot && front !== prevFront) this.onFlipChanged?.(front);
      if (view.alpha > 0.001) {
        if (view.renderSchema === 'v2') {
          useProg(this.progUr, this.locPosUr, this.locUvUr);
          this.drawViewUr(gl, view, front, timeMs);
        } else {
          useProg(this.prog, this.locPosLegacy, this.locUvLegacy);
          this.drawView(gl, view, front);
        }
        this.onPresentationFrame?.(index, view.tiltX, view.tiltY, view.flip, front);
      }
    }
  }

  private drawViewUr(gl: WebGLRenderingContext, view: CardView, facingFront: boolean, timeMs: number): void {
    const { textures } = view;
    for (const slot of view.units) {
      gl.activeTexture(gl.TEXTURE0 + slot.unit);
      gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    }
    const p = view.card.params ?? DEFAULT_PARAMS;
    const layers = p.layers ?? DEFAULT_UR_LAYERS;
    const ur = p.urFx ?? DEFAULT_UR_FX;
    const bt = view.card.renderGlobal.backTransform;
    const foilRgb = view.foilRgb;
    const ov = this.urFxOverride;
    const timeSec = this.reducedMotion ? 0.35 : timeMs * 0.001;

    gl.uniform1f(this.Uur.uTime, timeSec);
    gl.uniform1f(this.Uur.uFlip, view.flip);
    gl.uniform2f(this.Uur.uTilt, view.tiltX, view.tiltY);
    gl.uniform1f(this.Uur.uAspect, view.aspect);
    gl.uniform1f(this.Uur.uCanvasAspect, this.canvas.width / Math.max(this.canvas.height, 1));
    gl.uniform1f(this.Uur.uThickness, p.thickness);
    gl.uniform1f(this.Uur.uCardScale, view.scale);
    gl.uniform2f(this.Uur.uCardOffset, view.x, view.y);
    gl.uniform1f(this.Uur.uGlobalAlpha, view.alpha);
    gl.uniform4f(this.Uur.uNormRect, view.normRect[0], view.normRect[1], view.normRect[2], view.normRect[3]);

    const showEmissive = ov?.showEmissive ?? true;
    const showFg = ov?.showFg ?? true;
    gl.uniform4f(this.Uur.uHasA, textures.bg.loaded, textures.sub.loaded, textures.frame.loaded, textures.foil.loaded);
    gl.uniform4f(
      this.Uur.uHasB,
      textures.mask.loaded,
      textures.back.loaded,
      showEmissive ? textures.emissive.loaded : 0,
      showFg ? textures.fg.loaded : 0
    );

    const setXf = (loc: WebGLUniformLocation | null, xf: HoloCardLayers['bg']) => {
      gl.uniform4f(loc, xf.scale, xf.offsetX, xf.offsetY, xf.visible === false ? 0.0 : 1.0);
    };
    setXf(this.Uur.uBgXform, layers.bg);
    setXf(this.Uur.uSubXform, layers.sub);
    setXf(this.Uur.uFrameXform, layers.frame);
    setXf(this.Uur.uFoilXform, layers.foil);
    setXf(this.Uur.uEmissiveXform, layers.emissive);
    setXf(this.Uur.uFgXform, layers.fg);
    gl.uniform4f(this.Uur.uBackXform, bt.scale, bt.offsetX, bt.offsetY, 1.0);

    gl.uniform4f(this.Uur.uDepthParams, p.depth, p.subZ, p.fgZ ?? 0.9, p.shadow);
    const lightScale = this.reducedFlash ? 0.42 : 1;
    gl.uniform4f(
      this.Uur.uHoloParams,
      p.holo * lightScale,
      p.holoHue / 360.0,
      p.sparkle * lightScale,
      p.faceProtect
    );
    gl.uniform4f(this.Uur.uFoilParams, p.foilStr * lightScale, p.useFoil ? 1.0 : 0.0, p.backHolo * lightScale, 0.0);
    gl.uniform3f(this.Uur.uFoilColor, foilRgb[0], foilRgb[1], foilRgb[2]);

    const glowStrength = (ov?.glowStrength ?? ur.glowStrength) * (this.reducedFlash ? 0.55 : 1);
    const glowMode = ov?.glowMode ?? ur.glowMode;
    gl.uniform4f(this.Uur.uGlowParams, glowStrength, ur.glowRadius, glowMode, ur.glowSpeed);

    const fgSway = (ov?.fgSway ?? ur.fgSway) * (this.reducedMotion ? 0 : 1);
    const fgSpeed = ov?.fgSpeed ?? ur.fgSpeed;
    gl.uniform4f(this.Uur.uFgSwayParams, fgSway, fgSpeed, 0.0, 0.0);

    const showParts = ov?.showParticles ?? true;
    const pType = showParts && !ov?.emissiveOnly ? (ov?.particleType ?? ur.particleType) : 0;
    const pDens = ur.particleDensity * (this.reducedFlash ? 0.65 : 1);
    gl.uniform4f(this.Uur.uPartParams, pType, pDens, ur.particleSize, ur.particleSpeed);

    const enhance = this.detailEnhance && !ov?.emissiveOnly;
    gl.uniform4f(
      this.Uur.uUrBoost,
      enhance ? 1.24 : 1.0,
      enhance ? 1.18 : 1.0,
      enhance ? 1.15 : 1.0,
      ov?.emissiveOnly ? 1.0 : 0.0
    );

    if (textures.bg.loaded || textures.sub.loaded || textures.frame.loaded) {
      const thick = p.thickness;
      const halfT = thick * 0.5;
      const slices = thick > 0.001 ? Math.max(18, Math.round(thick * 900)) : 0;
      const normalZ = this.frontNormalZ(view);

      if (facingFront) {
        gl.uniform1f(this.Uur.uPass, 2.0);
        gl.uniform1f(this.Uur.uSliceZ, -halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.uniform1f(this.Uur.uPass, 1.0);
        for (let i = 1; i < slices; i++) {
          gl.uniform1f(this.Uur.uSliceZ, -halfT + thick * (i / slices));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.uniform1f(this.Uur.uPass, 0.0);
        gl.uniform1f(this.Uur.uSliceZ, halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        // When facing directly backward (e.g. unflipped cards), skip occluded 6-layer Pass 0 cleanly.
        if (normalZ > -0.35) {
          gl.uniform1f(this.Uur.uPass, 0.0);
          gl.uniform1f(this.Uur.uSliceZ, halfT);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.uniform1f(this.Uur.uPass, 1.0);
        for (let i = 1; i < slices; i++) {
          gl.uniform1f(this.Uur.uSliceZ, halfT - thick * (i / slices));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.uniform1f(this.Uur.uPass, 2.0);
        gl.uniform1f(this.Uur.uSliceZ, -halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
  }

  private drawView(gl: WebGLRenderingContext, view: CardView, facingFront: boolean): void {
    const { textures } = view;
    for (const slot of view.units) {
      gl.activeTexture(gl.TEXTURE0 + slot.unit);
      gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    }
    const p = view.card.params ?? DEFAULT_PARAMS;
    const bt = view.card.renderGlobal.backTransform;
    const foilRgb = view.foilRgb;

    gl.uniform1f(this.U.uFlip, view.flip);
    gl.uniform2f(this.U.uTilt, view.tiltX, view.tiltY);
    gl.uniform1f(this.U.uAspect, view.aspect);
    gl.uniform1f(this.U.uCanvasAspect, this.canvas.width / Math.max(this.canvas.height, 1));
    gl.uniform1f(this.U.uThickness, p.thickness);
    gl.uniform1f(this.U.uCardScale, view.scale);
    gl.uniform2f(this.U.uCardOffset, view.x, view.y);
    gl.uniform1f(this.U.uGlobalAlpha, view.alpha);

    gl.uniform1f(this.U.uHasBg, textures.bg.loaded);
    gl.uniform1f(this.U.uHasSub, textures.sub.loaded);
    gl.uniform1f(this.U.uHasFrame, textures.frame.loaded);
    gl.uniform1f(this.U.uHasFoil, textures.foil.loaded);
    gl.uniform1f(this.U.uHasMask, textures.mask.loaded);
    gl.uniform1f(this.U.uHasBack, textures.back.loaded);

    gl.uniform1f(this.U.uSubScale, p.subScale);
    gl.uniform2f(this.U.uSubOffset, p.subOffsetX, p.subOffsetY);
    gl.uniform1f(this.U.uBgScale, p.bgScale);
    gl.uniform1f(this.U.uBackScale, bt.scale);
    gl.uniform2f(this.U.uBackOffset, bt.offsetX, bt.offsetY);
    gl.uniform1f(this.U.uDepth, p.depth);
    gl.uniform1f(this.U.uSubZ, p.subZ);
    gl.uniform1f(this.U.uShadow, p.shadow);
    const lightScale = this.reducedFlash ? 0.40 : 1;
    gl.uniform1f(this.U.uHolo, p.holo * lightScale);
    gl.uniform1f(this.U.uHoloHue, p.holoHue / 360.0);
    gl.uniform1f(this.U.uSparkle, p.sparkle * lightScale);
    gl.uniform1f(this.U.uFaceProtect, p.faceProtect);
    gl.uniform1f(this.U.uFoilStr, p.foilStr * lightScale);
    gl.uniform1f(this.U.uUseFoil, p.useFoil ? 1.0 : 0.0);
    gl.uniform3f(this.U.uFoilColor, foilRgb[0], foilRgb[1], foilRgb[2]);
    gl.uniform1f(this.U.uBackHolo, p.backHolo * lightScale);

    if (textures.bg.loaded || textures.sub.loaded || textures.frame.loaded) {
      const thick = p.thickness;
      const halfT = thick * 0.5;
      const slices = thick > 0.001 ? Math.max(18, Math.round(thick * 900)) : 0;

      if (facingFront) {
        gl.uniform1f(this.U.uPass, 2.0);
        gl.uniform1f(this.U.uSliceZ, -halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.uniform1f(this.U.uPass, 1.0);
        for (let i = 1; i < slices; i++) {
          gl.uniform1f(this.U.uSliceZ, -halfT + thick * (i / slices));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.uniform1f(this.U.uPass, 0.0);
        gl.uniform1f(this.U.uSliceZ, halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        gl.uniform1f(this.U.uPass, 0.0);
        gl.uniform1f(this.U.uSliceZ, halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.uniform1f(this.U.uPass, 1.0);
        for (let i = 1; i < slices; i++) {
          gl.uniform1f(this.U.uSliceZ, halfT - thick * (i / slices));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.uniform1f(this.U.uPass, 2.0);
        gl.uniform1f(this.U.uSliceZ, -halfT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    const view = this.views[this.activeSlot];
    if (!view || !this.interactionEnabled) return;
    this.isDragging = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragBaseTiltX = view.targetTiltX;
    this.dragBaseTiltY = view.targetTiltY;
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const view = this.views[this.activeSlot];
    if (!view || !this.interactionEnabled || this.autoSway) return;
    if (this.isDragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      view.targetTiltY = Math.max(-0.78, Math.min(0.78, this.dragBaseTiltY + dx / 190));
      view.targetTiltX = Math.max(-0.56, Math.min(0.56, this.dragBaseTiltX + dy / 190));
    } else if (e.pointerType === 'mouse') {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      view.targetTiltY = Math.max(-1, Math.min(1, nx)) * 0.38;
      view.targetTiltX = Math.max(-1, Math.min(1, ny)) * 0.3;
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onPointerLeave = (): void => {
    if (!this.isDragging && !this.autoSway && this.interactionEnabled) {
      this.setTilt(0, 0);
    }
  };

  private onDblClick = (): void => {
    if (!this.interactionEnabled) return;
    this.toggleFlip();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.texturesReady = false;
    cancelAnimationFrame(this.rafId);
  };

  private onContextRestored = async (): Promise<void> => {
    if (this.disposed) return;
    this.initGL();
    this.allocatedTextures.clear();
    this.contextLost = false;
    this.restoreWaiters.splice(0).forEach((resume) => resume());
    if (!this.loadingSeq && this.views.length) {
      await this.loadCards(this.views.map((view) => view.card), true);
    }
    if (this.disposed || this.gl?.isContextLost()) return;
    this.scheduleFrames();
  };

  private bindPointerEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('dblclick', this.onDblClick);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.restoreWaiters.splice(0).forEach((resume) => resume());
    this.pause();

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('dblclick', this.onDblClick);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);

    if (this.gl) {
      this.freeTextures();
      if (this.vbo) this.gl.deleteBuffer(this.vbo);
      if (this.prog) this.gl.deleteProgram(this.prog);
      if (this.progUr) this.gl.deleteProgram(this.progUr);
    }
    this.normalizer.dispose();
    this.silhouettes.clear();
  }
}
