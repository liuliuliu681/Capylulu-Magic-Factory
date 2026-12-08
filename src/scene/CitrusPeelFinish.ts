import * as THREE from 'three';

/** Fine object-space rind relief for the authored citrus meshes, whose loft has no UV seams. */
export function finishCitrusPeel(material: THREE.MeshStandardMaterial): void {
  if (material.userData.citrusFinish) return;
  material.userData.citrusFinish = true;
  material.roughness = 0.36;
  if (material instanceof THREE.MeshPhysicalMaterial) {
    material.clearcoat = 0.42;
    material.clearcoatRoughness = 0.22;
  }
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCitrusPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCitrusPosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', peelFragment)
      .replace('#include <color_fragment>', colorFragment)
      .replace('#include <roughnessmap_fragment>', roughnessFragment)
      .replace('#include <normal_fragment_maps>', normalFragment);
  };
  material.needsUpdate = true;
}

const peelFragment = /* glsl */ `
  #include <common>
  varying vec3 vCitrusPosition;
  float citrusPores(vec3 p) {
    vec3 rotated = vec3(dot(p, vec3(.81, .58, .13)), dot(p, vec3(-.43, .74, -.52)),
                        dot(p, vec3(-.32, .29, .87)));
    vec3 g = fract(rotated * 68.0 + sin(rotated.yzx * 43.0) * .14) - .5;
    vec3 h = fract(rotated * 107.0 + sin(rotated.zxy * 49.0) * .16 + .37) - .5;
    return exp(-24.0 * dot(g, g)) * .75 + exp(-18.0 * dot(h, h)) * .25;
  }
`;

const colorFragment = /* glsl */ `
  #include <color_fragment>
  float rindDetail = citrusPores(vCitrusPosition);
  vec3 rindWidth = fwidth(vCitrusPosition);
  float rindFade = 1.0 - smoothstep(.003, .015, max(max(rindWidth.x, rindWidth.y), rindWidth.z));
  diffuseColor.rgb *= (1.0 - rindDetail * .061 * rindFade);
`;

const roughnessFragment = /* glsl */ `
  #include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + (.09 * rindDetail - .022) * rindFade, .045, 1.0);
`;

const normalFragment = /* glsl */ `
  #include <normal_fragment_maps>
  vec3 peelDx = dFdx(-vViewPosition);
  vec3 peelDy = dFdy(-vViewPosition);
  vec3 peelTangentX = cross(peelDy, normal);
  vec3 peelTangentY = cross(normal, peelDx);
  float peelDet = dot(peelDx, peelTangentX) * faceDirection;
  vec3 peelGradient = sign(peelDet) * (dFdx(rindDetail) * peelTangentX + dFdy(rindDetail) * peelTangentY);
  vec3 peelN = max(abs(peelDet), 0.00000008) * normal + peelGradient * (.0017 * rindFade);
  normal = peelN * inversesqrt(max(dot(peelN, peelN), 1e-18));
`;
