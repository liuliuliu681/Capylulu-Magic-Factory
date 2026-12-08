import * as THREE from 'three';

export type WorkshopSurpriseId = 'lulu' | 'core' | 'fruit' | 'bell' | 'sorter' | 'icecream' | 'shop' | 'garland' | 'moon';
export interface WorkshopSurpriseHit {
  id: WorkshopSurpriseId;
  label: string;
}

interface SurpriseOptions {
  nightOnly?: boolean;
  appears?: () => boolean;
  onPlay?: () => void;
}

interface SurpriseTarget extends WorkshopSurpriseHit {
  anchor: THREE.Object3D;
  local: THREE.Vector3;
  radius: number;
  options: SurpriseOptions;
  lastPlayed: number;
}

const DOT = 0;
const STAR = 1;
const GEM = 2;
const HEART = 3;
const BUBBLE = 4;
const NOTE = 5;
const PINWHEEL = 6;
const STREAK = 7;
const POOL = 3;
const POINTS = 22;
const { smoothstep } = THREE.MathUtils;

function profile(colors: [string, string, string], shapes: number[], scale: number, life: number) {
  return { colors: colors.map((color) => new THREE.Color(color)), shapes, scale, life };
}

const PROFILES: Record<WorkshopSurpriseId, ReturnType<typeof profile>> = {
  lulu: profile(['#ff83a9','#ffb486','#ffe38d'], [HEART,DOT,STAR,HEART], 1, 1.24),
  core: profile(['#ffcc54','#fff1b1','#92d5ff'], [STAR,GEM,DOT,STAR], 1, 1.21),
  fruit: profile(['#ffb837','#ffc789','#c5e18b'], [DOT,PINWHEEL,GEM,DOT], 1, 1.10),
  bell: profile(['#ffe287','#ffb2cf','#e3baff'], [NOTE,STAR,NOTE,DOT], 1, 1.28),
  sorter: profile(['#95f8d7','#ffe08d','#f9995a'], [PINWHEEL,STREAK,DOT,GEM], .93, 1.10),
  icecream: profile(['#ffe4bd','#ffa0d8','#8fe9ff'], [BUBBLE,STAR,BUBBLE,DOT], .91, 1.33),
  shop: profile(['#ffd08a','#fff4ab','#f4a78f'], [DOT,DOT,STAR,HEART], .81, 1.35),
  garland: profile(['#ffce6e','#ffeab9','#ffbdd4'], [STAR,DOT,STAR,GEM], 1, 1.36),
  moon: profile(['#c7cbff','#91daff','#ffeb9f'], [STREAK,STAR,GEM,STREAK], 4.4, 1.90)
};

type Burst = {
  id: WorkshopSurpriseId;
  position: THREE.Vector3;
  active: boolean;
  age: number;
  calm: boolean;
  dim: boolean;
};

/** A shared world-space point batch for idle-only workshop interactions. */
export class WorkshopSurprises {
  readonly root = new THREE.Group();
  private readonly targets = new Map<WorkshopSurpriseId, SurpriseTarget>();
  private readonly hitSphere = new THREE.Sphere();
  private readonly hitPoint = new THREE.Vector3();
  private readonly bursts: Burst[] = Array.from({ length: POOL }, () => ({
    id: 'lulu', position: new THREE.Vector3(), active: false, age: 0, calm: false, dim: false
  }));
  private readonly geometry = new THREE.BufferGeometry();
  private readonly position = new THREE.BufferAttribute(new Float32Array(POOL * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly tint = new THREE.BufferAttribute(new Float32Array(POOL * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly pose = new THREE.BufferAttribute(new Float32Array(POOL * POINTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lastStart = -Infinity;
  private night = 0;

  constructor() {
    this.root.name = 'WorkshopSurprises';
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('aTint', this.tint);
    this.geometry.setAttribute('aPose', this.pose);
    const material = new THREE.ShaderMaterial({
      uniforms: { uViewport: { value: 800 } },
      vertexShader: /* glsl */ `
        uniform float uViewport;
        attribute vec3 aTint;
        attribute vec4 aPose;
        varying vec3 vTint;
        varying vec3 vPose;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aPose.x * uViewport * projectionMatrix[1][1] * .5 / max(.1,-mv.z), 1.0, 52.0);
          vTint = aTint;
          vPose = aPose.yzw;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vTint;
        varying vec3 vPose;
        void main() {
          if (vPose.x < .006) discard;
          vec2 p = vec2(gl_PointCoord.x,1.0-gl_PointCoord.y) * 2.0 - 1.0;
          float s = sin(vPose.z), c = cos(vPose.z);
          p = mat2(c,s,-s,c) * p;
          float r = length(p), sprite = vPose.y;
          float halo = exp(-5.4*r*r);
          float shape = exp(-14.0*r*r);
          if (sprite > 6.5) {
            shape = exp(-abs(p.y)*16.0) * smoothstep(-.91,.52,p.x) * (1.0-smoothstep(.55,.92,p.x));
          } else if (sprite > 5.5) {
            float sweep = atan(p.y,p.x + .0001);
            float radius = .36 + cos(4.0*sweep + r*5.5)*.25;
            shape = 1.0 - smoothstep(radius*.87, radius+.06, r);
          } else if (sprite > 4.5) {
            float round = 1.0-smoothstep(.20,.30,length((p-vec2(-.26,-.35))*vec2(.9,1.15)));
            float stem = (1.0-smoothstep(.048,.10,abs(p.x+.07))) * smoothstep(-.46,-.31,p.y) * (1.0-smoothstep(.52,.59,p.y));
            float flag = (1.0-smoothstep(.024,.095,abs(p.y - .52 + p.x*.66))) * smoothstep(-.19,-.01,p.x) * (1.0-smoothstep(.31,.49,p.x));
            shape = max(round,max(stem,flag));
          } else if (sprite > 3.5) {
            shape = exp(-abs(r-.58)*19.0)*.62 + exp(-length(p-vec2(-.22,.37))*19.0)*.86;
            halo *= .37;
          } else if (sprite > 2.5) {
            float lobe = length(vec2(abs(p.x)-.29,p.y-.19));
            float tail = abs(p.x) + abs(p.y+.03)*.78;
            shape = max(1.0-smoothstep(.30,.36,lobe),(1.0-smoothstep(.43,.50,tail))*(1.0-smoothstep(.05,.18,p.y)));
          } else if (sprite > 1.5) {
            shape = 1.0-smoothstep(.47,.55,abs(p.x)*1.16+abs(p.y)*.71);
          } else if (sprite > .5) {
            shape = exp(-24.0*min(abs(p.x),abs(p.y)))*(1.0-smoothstep(.12,.92,r));
          }
          float alpha = min(.86,vPose.x*(shape*.81+halo*.18));
          gl_FragColor = vec4(mix(vTint,vec3(1.0,.92,.71),pow(max(0.0,shape),2.0)*.31)*1.18,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.points = new THREE.Points(this.geometry,material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 13;
    this.root.add(this.points);
    this.root.visible = false;
  }

  register(id: WorkshopSurpriseId, label: string, anchor: THREE.Object3D, local: THREE.Vector3, radius: number, options: SurpriseOptions = {}): void {
    this.targets.set(id,{ id, label, anchor, local: local.clone(), radius, options, lastPlayed: -Infinity });
  }

  pick(ray: THREE.Ray, night: number): WorkshopSurpriseHit | undefined {
    this.night = night;
    let nearest: SurpriseTarget | undefined;
    let distance = Infinity;
    for (const target of this.targets.values()) {
      if (target.options.nightOnly && night < .73 || target.options.appears?.() === false) continue;
      target.anchor.localToWorld(this.hitSphere.center.copy(target.local));
      this.hitSphere.radius = target.radius;
      if (!ray.intersectSphere(this.hitSphere,this.hitPoint)) continue;
      const travel = this.hitPoint.distanceToSquared(ray.origin);
      if (travel < distance) {
        distance = travel;
        nearest = target;
      }
    }
    return nearest && { id: nearest.id, label: nearest.label };
  }

  play(id: WorkshopSurpriseId, reduceMotion: boolean, reduceFlash: boolean): boolean {
    const target = this.targets.get(id);
    const now = performance.now();
    if (!target || now - target.lastPlayed < 1250 || now - this.lastStart < 390 ||
        target.options.nightOnly && this.night < .73 || target.options.appears?.() === false) return false;
    const burst = this.bursts.find((candidate) => !candidate.active);
    if (!burst) return false;
    target.lastPlayed = this.lastStart = now;
    target.anchor.localToWorld(burst.position.copy(target.local));
    burst.id = id;
    burst.age = 0;
    burst.active = true;
    burst.calm = reduceMotion;
    burst.dim = reduceFlash;
    target.options.onPlay?.();
    return true;
  }

  update(dt: number, elapsed: number, viewportHeight: number): void {
    if (!this.bursts.some((burst) => burst.active)) {
      this.root.visible = false;
      return;
    }
    let alive = false;
    this.points.material.uniforms.uViewport.value = Math.max(1,viewportHeight);
    for (let slot = 0; slot < POOL; slot++) {
      const burst = this.bursts[slot];
      const spec = PROFILES[burst.id];
      if (burst.active) {
        burst.age += Math.max(0,dt);
        burst.active = burst.age < spec.life;
        alive ||= burst.active;
      }
      const motion = burst.calm ? .22 : 1;
      for (let i = 0; i < POINTS; i++) {
        const next = slot * POINTS + i;
        if (!burst.active || burst.calm && i >= 8) {
          this.pose.setY(next,0);
          continue;
        }
        const random = (i * .61803399) % 1;
        const a = i * 2.399963;
        const t = Math.max(0,(burst.age - random*.23)/spec.life);
        const lift = 1 - (1 - t)*(1 - t);
        const spin = a + t*.44;
        const reach = (.13+(.34+random*.43)*lift)*motion;
        let x = Math.cos(spin)*reach;
        let y = (.15 + .92*lift)*(.55 + random*.50)*motion + Math.sin(spin)*reach*.60;
        let z = Math.sin(spin)*reach*.65;
        let turn = (random-.5)*motion*.64;
        if (burst.id === 'core') {
          const orbit = a + t*3.3*motion;
          x = Math.cos(orbit)*reach*1.55;
          y = Math.sin(orbit)*reach*1.25 + lift*.37;
          z = Math.cos(a)*reach*.48 + .27;
          turn = orbit;
        } else if (burst.id === 'fruit') {
          y = (.14 + Math.abs(Math.sin(t*3.4))*(.60+random*.35) - t*.30)*motion;
          turn += t*2.5*motion;
        } else if (burst.id === 'bell') {
          x += (.22+t*.68)*motion;
          y += Math.sin(a)*t*.38*motion;
          turn = -.19 + turn;
        } else if (burst.id === 'sorter') {
          x = (.11+t*1.14+random*.32)*motion;
          y = (.14+Math.abs(Math.sin(t*7.5+a))*(.14+.26*lift))*motion;
          turn += t*3.6*motion;
        } else if (burst.id === 'icecream' || burst.id === 'shop') {
          x *= .52;
          y *= 1.27;
          x += Math.sin(t*4.3+a)*t*.22*motion;
        } else if (burst.id === 'garland') {
          x = (a % 6.28 / 6.28 - .50)*(.44 + 2.7*lift)*motion;
          y = (.14 + Math.cos(x*1.7)*.30 - t*.38)*motion;
        } else if (burst.id === 'moon') {
          x = (1.30 - lift*3.7)*motion + x*1.7;
          y = (1.05-lift*1.84)*motion + y*.59;
          z *= 2.9;
          turn = -.39;
        }
        const color = spec.colors[i % spec.colors.length];
        const wink = burst.dim || burst.calm ? .81 : .83 + .17*Math.sin(elapsed*8+random*42);
        const alpha = smoothstep(t,0,.10)*(1-smoothstep(t,.40,.95))*wink*(burst.dim ? .48 : .94);
        this.position.setXYZ(next,burst.position.x+x,burst.position.y+y,burst.position.z+z);
        this.tint.setXYZ(next,color.r,color.g,color.b);
        this.pose.setXYZW(next,(.075+random*.13)*spec.scale*(1-t*.25),alpha,spec.shapes[i % spec.shapes.length],turn);
      }
    }
    this.position.needsUpdate = this.tint.needsUpdate = this.pose.needsUpdate = true;
    this.root.visible = alive;
  }

  clear(): void {
    for (const burst of this.bursts) burst.active = false;
    this.root.visible = false;
  }

  dispose(): void {
    this.clear();
    this.targets.clear();
    this.root.removeFromParent();
    this.geometry.dispose();
    this.points.material.dispose();
  }
}
