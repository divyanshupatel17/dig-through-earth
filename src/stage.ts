import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Group,
  HalfFloatType, HemisphereLight, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, MeshStandardMaterial, NormalBlending, PerspectiveCamera,
  PlaneGeometry, PointLight, Points, Quaternion, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, TorusGeometry, Uniform, Vector2, Vector3, WebGLRenderer, CircleGeometry,
} from 'three';
import { BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { toVec, type Point } from './geo';
import { get } from './net';
import * as S from './shaders';
import { CALM, FULL, clamp, drillY, ease, span, type Beats } from './timeline';

const OPEN = 1.08; // how far each side of the cut swings open, in radians
const HOT = new Color(1, 0.36, 0.1), ICE = new Color(0.75, 0.9, 1);
const V = (p: Point) => new Vector3(...toVec(p));
const Y = new Vector3(0, 1, 0);
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Pose = { dir: Vector3; up: Vector3; target: Vector3; dist: number; roll: number; x: number; y: number };
const pose = (): Pose => ({ dir: new Vector3(0, 0, 1), up: Y.clone(), target: new Vector3(), dist: 6, roll: 0, x: 0, y: 0 });
const slerp = (out: Vector3, a: Vector3, b: Vector3, t: number) => {
  let angle = a.angleTo(b);
  if (angle < 1e-4) return out.copy(b);
  let to = b;
  if (angle > 3.1) { to = b.clone().addScaledVector(Y, 0.1).normalize(); angle = a.angleTo(to); }
  const s = Math.sin(angle), x = Math.sin((1 - t) * angle) / s, y = Math.sin(t * angle) / s;
  return out.set(a.x * x + to.x * y, a.y * x + to.y * y, a.z * x + to.z * y).normalize();
};
const mix = (out: Pose, a: Pose, b: Pose, t: number) => {
  slerp(out.dir, a.dir, b.dir, t); out.up.lerpVectors(a.up, b.up, t).normalize(); out.target.lerpVectors(a.target, b.target, t);
  out.dist = Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t)); out.roll = lerp(a.roll, b.roll, t); out.x = lerp(a.x, b.x, t); out.y = lerp(a.y, b.y, t);
};

class Shimmer extends Effect {
  constructor() {
    super('Shimmer', /* glsl */ `uniform float k; uniform float clock;
      void mainUv(inout vec2 uv){ uv.x+=sin(uv.y*64.+clock*9.)*sin(uv.y*23.-clock*5.)*.0007*k; uv.y+=sin(uv.x*48.+clock*7.)*.0005*k; }`,
      { blendFunction: BlendFunction.NORMAL, attributes: EffectAttribute.NONE, uniforms: new Map<string, Uniform>([['k', new Uniform(0)], ['clock', new Uniform(0)]]) });
  }
}

/** Particle pool simulated on the CPU; a few hundred points is nothing even for a cheap phone. */
class Dust {
  points: Points; private n: number; private i = 0;
  private pos; private col; private size; private vel; private life; private age; private base; private grav; private drag; live = 0;
  constructor(n: number, hard: number, add: boolean, scale: Uniform) {
    this.n = n; const f = (k: number) => new Float32Array(n * k);
    this.pos = f(3); this.col = f(4); this.size = f(1); this.vel = f(3); this.life = f(1); this.age = f(1).fill(9); this.base = f(1); this.grav = f(1); this.drag = f(1);
    const g = new BufferGeometry();
    for (const [k, a, s] of [['position', this.pos, 3], ['aColor', this.col, 4], ['aSize', this.size, 1]] as const) g.setAttribute(k, new BufferAttribute(a, s).setUsage(DynamicDrawUsage));
    this.points = new Points(g, new ShaderMaterial({ vertexShader: S.pointVert, fragmentShader: S.pointFrag, uniforms: { uScale: scale, uHard: { value: hard } }, transparent: true, depthWrite: false, blending: add ? AdditiveBlending : NormalBlending }));
    this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  emit(p: Vector3, v: Vector3, c: Color, a: number, size: number, life: number, grav = 0, drag = 0) {
    const i = (this.i = (this.i + 1) % this.n);
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3); this.col.set([c.r, c.g, c.b, a], i * 4);
    this.base[i] = a; this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.grav[i] = grav; this.drag[i] = drag;
  }
  /** Gravity pulls toward the planet's centre. */
  step(dt: number) {
    this.live = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] >= this.life[i]) { this.col[i * 4 + 3] = 0; continue; }
      this.live++; this.age[i] += dt; const o = i * 3, g = this.grav[i] * dt, l = Math.hypot(this.pos[o], this.pos[o + 1], this.pos[o + 2]) || 1, k = Math.exp(-this.drag[i] * dt);
      for (let j = 0; j < 3; j++) { this.vel[o + j] = (this.vel[o + j] - (this.pos[o + j] / l) * g) * k; this.pos[o + j] += this.vel[o + j] * dt; }
      const x = this.age[i] / this.life[i]; this.col[i * 4 + 3] = this.base[i] * (1 - x * x);
    }
    this.points.visible = this.live > 0;
    for (const k of ['position', 'aColor', 'aSize']) (this.points.geometry.attributes[k] as BufferAttribute).needsUpdate = true;
  }
  clear() { this.age.fill(9); this.life.fill(0); }
}

/** A glowing pin: dot, light beam and a pulse on the ground. */
class Pin {
  g = new Group(); private ring; private beam; private dot; power = 0; goal = 0;
  constructor(readonly color: Color) {
    const add = { transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide };
    this.ring = new Mesh(new PlaneGeometry(0.5, 0.5), new ShaderMaterial({ ...add, vertexShader: S.plainVert, fragmentShader: S.ringFrag, uniforms: { uT: { value: 0 }, uWaves: { value: 2 }, uColor: { value: color.clone().multiplyScalar(1.5) }, uAlpha: { value: 1 } } }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.016;
    const cyl = new CylinderGeometry(0.006, 0.009, 0.34, 8, 1, true); cyl.translate(0, 0.17, 0);
    this.beam = new Mesh(cyl, new ShaderMaterial({ ...add, vertexShader: S.plainVert, fragmentShader: S.beamFrag, uniforms: { uColor: { value: color.clone().multiplyScalar(1.7) }, uAlpha: { value: 1 } } }));
    this.dot = new Mesh(new SphereGeometry(0.02, 16, 12), new ShaderMaterial({ vertexShader: S.plainVert, fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor=vec4(c,1.); }', uniforms: { c: { value: color.clone().multiplyScalar(1.9) } } }));
    this.g.add(this.ring, this.beam, this.dot); this.g.visible = false;
  }
  at(v: Vector3) { this.g.position.copy(v); this.g.quaternion.setFromUnitVectors(Y, v); }
  step(dt: number, t: number) {
    this.power += (this.goal - this.power) * (1 - Math.exp(-9 * dt)); this.g.visible = this.power > 0.02;
    const k = Math.max(this.power, 0.001); this.dot.scale.setScalar(k * (1.25 + 0.2 * Math.sin(t * 4))); this.beam.scale.set(1, k, 1);
    this.ring.material.uniforms.uT.value = (t * 0.55) % 1.15; this.ring.material.uniforms.uAlpha.value = k * 0.8; this.beam.material.uniforms.uAlpha.value = k;
  }
}

function buildDrill() {
  const g = new Group(), steel = new MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.55, roughness: 0.34 }), dark = new MeshStandardMaterial({ color: 0x24262b, metalness: 0.5, roughness: 0.5 });
  const paint = new MeshStandardMaterial({ color: 0xff7a33, metalness: 0.25, roughness: 0.4, emissive: 0x3a1200 });
  // Spiral cutting head: a cone whose radius follows a helix.
  const cone = new ConeGeometry(0.03, 0.082, 48, 40, true), p = cone.attributes.position as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), turn = (a / (Math.PI * 2)) * 2 + y * 62, saw = turn - Math.floor(turn), k = 0.8 + 0.3 * saw;
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  cone.computeVertexNormals(); cone.rotateX(Math.PI); cone.translate(0, 0.041, 0);
  const head = new Mesh(cone, new MeshStandardMaterial({ color: 0xb4bcc6, metalness: 0.55, roughness: 0.34, emissive: 0xff5a08, emissiveIntensity: 0, side: DoubleSide }));
  const at = (m: Mesh, y: number) => { m.position.y = y; return m; };
  const body = new Group();
  body.add(at(new Mesh(new CylinderGeometry(0.026, 0.029, 0.014, 32), dark), 0.088), at(new Mesh(new CylinderGeometry(0.0235, 0.0235, 0.055, 32), paint), 0.122), at(new Mesh(new CylinderGeometry(0.0245, 0.0245, 0.007, 32), dark), 0.108), at(new Mesh(new CylinderGeometry(0.0245, 0.0245, 0.007, 32), dark), 0.137));
  const cap = new Mesh(new LatheGeometry([[0.0235, 0], [0.022, 0.008], [0.014, 0.016], [0, 0.019]].map(([x, y]) => new Vector2(x, y)), 32), steel); body.add(at(cap, 0.149));
  const ring = new Mesh(new TorusGeometry(0.007, 0.002, 8, 20), dark); body.add(at(ring, 0.172));
  for (let i = 0; i < 4; i++) { const f = new Mesh(new CylinderGeometry(0.0022, 0.0022, 0.03, 8), dark), a = (i * Math.PI) / 2 + 0.4; f.position.set(Math.cos(a) * 0.0245, 0.122, Math.sin(a) * 0.0245); body.add(f); }
  g.add(head, body); g.visible = false;
  return { g, head };
}

function noiseTexture() {
  // Tileable value noise. One texture read replaces a pile of per-pixel maths.
  const N = 256, d = new Uint8Array(N * N * 4), grid = (n: number) => Float32Array.from({ length: n * n }, Math.random);
  const oct = [[8, 0.5], [16, 0.28], [32, 0.15], [64, 0.07]].map(([n, a]) => ({ n, a, g: grid(n) }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const { n, a, g } of oct) {
      const fx = (x / N) * n, fy = (y / N) * n, ix = fx | 0, iy = fy | 0, sx = fx - ix, sy = fy - iy, u = sx * sx * (3 - 2 * sx), w = sy * sy * (3 - 2 * sy), jx = (ix + 1) % n, jy = (iy + 1) % n;
      v += a * lerp(lerp(g[iy * n + ix], g[iy * n + jx], u), lerp(g[jy * n + ix], g[jy * n + jx], u), w);
    }
    d.fill(clamp((v - 0.5) * 1.5 + 0.5) * 255, (y * N + x) * 4, (y * N + x) * 4 + 4);
  }
  const t = new DataTexture(d, N, N, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export type DigEvents = { tick(t: number, y: number, b: Beats): void; exit(): void; end(): void };

export class Stage {
  readonly camera = new PerspectiveCamera(34, 1, 0.02, 60);
  private renderer: WebGLRenderer; private scene = new Scene(); private composer: EffectComposer; private bloom: BloomEffect; private shimmer = new Shimmer();
  private u; private face; private earth; private clouds; private air; private faces: Mesh[] = []; private drill = buildDrill(); private tip = new PointLight(0xff8a3a, 0, 1.2, 1.5); private sunLight = new DirectionalLight(0xffffff, 2.6);
  private start = new Pin(HOT); private exit = new Pin(ICE); private sparks; private rocks; private shock: Mesh<PlaneGeometry, ShaderMaterial>; private shockT = 9;
  private cur = pose(); private from = pose(); private goal = pose(); private tmp = pose();
  private mode: 'idle' | 'dig' | 'done' = 'idle'; private t = 0; private clock = 0; private beats = FULL; private ev?: DigEvents; private exited = false; private water = true; private calm = false;
  private axis = new Vector3(0, 1, 0); private cut = new Vector3(0, 0, 1); private focus: Vector3 | null = null; private spin = 2.2; private tilt = 0.28; private push = 0;
  private w = 1; private h = 1; private ratio = 1; private slow = 0; private frames = 0; private shakeK = 0; private scale = new Uniform(1);
  /** Where the globe sits on the page, as fractions of the screen; the UI sets it for each view. */
  layout = { idle: { x: 0, y: 0, fit: 1 }, dig: { x: 0, y: 0, fit: 1 }, done: { x: 0, y: 0, fit: 1 } };

  constructor(readonly canvas: HTMLCanvasElement, private phone: boolean) {
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }));
    r.setClearColor(0x010101, 1); this.ratio = Math.min(devicePixelRatio, 2);
    const noise = noiseTexture(), blank = new DataTexture(new Uint8Array([6, 14, 32, 255]), 1, 1); blank.needsUpdate = true;
    const none = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); none.needsUpdate = true;
    const flat = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); flat.needsUpdate = true;
    const shared = { uSun: { value: new Vector3(1, 0, 0) }, uAxis: { value: this.axis }, uCut: { value: this.cut }, uOpen: { value: 0 }, uNoise: { value: noise }, uTime: { value: 0 } };
    this.u = { ...shared, uDay: { value: blank as Texture }, uSurface: { value: flat as Texture }, uSky: { value: none as Texture }, uDrift: { value: 0 }, uLights: { value: 1 }, uFade: { value: 1 } };
    const ball = new SphereGeometry(1, phone ? 128 : 192, phone ? 96 : 128);
    this.earth = new Mesh(ball, new ShaderMaterial({ vertexShader: S.earthVert, fragmentShader: S.earthFrag, uniforms: this.u }));
    this.clouds = new Mesh(ball, new ShaderMaterial({ vertexShader: S.earthVert, fragmentShader: S.cloudFrag, uniforms: this.u, transparent: true, depthWrite: false })); this.clouds.scale.setScalar(1.009); this.clouds.renderOrder = 1;
    this.air = new Mesh(new SphereGeometry(1.16, 96, 64), new ShaderMaterial({ vertexShader: S.earthVert, fragmentShader: S.airFrag, uniforms: this.u, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending }));
    this.face = { ...shared, uDrill: { value: 2 }, uHeat: { value: 0 } };
    for (const side of [1, -1]) {
      const m = new Mesh(new CircleGeometry(0.999, 96, -Math.PI / 2, Math.PI), new ShaderMaterial({ vertexShader: S.faceVert, fragmentShader: S.faceFrag, uniforms: { ...this.face, uSide: { value: side } }, side: DoubleSide }));
      m.frustumCulled = false; m.visible = false; this.faces.push(m);
    }
    this.sparks = new Dust(phone ? 420 : 700, 0, true, this.scale); this.rocks = new Dust(phone ? 380 : 620, 0.3, false, this.scale);
    this.shock = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: S.plainVert, fragmentShader: S.ringFrag, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: { value: 0 }, uWaves: { value: 4 }, uColor: { value: new Color(1, 1, 1) }, uAlpha: { value: 1 } } })); this.shock.visible = false; this.shock.renderOrder = 3;
    this.scene.add(this.stars(phone ? 1400 : 2600), this.air, this.earth, this.clouds, ...this.faces, this.drill.g, this.start.g, this.exit.g, this.sparks.points, this.rocks.points, this.shock, this.tip, this.sunLight, new HemisphereLight(0xffd2b0, 0x402018, 1.5));

    this.composer = new EffectComposer(r, { frameBufferType: HalfFloatType, multisampling: phone ? 0 : 4 });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.85, luminanceSmoothing: 0.35, intensity: 0.8, radius: 0.66 });
    const fx = new EffectPass(this.camera, this.shimmer, this.bloom, new VignetteEffect({ darkness: 0.42, offset: 0.28 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })); fx.dithering = true; this.composer.addPass(fx);
  }

  private stars(n: number) {
    const g = new BufferGeometry(), p = new Float32Array(n * 3), c = new Float32Array(n * 4), s = new Float32Array(n), v = new Vector3(), band = new Vector3(0.45, 0.8, 0.4).normalize();
    for (let i = 0; i < n; i++) {
      do v.set(rnd(1, -1), rnd(1, -1), rnd(1, -1)); while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize(); if (i % 2) v.addScaledVector(band, -v.dot(band) * rnd(1, 0.72)).normalize(); // half of them gather in a milky way
      const m = Math.random() ** 7, warm = Math.random(); v.multiplyScalar(30); p.set([v.x, v.y, v.z], i * 3);
      c.set([0.8 + warm * 0.25, 0.88, 1.15 - warm * 0.35, 0.16 + m * 1.1], i * 4); s[i] = 0.055 + m * 0.11;
    }
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('aColor', new BufferAttribute(c, 4)); g.setAttribute('aSize', new BufferAttribute(s, 1));
    const m = new Points(g, new ShaderMaterial({ vertexShader: S.pointVert, fragmentShader: S.pointFrag, uniforms: { uScale: this.scale, uHard: { value: 0 } }, transparent: true, depthWrite: false })); m.renderOrder = -1;
    return m;
  }

  /** Small file first, then sharper ones while nobody is digging. */
  async textures(base: string, onFirst: () => void) {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const put = async (slot: 'uDay' | 'uSurface' | 'uSky', name: string) => {
      const img = await createImageBitmap(await get(`${base}tex/${name}.webp`), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new Texture(img as never);
      t.colorSpace = slot === 'uDay' ? SRGBColorSpace : LinearSRGBColorSpace; t.flipY = false; t.wrapS = RepeatWrapping; t.anisotropy = aniso; t.minFilter = LinearMipmapLinearFilter; t.needsUpdate = true;
      while (this.mode === 'dig') await new Promise((r) => setTimeout(r, 300)); // an upload mid-dig would drop frames
      this.renderer.initTexture(t); const old = this.u[slot].value; this.u[slot].value = t; old.dispose(); img.close();
    };
    await put('uDay', 'day-tiny').catch(() => {}); onFirst();
    await Promise.all([put('uDay', 'day-2k'), put('uSurface', 'surface-2k'), put('uSky', 'sky-2k')]);
    const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /2g|3g/.test(net?.effectiveType ?? '')) return;
    const max = this.renderer.capabilities.maxTextureSize;
    await new Promise((r) => setTimeout(r, 900));
    if (max >= 4096) { await put('uDay', 'day-4k'); await put('uSurface', 'surface-4k'); await put('uSky', 'sky-4k'); }
    if (max >= 8192 && !this.phone) await put('uDay', 'day-8k');
  }

  resize(w = this.w, h = this.h) {
    this.w = w; this.h = h; this.renderer.setPixelRatio(this.ratio); this.composer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.scale.value = (h * this.ratio) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }
  /** Camera distance at which a ball of radius r fills the narrow side. */
  private fit(r: number) { const v = (this.camera.fov * Math.PI) / 360, a = Math.min(v, Math.atan(Math.tan(v) * this.camera.aspect)); return r / Math.sin(a); }

  point(p: Point | null) { this.focus = p && V(p); this.start.goal = p ? 1 : 0; if (this.focus) this.start.at(this.focus); }
  drag(dx: number, dy: number) { if (this.mode === 'idle' && !this.focus) { this.push = clamp(-dx * 0.006, -0.05, 0.05); this.spin += -dx * 0.005; this.tilt = clamp(this.tilt + dy * 0.004, -1, 1); } }
  reset() { this.mode = 'idle'; this.point(null); this.exit.goal = 0; this.u.uOpen.value = 0; this.drill.g.visible = false; this.sparks.clear(); this.rocks.clear(); this.cur.roll = 0; const d = this.cur.dir; this.spin = Math.atan2(d.x, d.z); this.tilt = clamp(Math.asin(d.y), -1, 1); this.cur.up.copy(Y); }

  dig(p: Point, water: boolean, calm: boolean, ev: DigEvents) {
    const lon = (p.lon * Math.PI) / 180, lat = (Math.abs(p.lat) > 89.9 ? Math.sign(p.lat) * 89.9 : p.lat) * (Math.PI / 180);
    this.axis.copy(V(p)); // view from the south, so north stays up while we fly in
    this.cut.set(Math.sin(lat) * Math.cos(lon), -Math.cos(lat), -Math.sin(lat) * Math.sin(lon)); this.cut.addScaledVector(this.axis, -this.cut.dot(this.axis)).normalize();
    this.start.at(this.axis); this.start.goal = 1; this.exit.at(this.axis.clone().negate()); this.exit.goal = 0; this.focus = null;
    const f = this.from, c = this.cur; f.dir.copy(c.dir); f.up.copy(c.up); f.target.copy(c.target); f.dist = c.dist; f.roll = 0; f.x = c.x; f.y = c.y;
    this.mode = 'dig'; this.t = 0; this.water = water; this.calm = calm; this.beats = calm ? CALM : FULL; this.ev = ev; this.exited = false; this.sparks.clear(); this.rocks.clear();
  }
  skip() { if (this.mode === 'dig' && this.t < this.beats.exit) { this.t = this.beats.exit - 0.02; this.sparks.clear(); this.rocks.clear(); } }

  private side(out: Pose, y: number) { const l = this.layout.dig; out.dir.copy(this.cut).addScaledVector(this.axis, 0.1).normalize(); out.up.copy(this.axis); out.target.copy(this.axis).multiplyScalar(y * 0.22); out.dist = this.fit(1.1) * l.fit * (0.84 + 0.16 * Math.abs(y)); out.roll = 0; out.x = l.x; out.y = l.y; }
  private near(out: Pose, sign: number) { out.dir.copy(this.axis).multiplyScalar(sign * (sign < 0 ? 0.62 : 0.78)).addScaledVector(this.cut, sign < 0 ? 0.78 : 0.62).normalize(); out.up.copy(this.axis); out.target.copy(this.axis).multiplyScalar(sign * (sign < 0 ? 1.02 : 0.95)); out.dist = Math.max(1.7, this.fit(0.36)); out.roll = sign < 0 && !this.calm ? Math.PI : 0; out.x = 0; out.y = sign < 0 ? this.layout.done.y * 0.7 : 0; if (sign < 0 && this.calm) { out.roll = Math.PI; } }

  private animate(dt: number) {
    const b = this.beats, t = (this.t += dt), c = this.cur, g = this.goal, y = drillY(t, b), a = this.tmp;
    const open = ease(span(t, b.open)) * (1 - ease(span(t, [b.swing[0] + 0.1, b.exit - 0.12]))) * OPEN;
    this.u.uOpen.value = open;
    // camera: fly in, swing to the side, whip round to the exit
    this.near(g, 1); mix(c, this.from, g, this.calm ? 1 : ease(span(t, [0, b.land])));
    if (t > b.open[0] || this.calm) { this.side(g, y); a.dir.copy(c.dir); a.up.copy(c.up); a.target.copy(c.target); a.dist = c.dist; a.roll = c.roll; a.x = c.x; a.y = c.y; mix(c, a, g, this.calm ? 1 : ease(span(t, [b.open[0], b.open[1] + 0.15]))); }
    if (t > b.swing[0]) { this.near(g, -1); this.copy(a, c); mix(c, a, g, this.calm ? 1 : ease(span(t, b.swing))); c.roll = this.calm ? Math.PI : Math.PI * ease(span(t, [b.swing[0] + 0.15, b.swing[1] + 0.25])); }
    // drill
    const d = this.drill, drop = 1 - span(t, [b.land - 0.34, b.land]), on = t > b.land - 0.34;
    let h = t < b.land ? 1 + drop * drop * 0.9 : y; if (t > b.exit) h = -1 - 0.1 * (1 - Math.exp(-(t - b.exit) * 7));
    d.g.visible = on; d.g.scale.setScalar(1.55); d.g.position.copy(this.axis).multiplyScalar(h); d.g.quaternion.setFromUnitVectors(Y, this.axis); d.head.rotation.y -= dt * (t > b.exit ? Math.max(0, 30 - (t - b.exit) * 40) : 34);
    d.head.material.emissiveIntensity = t > b.exit ? 0.4 + 2 * Math.exp(-(t - b.exit) * 0.9) : 0; d.head.material.color.setHex(0xb4bcc6).multiplyScalar(t > b.exit ? 0.22 : 1); // still hot from the core
    this.start.goal = t < b.land - 0.1 ? 1 : 0.001;
    const digging = t > b.land && t < b.exit, r = Math.abs(y), hot = digging ? clamp(1.5 - r * 1.1) : 0;
    this.face.uDrill.value = t < b.land ? 2 : h; this.face.uHeat.value = digging ? 0.5 + hot * 0.5 : 0; this.shimmer.uniforms.get('k')!.value = this.calm ? 0 : hot * clamp(open) * 1.5;
    this.tip.position.copy(this.axis).multiplyScalar(h - 0.03).addScaledVector(this.cut, 0.09); this.tip.intensity = digging ? 0.35 + hot * 0.5 : 0;
    this.shakeK = this.calm ? 0 : digging ? 0.35 + 0.4 * hot : 0;
    if (t >= b.land && t - dt < b.land) this.burst(1, false, 0.55);
    if (digging) this.spray(dt, h, r);
    this.ev?.tick(t, h, b);
    if (t >= b.exit && !this.exited) { this.exited = true; this.sparks.clear(); this.rocks.clear(); this.burst(-1, this.water, 1); this.exit.goal = 1; this.ev?.exit(); }
    if (t >= b.end) { this.mode = 'done'; this.ev?.end(); }
  }
  private copy(a: Pose, c: Pose) { a.dir.copy(c.dir); a.up.copy(c.up); a.target.copy(c.target); a.dist = c.dist; a.roll = c.roll; a.x = c.x; a.y = c.y; }

  private p = new Vector3(); private v = new Vector3(); private c = new Color();
  private acc = 0;
  private spray(dt: number, h: number, r: number) {
    const side = this.v.crossVectors(this.axis, this.cut).clone(), rate = this.phone ? 150 : 260; this.acc += dt * rate;
    for (; this.acc > 1; this.acc--) {
      const s = Math.random() < 0.5 ? -1 : 1, x = rnd(0.045, 0.012) * s;
      this.p.copy(this.axis).multiplyScalar(h + rnd(0.05, 0)).addScaledVector(side, x).addScaledVector(this.cut, rnd(0.07, 0.03));
      this.v.copy(side).multiplyScalar(s * rnd(0.5, 0.08)).addScaledVector(this.axis, rnd(0.75, 0.1)).addScaledVector(this.cut, rnd(0.4, 0));
      if (Math.random() < 0.68) { const k = rnd(5, 2); this.c.setRGB(k, k * lerp(0.62, 0.34, r), k * lerp(0.3, 0.06, r)); this.sparks.emit(this.p, this.v.multiplyScalar(1.3), this.c, 1, rnd(0.016, 0.006), rnd(0.55, 0.18), 0.5, 1.6); }
      else { const k = rnd(0.16, 0.05); this.c.setRGB(k * 1.5, k, k * 0.75); this.rocks.emit(this.p, this.v, this.c, 1, rnd(0.02, 0.006), rnd(0.8, 0.3), 1.1, 1.2); }
    }
  }
  private burst(sign: number, water: boolean, power: number) {
    const n = this.v.copy(this.axis).multiplyScalar(sign).clone(), e = new Vector3().crossVectors(n, this.cut).normalize(), f = new Vector3().crossVectors(n, e), k = (this.calm ? 0.35 : 1) * power;
    const count = Math.round((this.phone ? 370 : 600) * k);
    for (let i = 0; i < count; i++) {
      const a = rnd(Math.PI * 2), crown = i % 3 > 0, out = crown ? rnd(0.36, 0.2) : rnd(0.12), up = crown ? rnd(0.78, 0.4) : rnd(1.3, 0.4);
      this.p.copy(n).multiplyScalar(1.005).addScaledVector(e, Math.cos(a) * 0.03).addScaledVector(f, Math.sin(a) * 0.03);
      this.v.copy(n).multiplyScalar(up * (0.6 + 0.4 * power)).addScaledVector(e, Math.cos(a) * out).addScaledVector(f, Math.sin(a) * out);
      if (water) { const b = rnd(1.5, 0.7); this.c.setRGB(b * 0.72, b * 0.9, b * 1.08); this.rocks.emit(this.p, this.v, this.c, i % 9 ? rnd(1, 0.7) : 0.26, i % 9 ? rnd(0.02, 0.005) : rnd(0.17, 0.09), rnd(1.6, 0.9), 1.25, 0.4); }
      else { const b = rnd(0.5, 0.14); this.c.setRGB(b * 1.25, b * 0.9, b * 0.62); this.rocks.emit(this.p, this.v.multiplyScalar(0.85), this.c, rnd(0.8, 0.3), rnd(0.055, 0.01), rnd(1.7, 0.7), 0.75, 1.5); }
      if (i % (water ? 5 : 2) === 0) { const h = rnd(4, 1.5); this.c.setRGB(h, h * 0.45, h * 0.1); this.sparks.emit(this.p, this.v.multiplyScalar(1.25), this.c, 1, rnd(0.018, 0.007), rnd(0.9, 0.3), 0.9, 0.8); }
    }
    this.shock.position.copy(n).multiplyScalar(1.014); this.shock.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n); this.shockT = 0; this.shock.scale.setScalar(sign < 0 ? 0.85 : 0.4);
    (this.shock.material.uniforms.uColor.value as Color).copy(water ? new Color(0.9, 1.3, 1.6) : new Color(1.9, 0.9, 0.4)); if (!this.calm) this.shakeK = sign < 0 ? 2.2 : 1.3;
  }

  frame(dt: number, render = true) {
    dt = Math.min(dt, 0.05); this.clock += dt; const c = this.cur, k = 1 - Math.exp(-3.2 * dt), g = this.goal;
    if (this.mode === 'dig') this.animate(dt);
    else if (this.mode === 'idle') {
      if (!this.calm) this.spin -= dt * 0.045; this.push *= Math.exp(-3 * dt); this.spin += this.push;
      const l = this.layout.idle;
      if (this.focus) { g.dir.copy(this.focus).addScaledVector(Y, -0.25); g.dir.y = clamp(g.dir.y, -0.93, 0.93); g.dir.normalize(); this.spin = Math.atan2(c.dir.x, c.dir.z); this.tilt = clamp(Math.asin(c.dir.y), -1, 1); }
      else g.dir.set(Math.sin(this.spin) * Math.cos(this.tilt), Math.sin(this.tilt), Math.cos(this.spin) * Math.cos(this.tilt));
      slerp(c.dir, c.dir.clone(), g.dir, k); c.up.lerp(Y, k).normalize(); c.target.multiplyScalar(1 - k); c.dist = lerp(c.dist, this.fit(1.1) * l.fit * (this.focus ? 0.94 : 1), k); c.x = lerp(c.x, l.x, k); c.y = lerp(c.y, l.y, k); c.roll *= 1 - k; this.shakeK = 0;
    } else {
      const l = this.layout.done, s = this.calm ? 0 : Math.sin(this.clock * 0.16) * 0.28; this.near(g, -1);
      g.dir.addScaledVector(this.axis, -1.1).addScaledVector(this.v.crossVectors(this.axis, this.cut), s).normalize(); g.target.set(0, 0, 0); g.dist = this.fit(1.1) * l.fit;
      const q = 1 - Math.exp(-1.7 * dt); this.copy(this.tmp, c); mix(c, this.tmp, { ...g, x: l.x, y: l.y }, this.calm ? 1 : q); c.roll = Math.PI;
      this.shakeK *= Math.exp(-5 * dt); { const z = this.drill.g.scale.x * Math.exp(-2.2 * dt); this.drill.g.scale.setScalar(z); this.drill.g.visible = z > 0.05; } this.u.uOpen.value = 0; this.tip.intensity = 0; this.shimmer.uniforms.get('k')!.value = 0;
    }
    if (this.exited) this.shakeK *= Math.exp(-4.5 * dt);
    this.faces.forEach((f) => (f.visible = this.u.uOpen.value > 0.002));
    this.u.uTime.value = this.clock; this.u.uDrift.value = this.calm ? 0 : this.clock * 0.00035; this.shimmer.uniforms.get('clock')!.value = this.clock;
    this.shockT += dt; this.shock.visible = this.shockT < 1.5; this.shock.material.uniforms.uT.value = this.shockT * 0.85; this.shock.material.uniforms.uAlpha.value = this.calm ? 0.4 : 1;
    this.sparks.step(dt); this.rocks.step(dt); this.start.step(dt, this.clock); this.exit.step(dt, this.clock);
    this.place(c, this.shakeK); if (render) this.composer.render(dt);
    this.adapt(dt);
  }

  private q = new Quaternion();
  private place(c: Pose, shake = 0) {
    const cam = this.camera; cam.up.copy(c.up); cam.position.copy(c.target).addScaledVector(c.dir, c.dist); cam.lookAt(c.target);
    const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion), flip = Math.cos(c.roll);
    this.u.uSun.value.copy(right).multiplyScalar(-0.72 * flip).addScaledVector(up, 0.5 * flip).addScaledVector(c.dir, 0.56).normalize(); this.sunLight.position.copy(this.u.uSun.value);
    if (c.roll) cam.quaternion.multiply(this.q.setFromAxisAngle(new Vector3(0, 0, 1), c.roll));
    if (shake) { const t = this.clock, a = shake * 0.0042; cam.quaternion.multiply(this.q.set(Math.sin(t * 61) * a, Math.sin(t * 73 + 1) * a, Math.sin(t * 47 + 2) * a * 1.4, 1).normalize()); }
    cam.setViewOffset(this.w, this.h, -c.x * this.w, -c.y * this.h, this.w, this.h); cam.updateMatrixWorld();
  }

  /** Lowers the pixel ratio when a phone cannot hold the frame rate. */
  private adapt(dt: number) {
    if (document.hidden || dt > 0.049) return;
    this.frames++; if (dt > 0.0215) this.slow++;
    if (this.frames < 50) return;
    if (this.slow > 20 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.25); this.resize(); }
    this.frames = this.slow = 0;
  }

  /** Screen position of a point on the cut face: x across, y along the axis. */
  facePoint(x: number, y: number) {
    const o = this.u.uOpen.value, v = this.p.copy(this.axis).multiplyScalar(y).addScaledVector(this.cut, x * Math.cos(o)).addScaledVector(new Vector3().crossVectors(this.axis, this.cut), x * Math.sin(o)).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, open: o };
  }

  /** Renders the cutaway with the finished tunnel for the share card, then puts the live view back. */
  snapshot(size: number): { image: HTMLCanvasElement; start: [number, number]; exit: [number, number] } {
    const w = this.w, h = this.h, ratio = this.ratio, open = this.u.uOpen.value, drill = this.face.uDrill.value, heat = this.face.uHeat.value, shock = this.shock.visible, drillOn = this.drill.g.visible, a = this.tmp;
    this.ratio = 1; this.resize(size, size); this.u.uOpen.value = 0.82; this.face.uDrill.value = -1.2; this.face.uHeat.value = 0; this.faces.forEach((f) => (f.visible = true));
    for (const o of [this.drill.g, this.start.g, this.exit.g, this.sparks.points, this.rocks.points, this.shock]) o.visible = false;
    this.side(a, 1); a.target.set(0, 0, 0); a.dist = this.fit(1.17); a.roll = -0.5; a.x = a.y = 0; this.place(a); this.composer.render(0);
    const image = document.createElement('canvas'); image.width = image.height = size; image.getContext('2d')!.drawImage(this.canvas, 0, 0, size, size);
    const at = (s: number): [number, number] => { const v = this.axis.clone().multiplyScalar(s).project(this.camera); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
    const start = at(1), exit = at(-1);
    this.u.uOpen.value = open; this.face.uDrill.value = drill; this.face.uHeat.value = heat; this.drill.g.visible = drillOn; this.shock.visible = shock; this.faces.forEach((f) => (f.visible = open > 0.002));
    this.ratio = ratio; this.resize(w, h); this.frame(0);
    return { image, start, exit };
  }
}
