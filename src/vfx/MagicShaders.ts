import * as THREE from 'three';

/**
 * Custom GLSL Magic Rune Medallion Shader rendered onto the Crafting Altar surface.
 */
export function createMagicRuneShaderMaterial(primaryHex: string, secondaryHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCharge: { value: 0 },
      uBurst: { value: 0 },
      uColorPrimary: { value: new THREE.Color(primaryHex) },
      uColorSecondary: { value: new THREE.Color(secondaryHex) },
      uColorAccent: { value: new THREE.Color('#9ED8FF') }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCharge;
      uniform float uBurst;
      uniform vec3 uColorPrimary;
      uniform vec3 uColorSecondary;
      uniform vec3 uColorAccent;
      varying vec2 vUv;

      float ring(float r, float radius, float width) {
        return (1.0 - smoothstep(0.0, width, abs(r - radius)));
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.99) discard;

        float angle = atan(p.y, p.x);

        float outerR = ring(r, 0.92, 0.022);
        float midR = ring(r, 0.70, 0.018);
        float innerR = ring(r, 0.46, 0.016);

        float dotsAngle = angle - uTime * (0.55 + uCharge * 2.4);
        float dots = (1.0 - smoothstep(0.008, 0.055, abs(r - 0.81))) * pow(max(0.0, cos(dotsAngle * 12.0)), 6.0);

        float starRot = angle + uTime * (0.35 + uCharge * 1.6);
        float petalWave = 0.52 + 0.14 * cos(starRot * 5.0);
        float starLine = (1.0 - smoothstep(0.005, 0.032, abs(r - petalWave)));

        float pattern = outerR + midR * 0.85 + innerR * 0.8 + dots * 1.1 + starLine;
        float glowBase = exp(-r * 2.6) * (0.22 + uCharge * 0.65);

        float idleOpacity = 0.35 + 0.08 * sin(uTime * 2.0);
        float activeIntensity = mix(idleOpacity, 1.2 + uBurst * 0.55, clamp(uCharge, 0.0, 1.2));

        vec3 col = mix(uColorPrimary, uColorSecondary, clamp(dots * 0.55 + starLine * 0.35, 0.0, 1.0));
        col = mix(col, uColorAccent, clamp(uBurst * 0.22, 0.0, 1.0));
        float alpha = clamp((pattern * 0.88 + glowBase * 0.42) * activeIntensity * (1.0 - smoothstep(0.88, 1.0, r)), 0.0, 0.88);
        gl_FragColor = vec4(col * (1.0 + uCharge * 0.25 + uBurst * 0.25), alpha);
      }
    `
  });
}

/**
 * Refined Volumetric Magic Core Shader: animated butter-gold / peach / sky plasma
 * staying richly colored without turning into a harsh opaque white blob.
 */
export function createMagicOrbShaderMaterial(primaryHex: string, secondaryHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uFlash: { value: 0 },
      uColorPrimary: { value: new THREE.Color(primaryHex) },
      uColorSecondary: { value: new THREE.Color(secondaryHex) },
      uColorAccent: { value: new THREE.Color('#9ED8FF') }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uEnergy;
      uniform float uFlash;
      uniform vec3 uColorPrimary;
      uniform vec3 uColorSecondary;
      uniform vec3 uColorAccent;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float softCenter = pow(ndotv, 2.2);
        float rimGlow = pow(1.0 - ndotv, 2.4) * smoothstep(0.0, 0.3, ndotv);

        float swirl = 0.5 + 0.5 * sin(vLocalPos.x * 8.5 + uTime * 3.8)
                          * cos(vLocalPos.y * 9.5 - uTime * 3.2)
                          * sin(vLocalPos.z * 8.5 + uTime * 2.6);

        vec3 col = mix(uColorPrimary, uColorSecondary, clamp(swirl * 0.55, 0.0, 1.0));
        col = mix(col, uColorAccent, clamp(rimGlow * 0.55, 0.0, 1.0));
        col = mix(col, vec3(1.0, 0.92, 0.62), clamp(softCenter * 0.45 + uFlash * 0.18, 0.0, 1.0));

        float alpha = clamp((softCenter * 0.66 + rimGlow * 0.42) * min(0.82, uEnergy * 0.72), 0.0, 0.8);
        gl_FragColor = vec4(col * (0.95 + uFlash * 0.25), alpha);
      }
    `
  });
}

/**
 * Silky Gossamer Tapered Light Ribbon Shader:
 * Thin feathering radial fade (bright luminous warm-white filament center fading cleanly
 * to zero at edges & tips) with traveling light waves — looks like flowing magic light silk!
 */
export function createSilkLightRibbonShaderMaterial(colorAHex: string, colorBHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new THREE.Color(colorAHex) },
      uColorB: { value: new THREE.Color(colorBHex) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;

      void main() {
        float flow1 = fract(vUv.x * 2.5 - uTime * 1.45);
        float flow2 = fract(vUv.x * 4.2 - uTime * 2.3);
        float pulse = smoothstep(0.0, 0.25, flow1) * (1.0 - smoothstep(0.35, 1.0, flow1))
                    + smoothstep(0.0, 0.2, flow2) * (1.0 - smoothstep(0.4, 1.0, flow2)) * 0.45;

        float tipFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));

        // Crisp glowing silk filament at ribbon center feathering softly to edge
        float distFromCenter = abs(vUv.y - 0.5) * 2.0;
        float coreFilament = exp(-distFromCenter * distFromCenter * 10.0);
        float outerSilk = exp(-distFromCenter * distFromCenter * 2.6) * 0.48;
        float profile = coreFilament + outerSilk;

        vec3 baseCol = mix(uColorA, uColorB, vUv.x * 0.72 + clamp(pulse, 0.0, 1.0) * 0.28);
        vec3 col = mix(baseCol, vec3(1.0, 0.95, 0.78), coreFilament * 0.42);

        float alpha = clamp((0.46 + pulse * 0.54) * tipFade * profile * uIntensity, 0.0, 0.9);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * 1.08, alpha);
      }
    `
  });
}

/**
 * Upward Luminous Golden Altar Light Curtain / Volumetric Rays rising from the Crafting Stage.
 */
export function createAltarLightShaftShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float angle = vUv.x * 6.28318;
        float rays = 0.48 + 0.52 * sin(angle * 7.0 + uTime * 1.2) * cos(angle * 5.0 - uTime * 0.85);
        // With MSAA, interpolation at triangle edges may extrapolate beyond [0, 1].
        // A negative fractional-power base contaminates the HDR buffer with NaNs.
        float height = clamp(vUv.y, 0.0, 1.0);
        float vFade = smoothstep(0.0, 0.12, height) * pow(1.0 - height, 1.65);
        vec3 col = mix(vec3(1.0, 0.78, 0.35), vec3(1.0, 0.92, 0.68), rays * (1.0 - height));
        float alpha = vFade * (0.24 + rays * 0.62) * uIntensity * 0.26;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

/**
 * Soft Delicate Expanding Magic Shockwave Ring (thin feathered halo, never a thick flat ring!).
 */
export function createShockwaveShaderMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: 1 },
      uColor: { value: new THREE.Color(colorHex) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ringRadius = mix(0.14, 0.94, uProgress);
        float bandDist = (r - ringRadius) / 0.028;
        float band = exp(-bandDist * bandDist);
        float mistDist = (r - ringRadius * 0.86) / 0.075;
        float innerMist = exp(-mistDist * mistDist) * 0.25;
        float fade = (1.0 - smoothstep(0.45, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
        float alpha = (band + innerMist) * fade * uIntensity * 0.82;
        if (alpha < 0.004) discard;
        vec3 col = mix(uColor, vec3(1.0, 0.97, 0.88), band * 0.55);
        gl_FragColor = vec4(col * 1.1, clamp(alpha, 0.0, 0.85));
      }
    `
  });
}

/**
 * Pastel Iridescent Thin-Film Soap Bubble Shader for instanced dome bubbles.
 */
export function createBubbleShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vWorldNormal;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vec3 instNormal = normal;
        #ifdef USE_INSTANCING
          instNormal = mat3(instanceMatrix) * normal;
        #endif
        vWorldNormal = normalize((modelMatrix * vec4(instNormal, 0.0)).xyz);
        #ifdef USE_INSTANCING
          mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vWorldNormal;

      void main() {
        float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.2);

        float phase = (1.0 - ndotv) * 6.2831 + vWorldNormal.y * 2.2 + uTime * 1.1;
        vec3 pastel = 0.72 + 0.26 * cos(phase + vec3(0.0, 1.8, 3.6));

        vec3 lightDir = normalize(vec3(0.5, 0.8, 0.5));
        float spec = pow(max(0.0, dot(reflect(-lightDir, normalize(vWorldNormal)), normalize(vViewDir))), 24.0);

        vec3 col = mix(pastel, vec3(1.0, 0.98, 0.94), clamp(spec * 1.2 + fresnel * 0.35, 0.0, 1.0));
        float alpha = clamp(0.06 + fresnel * 0.45 + spec * 0.65, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

/**
 * Animated Energy Conduit Stream Shader flowing along core -> altar bridge rails.
 */
export function createEnergyConduitShaderMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uEnergy;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float wave = 0.5 + 0.5 * sin((vUv.x * 18.0) - uTime * (4.0 + uEnergy * 8.0));
        float pulse = pow(wave, 2.5);
        float baseGlow = 0.24 + uEnergy * 0.76;
        vec3 col = mix(uColor, vec3(1.0, 0.92, 0.75), pulse * 0.5);
        float alpha = clamp((baseGlow + pulse * (0.3 + uEnergy * 0.65)), 0.0, 0.95);
        gl_FragColor = vec4(col * (1.0 + uEnergy * 0.7), alpha);
      }
    `
  });
}
