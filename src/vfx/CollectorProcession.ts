import * as THREE from 'three';
import { BLOSSOM_BEATS, BLOSSOM_END } from './OrangeBlossom';

const { smoothstep } = THREE.MathUtils;
const SPARKS_PER_LANE = 108;
const STRANDS = 5;
const SAMPLES = 72;
export interface CollectorLight {
  core: number;
  cafe: number;
  sorter: number;
  well: number;
  sides: number;
  horizon: number;
}

// Lane order is shared by the socket glows, the inward braid and the outward handoff.
const paths = /* glsl */ `
  uniform vec3 uSockets[3];
  uniform float uTime;
  uniform float uCalm;
  const float open = ${BLOSSOM_BEATS.open.toFixed(2)};
  const float tau = 6.283185;
  vec3 cubic(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
    return mix(mix(mix(a,b,t),mix(b,c,t),t),mix(mix(b,c,t),mix(c,d,t),t),t);
  }
  vec3 socket(float lane) {
    return lane < -.5 ? uSockets[0] : lane > .5 ? uSockets[2] : uSockets[1];
  }
  float ignition(float lane) { return lane < -.5 ? -.32 : lane > .5 ? -.10 : -.53; }
  vec3 laneColor(float lane) {
    return lane < -.5 ? vec3(1.0,.23,.38) : lane > .5 ? vec3(.20,.77,.70) : vec3(1.0,.61,.19);
  }
  vec3 path(float u, float lane, float strand, float outgoing) {
    vec3 mouth = vec3(0.0,.085,.27);
    vec3 start = socket(lane);
    vec3 bend = lane == 0.0 ? vec3(-.94,1.95,-1.58) : vec3(lane*3.66,.75,-.88);
    vec3 shoulder = lane == 0.0 ? vec3(1.06,.57,1.14) : vec3(lane*1.78,.20,1.30);
    vec3 spine = cubic(start,bend,shoulder,mouth,u);
    if (outgoing > .5) {
      vec3 wing = vec3(lane * 2.82, lane == 0.0 ? 1.97 : 1.52, .46);
      vec3 lift = vec3(lane * .15 + .03, 1.0 + .42 * (1.0 - abs(lane)), .97);
      vec3 arc = vec3(lane * 1.96, lane == 0.0 ? 2.14 : 2.05, .72);
      spine = cubic(mouth,lift,arc,wing,u);
    }
    float fold = sin(3.141593*u);
    float twist = u*12.0 + strand*2.40 - uTime * (2.5 - uCalm*1.2);
    float swell = (.035 + .057*strand) * fold;
    spine += vec3(cos(twist),sin(twist)*.80,cos(twist+.59)*.48) * swell;
    return spine;
  }
  float tailOut(float t,float lane) {
    float lag = lane < -.5 ? .11 : lane > .5 ? .19 : 0.0;
    return t - open - lag;
  }
  float ribbonAlpha(float u,float lane,float outgoing) {
    if (outgoing > .5) {
      float t = tailOut(uTime,lane);
      float head = smoothstep(-.035,.71,t);
      float tail = smoothstep(.33,1.22,t);
      return smoothstep(-.02,.16,t) * (1.0-smoothstep(.88,1.39,t)) *
        smoothstep(tail-.18,tail+.07,u) * (1.0-smoothstep(head-.07,head+.025,u));
    }
    float lag = (ignition(lane)+.55)*.68;
    float head = smoothstep(lag-.02,.90+lag,uTime);
    float tail = smoothstep(1.05+lag,1.90+lag,uTime);
    return smoothstep(lag-.08,lag+.21,uTime) * (1.0-smoothstep(1.78+lag,2.30+lag,uTime)) *
      smoothstep(tail-.18,tail+.045,u) * (1.0-smoothstep(head-.12,head+.018,u));
  }
`;

/** Closed, scrollable world sequence for a triple containing at least one collector card. */
export class CollectorProcession {
  readonly group = new THREE.Group();
  readonly light: CollectorLight = { core: 0, cafe: 0, sorter: 0, well: 0, sides: 0, horizon: 0 };
  private readonly uniforms = {
    uTime: { value: -1 },
    uCalm: { value: 0 },
    uViewport: { value: 800 },
    uSockets: { value: [new THREE.Vector3(-4.0,.94,-3.05),new THREE.Vector3(0,1.64,-2.96),new THREE.Vector3(3.1,.64,-2.09)] }
  };
  private readonly strands: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly jewel: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.group.name = 'CollectorProcession';
    const coords: number[] = [];
    const indices: number[] = [];
    // Place strand index outside the lane loop so the low-detail draw range keeps all three sockets.
    for (let i=0; i<STRANDS; i++) {
      for (const outgoing of [0,1]) {
        for (const lane of [-1,0,1]) {
          const base = coords.length/4;
          for (let j=0; j<=SAMPLES; j++) {
            for (const side of [-1,1]) coords.push(j/SAMPLES,lane,i,outgoing*3+side);
            if (j<SAMPLES) {
              const k = base+j*2;
              indices.push(k,k+1,k+2,k+1,k+3,k+2);
            }
          }
        }
      }
    }
    const strips = this.geometry(coords);
    strips.setIndex(indices);
    this.strands = new THREE.Mesh(strips, this.material(/* glsl */ `
      attribute vec4 aPath;
      varying vec4 vPath;
      varying vec3 vTone;
      ${paths}
      void main() {
        float u = aPath.x;
        float lane = aPath.y;
        float outgoing = step(1.5, aPath.w);
        float side = aPath.w - outgoing*3.0;
        vec3 world = path(u,lane,aPath.z,outgoing);
        vec3 look = path(min(u+.007,1.0),lane,aPath.z,outgoing)-path(max(0.0,u-.007),lane,aPath.z,outgoing);
        vec4 mv = modelViewMatrix * vec4(world,1.0);
        vec3 sideVector = cross(mat3(modelViewMatrix)*look,-mv.xyz);
        sideVector *= inversesqrt(max(1e-6,dot(sideVector,sideVector)));
        float width = (.027 + .038 * (1.0-step(.5,aPath.z)) + outgoing*.031) * (.52 + sin(u*3.141593)*.48);
        mv.xyz += sideVector * side * width;
        gl_Position = projectionMatrix*mv;
        float principal = 1.0-step(.5,aPath.z);
        vPath = vec4(side,u,ribbonAlpha(u,lane,outgoing)*(1.0-uCalm*.65),principal);
        vec3 base = laneColor(lane);
        vTone = mix(base,vec3(.84,.48,1.0), .16 + .12 * sin(u*8.5 + aPath.z*.86));
      }
    `, /* glsl */ `
      uniform float uTime;
      varying vec4 vPath;
      varying vec3 vTone;
      void main() {
        float width = abs(vPath.x);
        float veil = exp(-4.5*width*width);
        float line = exp(-33.0*width*width);
        float vein = exp(-34.0 * (vPath.x+.42)*(vPath.x+.42));
        float run = .70+.30*sin(vPath.y*64.0-uTime*13.0+vPath.w*1.31);
        float fire = smoothstep(2.55,2.81,uTime)*(1.0-smoothstep(3.28,3.85,uTime));
        float alpha = vPath.z*(.37*veil + (.74 + .27*fire)*line + .26*vein*run)*(.52+.48*vPath.w);
        if (alpha < .009) discard;
        vec3 hue = mix(vTone,vTone*.65+vec3(.83,.77,.61),line*(.72+.19*fire));
        gl_FragColor = vec4(hue*(1.0+.44*run)+line*fire*.19,min(.96,alpha));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `, false));
    this.strands.name = 'CollectorInlayBraid';
    this.strands.renderOrder = 17;
    this.strands.frustumCulled = false;

    const flecks: number[] = [];
    let seed = 17413;
    const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296;
    for (let i=0; i<SPARKS_PER_LANE; i++) {
      for (const lane of [-1,0,1]) flecks.push(random(),lane,random(),random());
    }
    this.motes = new THREE.Points(this.geometry(flecks), this.material(/* glsl */ `
      attribute vec4 aPath;
      uniform float uViewport;
      varying vec3 vTone;
      varying vec3 vGlimmer;
      ${paths}
      void main() {
        float lane = aPath.y;
        float seed = aPath.x;
        float size = aPath.w;
        float spread = aPath.z;
        vec3 tone = laneColor(lane);
        float start = ignition(lane);
        float age = tailOut(uTime,lane);
        float phase = fract(seed+uTime*(.69+.52*spread));
        float activation = smoothstep(start,start+.14,uTime);
        vec3 pos;
        float strength;
        float sizeScale = 1.0;
        if (uTime < .15 || seed < .075 && uTime < 1.4) {
          float radius = (.16+.42*spread) * sin(2.28*phase);
          float spin = seed * tau + uTime*2.7;
          pos = socket(lane)+vec3(cos(spin),sin(spin),cos(spin+.9)*.62)*radius;
          strength = activation * (1.0-smoothstep(.04,.40,uTime))*sin(tau*.5*phase);
          sizeScale = 1.04;
          if (seed < .039) {
            pos = socket(lane);
            sizeScale = 4.45;
            strength = activation*(.7-.30*smoothstep(-.01,.83,uTime));
          }
        } else if (uTime < open) {
          pos = path(phase,lane,3.0*spread,0.0);
          strength = ribbonAlpha(phase,lane,0.0)*sin(3.141593*phase);
          if (uTime > 1.48) {
            float lock = smoothstep(1.48,2.03,uTime);
            float angle = seed*tau + (uTime-1.48)*5.9;
            float r = (.19 + .49*spread)*(1.0-lock*.66);
            vec3 clasp = vec3(cos(angle)*r,.19+sin(angle)*r*.7,.34+sin(angle*.97)*r*.65);
            pos = mix(pos,clasp,lock);
            strength = mix(strength,activation*(.44+.32*sin(seed*211.0+uTime*9.0)),lock);
          }
        } else {
          age = max(0.0,age - spread*.23);
          float reach = 1.0-exp(-3.3*age);
          float u = reach*(.34+seed*.66);
          float drift = smoothstep(.04,.99,age);
          float angle = aPath.z * 57.8;
          pos = path(u,lane,3.0*spread,1.0);
          float radiant = smoothstep(.70,1.0,seed);
          pos += vec3(cos(angle)*(.82+.74*radiant),sin(angle)*(.83+.24*radiant)-drift*.57,sin(angle*.67)*.53)*drift;
          strength = smoothstep(.0,.10,age)*(1.0-smoothstep(.55,1.7,age))*(.79+.49*radiant);
          sizeScale = 1.04 + drift*.99;
        }
        float wink = .76+.24*sin(uTime*(3.1+size*5.6)+seed*263.0);
        strength *= mix(wink,.72,uCalm)*(1.0-uCalm*.66);
        tone = mix(tone,vec3(.79,.56,1.),smoothstep(.55,1.0,spread)*.51);
        vec4 mv = modelViewMatrix*vec4(pos,1.0);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = clamp((.032+.068*size)*uViewport*projectionMatrix[1][1]*.5*sizeScale/max(.5,-mv.z),1.0,68.0);
        vTone = tone;
        vGlimmer = vec3(max(0.0,strength),size,seed*tau+uTime*.54);
      }
    `, /* glsl */ `
      varying vec3 vTone;
      varying vec3 vGlimmer;
      void main() {
        vec2 p = gl_PointCoord*2.0-1.0;
        float r = length(p);
        float glint = exp(-10.4*dot(p,p));
        float alpha = glint*.73+exp(-4.8*r*r)*.21;
        if (vGlimmer.y > .82) {
          vec2 a = abs(p);
          alpha = max(alpha,exp(-23.0*min(a.x,a.y))*(1.0-smoothstep(.23,.93,r)));
        } else if (vGlimmer.y > .61) {
          p = mat2(cos(vGlimmer.z),-sin(vGlimmer.z),sin(vGlimmer.z),cos(vGlimmer.z))*p;
          alpha = max(alpha,.74*(1.0-smoothstep(.35,.56,abs(p.x)*.64+abs(p.y))));
        }
        alpha *= vGlimmer.x;
        if(alpha < .014) discard;
        gl_FragColor = vec4(mix(vTone,vTone*.60+vec3(.62,.61,.56),glint),min(alpha,.92));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `, true));
    this.motes.name = 'CollectorSocketSparks';
    this.motes.renderOrder = 18;
    this.motes.frustumCulled = false;

    this.jewel = new THREE.Mesh(new THREE.PlaneGeometry(1.63,1.63),this.material(/* glsl */ `
      varying vec2 vSeal;
      void main() {
        vSeal=uv*2.0-1.0;
        vec4 view=modelViewMatrix*vec4(0.0,0.0,0.0,1.0);
        gl_Position=projectionMatrix*(view+vec4(position.xy,0.0,0.0));
      }
    `, /* glsl */ `
      uniform float uTime,uCalm;
      varying vec2 vSeal;
      void main() {
        vec2 uv=vSeal;
        float r=length(uv);
        float theta=atan(uv.y,uv.x+.00001);
        float phase=smoothstep(1.53,2.20,uTime)*(1.0-smoothstep(2.67,3.74,uTime));
        float release=smoothstep(2.49,2.67,uTime)*(1.0-smoothstep(2.81,3.53,uTime));
        vec3 side=vec3(.72,.43,1.0);
        vec3 honey=vec3(1.0,.68,.28);
        vec3 tint=mix(honey,side,.48+.48*cos(theta*3.0-uTime*1.2));
        float radius=.37+.11*cos(theta*3.0 + uTime*2.9);
        float lobes=1.0-smoothstep(.012,.046,abs(r-radius));
        float rays=exp(-20.0*min(abs(uv.x),abs(uv.y)))*(1.0-smoothstep(.05,.88,r));
        vec2 turn=mat2(.707,.707,-.707,.707)*uv;
        rays+=.36*exp(-25.0*min(abs(turn.x),abs(turn.y)))*(1.0-smoothstep(.04,.71,r));
        float heart=exp(-36.0*r*r);
        float mist=exp(-5.0*r*r)*(1.0-smoothstep(.45,.99,r));
        gl_FragColor=vec4(tint*1.34+heart*.55,(.41*phase*lobes+.90*release*rays+.48*phase*heart+.44*(release+phase*.3)*mist)*(1.0-uCalm*.73));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,true));
    this.jewel.position.set(0,.23,.43);
    this.jewel.renderOrder = 16;
    this.group.add(this.jewel,this.strands,this.motes);
    this.group.visible = false;
  }

  setWorkshopAnchor(anchor: readonly [number, number, number]): void {
    this.group.position.set(...anchor);
    this.uniforms.uSockets.value[0].set(-3.86,1.64,-.04).sub(this.group.position);
    this.uniforms.uSockets.value[1].set(0,2.33,.36).sub(this.group.position);
    this.uniforms.uSockets.value[2].set(3.02,1.01,1.12).sub(this.group.position);
  }

  evaluate(t: number, density: number, calm: boolean, viewport: number): void {
    const amount = calm ? .58 : 1;
    this.group.visible = t > -.61 && t < BLOSSOM_END;
    const hold = 1 - smoothstep(t,1.40,2.44);
    const illuminate = (start: number, peak: number) =>
      smoothstep(t,start,peak) * (hold+.15*(1-smoothstep(t,2.14,3.55))) * amount;
    const impact = smoothstep(t,2.47,2.71)*(1-smoothstep(t,2.84,3.79))*amount;
    this.light.core = illuminate(-.52,.12);
    this.light.cafe = illuminate(-.38,.30);
    this.light.sorter = illuminate(-.18,.50);
    this.light.horizon = (smoothstep(t,-.53,.32)*(1-smoothstep(t,2.63,4.34))*amount + impact*.41) * .79;
    this.light.sides = Math.max(this.light.cafe,this.light.sorter)*.50+impact*.42;
    this.light.well = smoothstep(t,.49,2.43)*(1-smoothstep(t,2.83,4.14))*amount*.63+impact*.47;
    if (!this.group.visible) return;
    this.uniforms.uTime.value = t;
    this.uniforms.uCalm.value = calm ? 1 : 0;
    this.uniforms.uViewport.value = viewport;
    const count = Math.round(2 + 3*Math.max(0,Math.min(density,1)));
    this.strands.geometry.setDrawRange(0,count*6*SAMPLES*6);
    this.motes.geometry.setDrawRange(0,Math.round(SPARKS_PER_LANE*(.35+.65*density))*3);
    this.jewel.visible = t > 1.5 && t < 3.75;
  }

  dispose(): void {
    for (const object of [this.strands,this.motes,this.jewel]) {
      object.geometry.dispose();
      object.material.dispose();
    }
  }

  private geometry(data: number[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('aPath',new THREE.Float32BufferAttribute(data,4));
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(data.length/4*3),3));
    return geometry;
  }

  private material(vertexShader: string, fragmentShader: string, additive: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader,fragmentShader,uniforms:this.uniforms,transparent:true,depthWrite:false,
      side:THREE.DoubleSide,forceSinglePass:true,
      blending:additive?THREE.AdditiveBlending:THREE.NormalBlending
    });
  }
}
