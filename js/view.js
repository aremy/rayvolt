// Le rendu 3D : plateau, rubans, engins, éclats, caméra. Lit le moteur, ne le modifie jamais.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { W, H, DIRS } from './engine.js';

// Les couleurs du jeu. Joueur, puis trois rouges proches mais distincts.
const HERO = new THREE.Color('#4dffc9');
const FOES = ['#ff2438', '#ff4326', '#ff1f5e'].map((c) => new THREE.Color(c));
const VOID = new THREE.Color('#08040f');
const MAX_SEG = 700, MAX_CUBES = 2200, RIPPLES = 6, TALL = 0.95, THICK = 0.17;
const wx = (x) => x - W / 2 + 0.5, wz = (z) => z - H / 2 + 0.5;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (k) => k * k * (3 - 2 * k);

const FLOOR = {
  vertexShader: `varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    varying vec2 vP;
    uniform sampler2D uMap; uniform float uTime, uReveal;
    uniform vec4 uHead[4]; uniform vec3 uHeadCol[4]; uniform vec4 uRip[${RIPPLES}]; uniform vec3 uRipCol[${RIPPLES}];
    const vec2 S=vec2(${W}.,${H}.);
    float lines(vec2 g,float w){ vec2 d=abs(fract(g)-.5), f=fwidth(g); vec2 l=smoothstep(w+f,vec2(w),d)*clamp(w*2./f,.25,1.); return max(l.x,l.y); }
    void main(){
      vec2 g=vP+S*.5;
      float r=length(vP), reveal=smoothstep(uReveal,uReveal-7.,r), front=reveal*(1.-smoothstep(uReveal-7.,uReveal-14.,r))*step(uReveal,60.);
      vec3 glow=vec3(0.);
      for(int i=0;i<8;i++){ float a=float(i)*.785398; vec2 o=vec2(cos(a),sin(a));
        glow+=texture2D(uMap,(g+o*1.1)/S).rgb*.6+texture2D(uMap,(g+o*2.6)/S).rgb*.4; }
      glow/=8.;
      float fine=lines(g,.03), major=lines((g-.5)/6.+.5,.011);
      vec2 cell=floor((g-.5)/6.); float chk=mod(cell.x+cell.y,2.);
      vec3 base=mix(vec3(.0075,.0035,.02),vec3(.012,.005,.031),chk);
      vec3 ink=vec3(.017,.008,.062)*fine+vec3(.07,.028,.21)*major;
      vec3 c=base+ink*(.75+.25*sin(uTime*.6+r*.12));
      for(int i=0;i<4;i++){ float d=length(vP-uHead[i].xy); c+=uHeadCol[i]*uHead[i].z*(exp(-d*.55)*.07+(fine*.16+major*.5)*exp(-d*.3)*.6); }
      for(int i=0;i<${RIPPLES};i++){ float d=length(vP-uRip[i].xy), R=uRip[i].z*26.; float k=exp(-abs(d-R)*.8)*uRip[i].w*exp(-uRip[i].z*2.6);
        c+=uRipCol[i]*k*(.03+.7*max(fine,major)); }
      c+=glow*(.17+.4*fine);
      c=c*reveal+vec3(.3,.16,.9)*front*(.12+fine);
      gl_FragColor=vec4(c,1.);
    }`,
};

const RIBBON = {
  vertexShader: `
    attribute vec2 aSeg; varying vec3 vL; varying float vS; varying float vTop;
    void main(){ vL=position; vS=aSeg.x+position.x*aSeg.y; vTop=step(.5,normal.y);
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
  fragmentShader: `
    varying vec3 vL; varying float vS; varying float vTop;
    uniform vec3 uCol; uniform float uTime,uHead,uDead;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
    void main(){
      if(uDead>0. && hash(floor(vec2(vS*3.,vL.y*4.)))<uDead) discard;
      float fresh=exp(-max(uHead-vS,0.)*.22);
      float fin=smoothstep(.36,.5,abs(fract(vS*.9+vL.y*.55)-.5));       // lames inclinées
      float flow=pow(.5+.5*sin(vS*.55-uTime*5.),10.);
      vec3 side=uCol*(.16+.55*vL.y*vL.y+fin*.42+flow*.35);
      float a=.3+.3*vL.y+fin*.25;
      vec3 top=uCol*1.05+vec3(.03)+uCol*flow*.4;
      vec3 c=mix(side,top,vTop)+(uCol+.12)*fresh*.45+vec3(.5)*uDead;
      gl_FragColor=vec4(c,mix(a,1.,vTop)+fresh*.3);
    }`,
};

/** Un engin original : une raie à facettes, sombre, soulignée par ses bords d'attaque. */
function craft(color) {
  const v = { nose: [1.25, 0.2, 0], ridge: [0.05, 0.56, 0], notch: [-0.5, 0.26, 0], keel: [0, 0.06, 0], tipL: [-0.95, 0.16, 0.86], tipR: [-0.95, 0.16, -0.86] };
  const faces = ['nose ridge tipL', 'nose tipR ridge', 'ridge notch tipL', 'ridge tipR notch', 'nose tipL keel', 'nose keel tipR', 'notch keel tipL', 'notch tipR keel'];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap((f) => f.split(' ').flatMap((k) => v[k])), 3));
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.3).addScalar(0.05), metalness: 0.3, roughness: 0.4, flatShading: true, side: THREE.DoubleSide }));
  const lit = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.15).addScalar(0.02) });
  const hot = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1).addScalar(0.6) });
  const ship = new THREE.Group();
  ship.add(body);
  const bar = (a, b, w, mat) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, w, A.distanceTo(B)), mat);
    m.position.copy(A).lerp(B, 0.5); m.lookAt(B); ship.add(m);
  };
  bar(v.nose, v.tipL, 0.075, lit); bar(v.nose, v.tipR, 0.075, lit); bar(v.ridge, v.notch, 0.09, hot);
  bar(v.tipL, [-1.12, 0.62, 0.95], 0.08, lit); bar(v.tipR, [-1.12, 0.62, -0.95], 0.08, lit); // dérives
  const root = new THREE.Group();
  root.add(ship);
  return { root, ship };
}

export class View {
  constructor(canvas, { adaptive = true } = {}) {
    this.adaptive = adaptive;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(VOID);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 260);
    this.scene.add(new THREE.HemisphereLight('#a99bff', '#2a0f45', 2.4));
    const key = new THREE.DirectionalLight('#ffffff', 2.6);
    key.position.set(-12, 30, 14);
    this.scene.add(key);

    this.time = 0; this.blend = 0; this.want = 0; this.shake = 0; this.reveal = 0;
    this.focus = new THREE.Vector3(); this.eye = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.buildFloor(); this.buildAbyss(); this.buildCubes();
    this.riders = [];

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 0.45);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.slow = 0; this.frames = 0;
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(this.ratio);
    this.composer.setSize(innerWidth, innerHeight);
  }

  buildFloor() {
    this.pixels = new Uint8Array(W * H * 4);
    this.map = new THREE.DataTexture(this.pixels, W, H);
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.floorU = {
      uMap: { value: this.map }, uTime: { value: 0 }, uReveal: { value: 0 },
      uHead: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uHeadCol: { value: Array.from({ length: 4 }, () => new THREE.Color()) },
      uRip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 9, 0)) },
      uRipCol: { value: Array.from({ length: RIPPLES }, () => new THREE.Color()) },
    };
    this.nextRip = 0;
    const geo = new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2);
    this.scene.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...FLOOR, uniforms: this.floorU })));
    // Le plateau : une dalle épaisse, un rebord bas et une arête lumineuse.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 3, H + 1.6), new THREE.MeshStandardMaterial({ color: '#150a2b', roughness: 0.6, metalness: 0.3 }));
    slab.position.y = -1.53;
    this.scene.add(slab);
    const rim = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9a6bff').multiplyScalar(1.15) });
    const wall = new THREE.MeshStandardMaterial({ color: '#1d0f3a', roughness: 0.5, metalness: 0.4 });
    for (const [w, d, x, z] of [[W + 1.6, 0.8, 0, H / 2 + 0.4], [W + 1.6, 0.8, 0, -H / 2 - 0.4], [0.8, H, W / 2 + 0.4, 0], [0.8, H, -W / 2 - 0.4, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), wall);
      b.position.set(x, 0.35, z);
      const l = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w - 0.6, 0.14), 0.08, Math.max(d - 0.6, 0.14)), rim);
      l.position.set(x, 0.73, z);
      this.scene.add(b, l);
    }
  }

  /** Le gouffre : des colonnes sombres, plus hautes au loin, jamais devant la caméra. */
  buildAbyss() {
    const spots = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let x = -96; x <= 96; x += 6) for (let z = -78; z <= 60; z += 6) {
      if (Math.abs(x) < W / 2 + 4 && Math.abs(z) < H / 2 + 4) continue;
      const out = Math.max(Math.abs(x) - W / 2, Math.abs(z) - H / 2) / 40;
      const top = z > H / 2 ? -16 - rnd() * 12 : -15 + rnd() * 11 + out * (z < -H / 2 ? 9 : 4);
      spots.push([x + rnd() * 2, top, z + rnd() * 2, 2.5 + rnd() * 2.8, 2.5 + rnd() * 2.8, rnd()]);
    }
    this.abyssU = { uTime: { value: 0 }, uVoid: { value: VOID } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.abyssU,
      vertexShader: `attribute float aRnd; varying vec3 vL; varying vec3 vW; varying float vTop; varying float vRnd;
        void main(){ vL=position; vTop=step(.5,normal.y); vRnd=aRnd; vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vL; varying vec3 vW; varying float vTop; varying float vRnd; uniform float uTime; uniform vec3 uVoid;
        void main(){
          float edge=max(smoothstep(.45,.485,abs(vL.x)),smoothstep(.45,.485,abs(vL.z)));
          float slit=step(.82,fract(vW.y*.7))*step(.5,fract(vRnd*7.3+floor(vW.y*.7)*.37));
          vec3 body=vec3(.012,.005,.035);
          vec3 c=mix(body+vec3(.10,.035,.30)*slit*(1.-edge), body*1.6+vec3(.13,.05,.42)*edge*(.5+.5*sin(uTime*.8+vRnd*40.)), vTop);
          float deep=smoothstep(2.,-26.,vW.y);
          gl_FragColor=vec4(mix(c,uVoid*.5,deep),1.); }`,
    });
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(spots.map((s) => s[5])), 1));
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, y, z, w, d], i) => mesh.setMatrixAt(i, m.makeScale(w, 34, d).setPosition(x, y, z)));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  buildCubes() {
    this.cubes = Array.from({ length: MAX_CUBES }, () => ({ life: 0 }));
    this.nextCube = 0;
    this.cubeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX_CUBES);
    this.cubeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_CUBES; i++) { this.cubeMesh.setMatrixAt(i, zero); this.cubeMesh.setColorAt(i, VOID); }
    this.cubeMesh.frustumCulled = false;
    this.scene.add(this.cubeMesh);
  }

  cube(x, y, z, vx, vy, vz, size, life, color) {
    const i = this.nextCube++ % MAX_CUBES;
    Object.assign(this.cubes[i], { x, y, z, vx, vy, vz, size, life, full: life, spin: Math.random() * 6 });
    this.cubeMesh.setColorAt(i, color);
    this.cubeMesh.instanceColor.needsUpdate = true;
  }

  ripple(x, z, power, color) {
    const i = this.nextRip++ % RIPPLES;
    this.floorU.uRip.value[i].set(x, z, 0, power);
    this.floorU.uRipCol.value[i].copy(color);
  }

  /** Installe les engins d'une nouvelle manche. */
  load(game) {
    for (const r of this.riders) {
      this.scene.remove(r.root, r.wall);
      r.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      r.wall.geometry.dispose(); r.wall.material.dispose(); r.wall.dispose();
    }
    this.game = game;
    this.pixels.fill(0);
    let foe = 0;
    this.riders = game.riders.map((g) => {
      const color = g.team === 0 ? HERO : FOES[foe++ % FOES.length];
      const { root, ship } = craft(color);
      const geo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0);
      const seg = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEG * 2), 2);
      geo.setAttribute('aSeg', seg);
      const mat = new THREE.ShaderMaterial({ ...RIBBON, transparent: true, depthWrite: false, uniforms: { uCol: { value: color }, uTime: { value: 0 }, uHead: { value: 0 }, uDead: { value: 0 } } });
      const wall = new THREE.InstancedMesh(geo, mat, MAX_SEG);
      wall.frustumCulled = false; wall.count = 0;
      this.scene.add(root, wall);
      return { g, root, ship, wall, seg, color, yaw: -g.dir * Math.PI / 2, bank: 0, painted: 0, done: 0, base: 0, dead: 0, x: wx(g.x), z: wz(g.z) };
    });
    const hero = this.riders[0];
    this.focus.set(hero.x, 0, hero.z);
  }

  /** Réagit aux événements du moteur. */
  on(e) {
    const r = this.riders[e.id];
    if (e.type === 'turn') {
      this.ripple(wx(e.x), wz(e.z), r.g.team ? 0.25 : 0.5, r.color);
      for (let i = 0; i < 6; i++) this.cube(wx(e.x), 0.3, wz(e.z), (Math.random() - 0.5) * 7, 2 + Math.random() * 4, (Math.random() - 0.5) * 7, 0.13, 0.4, r.color);
    }
    if (e.type === 'boost') this.ripple(r.x, r.z, 0.6, r.color);
    if (e.type === 'crash') {
      const x = wx(e.x), z = wz(e.z), [dx, dz] = DIRS[r.g.dir];
      const white = new THREE.Color(1, 1, 1);
      this.ripple(x, z, 1.6, r.color);
      this.shake = calm ? 0 : Math.max(this.shake, r.g.team ? 0.7 : 1.3);
      for (let i = 0; i < 260; i++) {
        const a = Math.random() * 6.283, s = Math.random() ** 0.6 * 17;
        this.cube(x, 0.4, z, Math.cos(a) * s - dx * 4, 3 + Math.random() * 14, Math.sin(a) * s - dz * 4, 0.12 + Math.random() * 0.3, 0.7 + Math.random() * 1.1, i % 7 ? r.color : white);
      }
    }
    if (e.type === 'clear') {
      const cells = r.g.cells, stride = Math.max(1, Math.ceil(cells.length / 500));
      for (let k = 0; k < cells.length; k += stride) {
        const x = wx(cells[k] % W), z = wz((cells[k] / W) | 0);
        this.cube(x, 0.3 + Math.random() * 0.6, z, (Math.random() - 0.5) * 3, 1 + Math.random() * 5, (Math.random() - 0.5) * 3, 0.16 + Math.random() * 0.16, 0.5 + Math.random() * 0.8, r.color);
      }
    }
  }

  drawRider(r, i, dt) {
    const g = r.g, [dx, dz] = DIRS[g.dir];
    const nx = wx(g.x) + dx * g.t, nz = wz(g.z) + dz * g.t;
    // Lissage très court : efface le petit recul d'un virage de dernière chance.
    const k = 1 - Math.exp(-dt * 60);
    r.x += (nx - r.x) * k; r.z += (nz - r.z) * k;
    let turn = -g.dir * Math.PI / 2 - r.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    r.yaw += turn * (1 - Math.exp(-dt * 24));
    r.bank += (turn * 0.55 - r.bank) * (1 - Math.exp(-dt * 14));
    r.root.visible = g.alive && this.reveal > 26;
    const born = Math.min(1, Math.max(0, (this.reveal - 26) / 16));
    r.root.position.set(r.x, (1 - born) * 9, r.z);
    r.root.rotation.y = r.yaw;
    r.ship.rotation.x = -r.bank;
    r.ship.position.y = 0.16 + Math.sin(this.time * 5 + i) * 0.04;
    r.ship.scale.set(g.boosting ? 1.85 : 1.6, 1.6, g.boosting ? 1.35 : 1.6);
    if (g.boosting) this.cube(r.x - dx, 0.35, r.z - dz, -dx * 6 + (Math.random() - 0.5) * 3, Math.random() * 2, -dz * 6 + (Math.random() - 0.5) * 3, 0.16, 0.35, r.color);

    // Ruban : un pavé par ligne droite ; seul le dernier change.
    const p = g.points, n = Math.min(p.length, MAX_SEG), m = r.wall.instanceMatrix.array;
    for (let s = Math.max(0, r.done); s < n; s++) {
      const a = p[s], b = p[s + 1], [ux, uz] = DIRS[a.dir];
      const len = b ? Math.abs(b.x - a.x) + Math.abs(b.z - a.z) : Math.max(0, Math.abs(g.x - a.x) + Math.abs(g.z - a.z) + g.t - 0.8);
      const L = len + (b ? THICK : THICK / 2), o = s * 16;
      m.set([ux * L, 0, uz * L, 0, 0, TALL, 0, 0, -uz * THICK, 0, ux * THICK, 0, wx(a.x) - ux * THICK / 2, 0.02, wz(a.z) - uz * THICK / 2, 1], o);
      r.seg.array[s * 2] = r.base; r.seg.array[s * 2 + 1] = L;
      r.wall.material.uniforms.uHead.value = r.base + len;
      if (b) { r.base += len; r.done = s + 1; }
    }
    r.wall.count = n;
    r.wall.instanceMatrix.needsUpdate = r.seg.needsUpdate = true;
    if (!g.alive) r.dead = Math.min(1, r.dead + dt * 1.6);
    r.wall.visible = r.dead < 1;
    r.wall.material.uniforms.uDead.value = r.dead;
    r.wall.material.uniforms.uTime.value = this.time;

    // Lumière du ruban posée sur le sol.
    const put = (c, f) => { const q = c * 4; this.pixels[q] = r.color.r * f; this.pixels[q + 1] = r.color.g * f; this.pixels[q + 2] = r.color.b * f; };
    if (g.alive) while (r.painted < g.cells.length) put(g.cells[r.painted++], 255);
    else if (r.painted >= 0) { for (const c of g.cells) put(c, 255 * (1 - r.dead)); if (r.dead >= 1) r.painted = -1; }

    this.floorU.uHead.value[i].set(r.x, r.z, r.root.visible ? (g.boosting ? 1.5 : 0.9) : 0, 0);
    this.floorU.uHeadCol.value[i].copy(r.color);
  }

  drawCubes(dt) {
    const m = this.cubeMesh.instanceMatrix.array;
    for (let i = 0; i < MAX_CUBES; i++) {
      const c = this.cubes[i];
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vy -= 26 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const inside = Math.abs(c.x) < W / 2 + 0.8 && Math.abs(c.z) < H / 2 + 0.8;
      if (inside && c.y < c.size / 2 && c.vy < 0) { c.y = c.size / 2; c.vy *= -0.45; c.vx *= 0.7; c.vz *= 0.7; }
      const s = c.life <= 0 ? 0 : c.size * Math.min(1, (c.life / c.full) * 2), a = c.spin + c.life * 7, C = Math.cos(a) * s, S = Math.sin(a) * s;
      m.set([C, 0, -S, 0, 0, s, 0, 0, S, 0, C, 0, c.x, c.y, c.z, 1], i * 16);
    }
    this.cubeMesh.instanceMatrix.needsUpdate = true;
  }

  /** Caméra : 0 = accueil, basse et tournante ; 1 = jeu, vue de dessus légèrement inclinée. */
  aim(dt) {
    const cam = this.camera, tan = Math.tan((cam.fov * Math.PI) / 360), tall = cam.aspect < 1;
    this.blend += (this.want - this.blend) * (1 - Math.exp(-dt * 2.6));
    if (Math.abs(this.want - this.blend) < 0.001) this.blend = this.want;
    const k = ease(this.blend);
    const d = Math.max((tall ? 13 : 23) / (tan * cam.aspect), 36), pitch = 1.03;
    const hero = this.riders[0];
    if (hero) {
      const [dx, dz] = DIRS[hero.g.dir], seenX = d * tan * cam.aspect, seenZ = (d * tan) / Math.sin(pitch);
      const limX = Math.max(0, W / 2 - seenX + 3), limZ = Math.max(0, H / 2 - seenZ + 4);
      const tx = Math.max(-limX, Math.min(limX, hero.x + dx * 5)), tz = Math.max(-limZ, Math.min(limZ, hero.z + dz * 4));
      const f = 1 - Math.exp(-dt * 3.2);
      this.focus.x += (tx - this.focus.x) * f; this.focus.z += (tz - this.focus.z) * f;
    }
    const a = 0.55 + Math.sin(this.time * 0.07) * 0.5, far = tall ? 74 : 46;
    const home = [Math.sin(a) * far, tall ? 40 : 21, Math.cos(a) * far];
    const play = [this.focus.x, Math.sin(pitch) * d, this.focus.z + Math.cos(pitch) * d];
    const mix = (u, v) => u + (v - u) * k;
    this.eye.set(mix(home[0], play[0]), mix(home[1], play[1]), mix(home[2], play[2]));
    this.look.set(mix(tall ? 0 : -9, this.focus.x), mix(tall ? 8 : 1, 0), mix(0, this.focus.z));
    this.shake = Math.max(0, this.shake - dt * 2);
    const s = this.shake * this.shake;
    this.eye.x += Math.sin(this.time * 71) * s; this.eye.z += Math.sin(this.time * 59 + 2) * s;
    cam.position.copy(this.eye); cam.lookAt(this.look);
  }

  /** dt : temps de jeu (ralenti compris) ; real : temps réel, pour la caméra et la mesure de fluidité. */
  render(dt, real) {
    this.time += dt;
    this.reveal = Math.min(80, this.reveal + real * 48);
    const u = this.floorU;
    u.uTime.value = this.abyssU.uTime.value = this.time;
    u.uReveal.value = this.reveal;
    for (const r of u.uRip.value) r.z += dt;
    for (let i = this.riders.length; i < 4; i++) u.uHead.value[i].z = 0;
    this.riders.forEach((r, i) => this.drawRider(r, i, dt));
    this.map.needsUpdate = true;
    this.drawCubes(dt);
    this.aim(real);
    this.composer.render(dt);
    this.adapt(real);
  }

  /** Baisse la définition si l'appareil ne tient pas la cadence. */
  adapt(real) {
    if (!this.adaptive || real > 0.2) return;
    this.slow += real; this.frames++;
    if (this.frames < 90) return;
    const mean = this.slow / this.frames;
    this.slow = this.frames = 0;
    if (mean > 0.0215 && this.ratio > 0.7) { this.ratio = Math.max(0.7, this.ratio * 0.8); this.resize(); }
  }
}
