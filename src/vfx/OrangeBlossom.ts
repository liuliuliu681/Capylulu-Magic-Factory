import * as THREE from 'three';
import { BloomRibbons, type BlossomLight } from './BloomRibbons';

const TAU = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
export const BLOSSOM_END = 4.5;
export const BLOSSOM_BEATS = { compression: 1.5, latch: 2.0, open: 2.55 };

type Strand = {
  angle: number; radius: number; height: number; bend: number;
  delay: number; speed: number; twinkle: number; color: THREE.Color;
};

const pointFragment = /* glsl */ `
varying vec3 tint;
varying float shine;
varying float aspect;
varying float vPetal;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p = mat2(0.9397, 0.342, -0.342, 0.9397) * p;
  float r = dot(p,p);
  float core = exp(-r * 17.0);
  vec2 v = abs(p);
  float rays = exp(-min(v.x,v.y)*23.0) * (1.0-smoothstep(0.0,1.0,max(v.x,v.y)));
  float a = shine * (core + rays*aspect + exp(-r*5.0)*0.25);
  if (vPetal > 0.5) {
    float body = abs(p.y + p.x*p.x*0.31);
    float profile = sqrt(max(0.0, 1.0 - abs(p.x))) * (0.31 - p.x * 0.14);
    a = shine * (1.0 - smoothstep(profile * 0.72, profile + 0.05, body)) * (1.0 - smoothstep(0.64,0.96,abs(p.x)));
    core = clamp(0.54 - p.y * 1.5, 0.0, 1.0);
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(tint, vec3(1.0,0.91,0.63),core)*1.22, min(a,0.97));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The shared release effect. Every particle and trail is a pure function of time. */
export class OrangeBlossom {
  readonly group = new THREE.Group();
  readonly stageLight: BlossomLight = { well: 0, sides: 0, horizon: 0 };
  private readonly ribbons = new BloomRibbons();
  private readonly strands: Strand[] = [];
  private readonly ticks = 20;
  private readonly dustCount = 176;
  private readonly pathCount = 52;
  private readonly paths = new THREE.BufferGeometry();
  private readonly dust = new THREE.BufferGeometry();
  private readonly tint = new THREE.Color();
  private readonly point = new THREE.Vector3();
  private readonly pathMaterial: THREE.ShaderMaterial;
  private readonly dustMaterial: THREE.ShaderMaterial;
  private readonly gleam = new THREE.BufferGeometry();
  private readonly gleamMaterial: THREE.ShaderMaterial;

  constructor() {
    let seed = 3741;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    const colors = ['#ffc254','#ffde87','#fff1b9','#f5ae93','#e2b1ce','#98d6cf'];
    for (let i = 0; i < this.dustCount; i++) {
      const petal = i % 5;
      const fan = random() - 0.5;
      this.strands.push({
        angle: TAU * petal / 5 + fan * 0.83 + 0.24, radius: 0.57 + random()*1.05,
        height: 0.60 + random()*1.12, bend: fan * 1.18, delay: random()*0.27,
        speed: 0.68 + random()*0.62, twinkle: random()*TAU,
        color: new THREE.Color(colors[Math.floor(random()*colors.length)])
      });
    }

    const alloc = (geo: THREE.BufferGeometry, n: number) => {
      for (const [attr, dim] of [['position',3],['color',3],['strength',1]] as const) {
        geo.setAttribute(attr,new THREE.BufferAttribute(new Float32Array(n*dim),dim).setUsage(THREE.DynamicDrawUsage));
      }
    };
    alloc(this.paths,this.pathCount*this.ticks*2);
    alloc(this.dust,this.dustCount);
    const shapes = new Float32Array(this.dustCount);
    for (let i = 0; i < shapes.length; i++) shapes[i] = i % 11 === 0 ? 1.1 : i % 7 === 0 ? 0.91 : i % 3 === 0 ? 0.50 : 0.06;
    this.dust.setAttribute('aShape', new THREE.BufferAttribute(shapes, 1));
    this.gleam.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      0, 0, 0.04, 0, 0.86, 0.04, -2.54, 0.18, -2.06, 2.76, 0.48, -2.14, 0, 0.82, 0
    ]), 3).setUsage(THREE.DynamicDrawUsage));
    this.gleam.setAttribute('aAmount', new THREE.BufferAttribute(new Float32Array(10), 2).setUsage(THREE.DynamicDrawUsage));
    this.gleamMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 150 } },
      vertexShader: /* glsl */ `
        uniform float uScale;
        attribute vec2 aAmount;
        varying vec2 vAmount;
        void main() {
          vAmount = aAmount;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(uScale * aAmount.y / max(0.4, -mv.z), 1.0, 123.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAmount;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = dot(p, p);
          float crossShape = exp(-min(abs(p.x), abs(p.y)) * 29.0) * exp(-r * 5.5);
          float glow = exp(-r * 6.8) * 0.23;
          float heart = exp(-r * 56.0) * 0.7;
          float alpha = (crossShape * 0.59 + glow + heart) * vAmount.x * (1.0 - smoothstep(0.74, 1.0, r));
          if(alpha < 0.008) discard;
          gl_FragColor = vec4(vec3(1.92, 1.02, 0.27) + vec3(0.75, 0.93, 0.61) * heart, min(0.92, alpha));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const indices: number[] = [];
    for (let n=0; n<this.pathCount; n++) {
      for (let j=0; j<this.ticks-1; j++) {
        const k=(n*this.ticks+j)*2;
        indices.push(k,k+1,k+2,k+1,k+3,k+2);
      }
    }
    this.paths.setIndex(indices);
    this.pathMaterial = new THREE.ShaderMaterial({
      vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
      vertexShader:`attribute float strength; varying vec3 tint; varying float shine;
        void main(){tint=color;shine=strength;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`varying vec3 tint; varying float shine;
        void main(){if(shine<0.01)discard; gl_FragColor=vec4(tint*1.3,shine);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`
    });
    this.dustMaterial = new THREE.ShaderMaterial({
      vertexColors:true,transparent:true,depthWrite:false,
      uniforms:{uScale:{value:150}, uOpen:{value:0}},
      vertexShader:`attribute float strength; attribute float aShape;
        varying vec3 tint; varying float shine; varying float aspect; varying float vPetal;
        uniform float uScale; uniform float uOpen;
        void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);shine=strength;tint=color;aspect=aShape;
        vPetal = step(1.0, aShape) * uOpen;
        gl_PointSize=clamp((0.035+aShape*0.104+0.13*strength+vPetal*0.056)*uScale/max(0.3,-mv.z),1.0,30.0);
        gl_Position=projectionMatrix*mv;}`,
      fragmentShader:pointFragment
    });
    const trails=new THREE.Mesh(this.paths,this.pathMaterial);
    const stars=new THREE.Points(this.dust,this.dustMaterial);
    const gleams=new THREE.Points(this.gleam,this.gleamMaterial);
    const viewport=new THREE.Vector2();
    stars.onBeforeRender=gleams.onBeforeRender=(renderer)=>{
      renderer.getDrawingBufferSize(viewport);
      this.dustMaterial.uniforms.uScale.value=viewport.y*0.9;
      this.gleamMaterial.uniforms.uScale.value=viewport.y*0.9;
    };
    trails.frustumCulled=stars.frustumCulled=gleams.frustumCulled=false;
    trails.renderOrder=14; stars.renderOrder=16; gleams.renderOrder=17;
    this.group.add(this.ribbons.mesh,trails,stars,gleams);
    this.group.name='OrangeBlossom';
    this.group.visible=false;
  }

  private position(s: Strand, time: number, aerial: boolean, lane: number) {
    if(time < BLOSSOM_BEATS.open+s.delay) {
      // Nectar follows shallow inward spirals, then compresses into the lid seam.
      const u = smooth(time,0,BLOSSOM_BEATS.compression);
      const pinch = smooth(time,BLOSSOM_BEATS.compression,BLOSSOM_BEATS.open);
      const a=s.angle + (1-u)*2.05 + time*s.speed*0.42;
      const radius=(0.22 + (1-u)*s.radius + Math.sin(u*Math.PI)*0.28)*(1-pinch*0.9);
      this.point.set(
        Math.cos(a) * radius + lane * (1-u) * 1.5,
        (1 - u) * (aerial ? 1.61 : s.height * 0.32) + Math.sin(u * Math.PI) * 0.42,
        Math.sin(a) * radius + (1 - u) * (aerial ? -2.64 : -0.78 - Math.abs(lane) * 0.58)
      );
    } else {
      // Open in five irregular fans. Light climbs each petal, drifts outward, then settles.
      const age=time-BLOSSOM_BEATS.open-s.delay;
      const u=Math.min(1.35,age*s.speed*0.93);
      const rise=1-Math.exp(-3.5*u);
      const a=s.angle + s.bend*rise + 0.33*Math.sin(u*3+s.twinkle)*u;
      const radial=s.radius*rise;
      this.point.set(radial*Math.cos(a) + lane * 0.89 * rise,s.height*rise - 0.64*u*u,radial*Math.sin(a));
    }
  }

  evaluate(time:number, density=1, tintMix=0, reduced=false, countDraw: 1 | 3 = 1) {
    const triple = countDraw === 3;
    const age = Math.max(0, time - BLOSSOM_BEATS.open);
    const charging = smooth(time, 0.08, BLOSSOM_BEATS.compression);
    const opening = smooth(time, BLOSSOM_BEATS.open - 0.01, BLOSSOM_BEATS.open + 0.08);
    const launch = opening * (1 - smooth(age, 0.12, 1.35));
    const cooling = smooth(time, 3.37, BLOSSOM_END);
    this.stageLight.well = (0.32 * charging + launch * (triple ? 1.03 : 0.87)) * (1 - cooling);
    this.stageLight.sides = (triple ? 0.57 * charging + 0.78 * launch : 0.16 * charging + 0.19 * launch) * (1 - cooling);
    this.stageLight.horizon = (0.4 * charging + launch * (triple ? 0.61 : 0.31)) * (1 - cooling);
    this.group.visible=time>0 && time<BLOSSOM_END;
    if(!this.group.visible)return;
    this.ribbons.evaluate(time, density, tintMix, reduced, triple, BLOSSOM_BEATS.compression, BLOSSOM_BEATS.open);
    this.dustMaterial.uniforms.uOpen.value = age > 0.08 ? 1 : 0;
    const glare = this.gleam.getAttribute('aAmount');
    const gleamPosition = this.gleam.getAttribute('position');
    const seam = charging * (1 - smooth(age, 0, 0.35));
    glare.setXY(0, 0.23 * charging + (0.57 * seam + 0.92 * launch), 0.18 + 0.46 * charging);
    glare.setXY(1, launch * 0.72, 0.79 + launch * 0.46);
    glare.setXY(2, triple ? this.stageLight.sides * 0.34 : 0, 0.59);
    glare.setXY(3, triple ? this.stageLight.sides * 0.41 : 0, 0.66);
    glare.setXY(4, triple ? 0.38 * launch : 0.21 * launch, 0.61);
    gleamPosition.setY(1, 0.26 + age * 1.17);
    gleamPosition.setY(4, 0.18 + age * 0.8);
    gleamPosition.setX(4, (triple ? 1.45 : 0.61) * smooth(age, 0, 0.65));
    glare.needsUpdate = gleamPosition.needsUpdate = true;
    const tailFade=1-smooth(time,3.65,BLOSSOM_END);
    const onset=smooth(time,0,0.46);
    const count=Math.min(this.dustCount,Math.round(this.dustCount*Math.max(0,density)*(reduced?0.54:1)));
    const paths=Math.min(this.pathCount,Math.round(this.pathCount*Math.max(0,density)*(reduced?0.60:1)));
    this.dust.setDrawRange(0,count);
    this.paths.setDrawRange(0,paths*(this.ticks-1)*6);
    const dots=this.dust.attributes;
    const strip=this.paths.attributes;
    for(let i=0;i<Math.max(count,paths);i++){
      const s=this.strands[i];
      const starTime=time < BLOSSOM_BEATS.compression ? Math.max(0,time - (i%8)*0.033) : time;
      const release=starTime-BLOSSOM_BEATS.open-s.delay;
      const strength=onset*tailFade*(0.51+0.49*Math.pow(0.5+0.5*Math.sin(time*6.8+s.twinkle),2))*
        (release<0 ? 1-0.78*smooth(time,1.58,2.2) : 0.95);
      this.tint.copy(s.color);
      if(tintMix>0)this.tint.offsetHSL(tintMix*0.19,0,0);
      this.position(s,starTime,i%3===0,triple ? (i%3)-1 : 0);
      dots.position.setXYZ(i,this.point.x,this.point.y,this.point.z);
      dots.color.setXYZ(i,this.tint.r,this.tint.g,this.tint.b);
      dots.strength.setX(i,strength);
      if(i>=paths)continue;
      for(let j=0;j<this.ticks;j++){
        const u=j/(this.ticks-1);
        const age=release>=0 ? Math.min(release,0.30+s.delay*1.3) : 0.25+s.delay;
        const sample=Math.max(0,starTime-(1-u)*age);
        this.position(s,sample,i%3===0,triple ? (i%3)-1 : 0);
        const width=(0.001+0.012*Math.sin(Math.PI*u))*Math.min(1,0.3+strength);
        const k=(i*this.ticks+j)*2;
        for(let side=0;side<2;side++){
          strip.position.setXYZ(k+side,this.point.x,this.point.y+(side*2-1)*width,this.point.z);
          strip.color.setXYZ(k+side,this.tint.r,this.tint.g,this.tint.b);
          strip.strength.setX(k+side,onset*tailFade*Math.pow(u,1.15)*(release>=0?0.88:0.54));
        }
      }
    }
    for (const attributes of [strip, dots]) {
      attributes.position.needsUpdate = attributes.color.needsUpdate = attributes.strength.needsUpdate = true;
    }
  }

  dispose(){
    this.paths.dispose();this.dust.dispose();this.pathMaterial.dispose();this.dustMaterial.dispose();
    this.gleam.dispose();this.gleamMaterial.dispose();this.ribbons.dispose();
  }
}
