// Le rendu 3D : plateau, rubans, engins, éclats, caméra. Lit le moteur, ne le modifie jamais.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { W, H, DIRS, BLAST, CRATE, WALL } from './engine.js';
import { AVENUES, STREETS } from './city.js';

// Les couleurs du jeu. Joueur, puis trois rouges proches mais distincts.
const HERO = new THREE.Color('#2f78ff');
const FOES = ['#ff2438', '#ff4a1c', '#e8124a'].map((c) => new THREE.Color(c));
const BONUS = { bombs: new THREE.Color('#ffb21f'), power: new THREE.Color('#c6ff2e'), shots: new THREE.Color('#f3ecff') };
const VOID = new THREE.Color('#08040f');
const HAZE = new THREE.Color('#2a1358'); // couleur de l'horizon, où tout se fond
const MAX_SEG = 1200, MAX_CUBES = 2200, RIPPLES = 6, TALL = 1.25, THICK = 0.4;
const wx = (x) => x - W / 2 + 0.5, wz = (z) => z - H / 2 + 0.5;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (k) => k * k * (3 - 2 * k);

const FLOOR = {
  vertexShader: `varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    varying vec2 vP;
    uniform sampler2D uMap, uStreet; uniform float uTime, uReveal, uCity;
    uniform vec4 uHead[4]; uniform vec3 uHeadCol[4]; uniform vec4 uRip[${RIPPLES}]; uniform vec3 uRipCol[${RIPPLES}];
    const vec2 S=vec2(${W}.,${H}.);
    float lines(vec2 g,float w){ vec2 d=abs(fract(g)-.5), f=fwidth(g); vec2 l=smoothstep(w+f,vec2(w),d)*clamp(w*2.5/f,.0,1.); return max(l.x,l.y); }
    void main(){
      vec2 g=vP+S*.5;
      float r=length(vP), reveal=smoothstep(uReveal,uReveal-7.,r), front=reveal*(1.-smoothstep(uReveal-7.,uReveal-14.,r))*step(uReveal,78.);
      vec3 glow=vec3(0.);
      for(int i=0;i<8;i++){ float a=float(i)*.785398; vec2 o=vec2(cos(a),sin(a));
        glow+=texture2D(uMap,(g+o*1.1)/S).rgb*.6+texture2D(uMap,(g+o*2.6)/S).rgb*.4; }
      glow/=8.;
      float fine=lines(g,.03), major=lines((g-.5)/6.+.5,.011);
      vec2 cell=floor((g-.5)/6.); float chk=mod(cell.x+cell.y,2.);
      vec3 base=mix(vec3(.0075,.0035,.02),vec3(.012,.005,.031),chk);
      vec3 ink=vec3(.017,.008,.062)*fine+vec3(.07,.028,.21)*major;
      vec3 st=texture2D(uStreet,g/S).rgb; // rues : trottoirs (r), marquages (g)
      base=mix(base,vec3(.010,.008,.022),uCity); ink*=1.-uCity*.86;
      vec3 c=base+uCity*(vec3(.05,.03,.13)*st.r+vec3(.34,.24,.62)*st.g)+ink*(.75+.25*sin(uTime*.6+r*.12));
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
    attribute vec2 aSeg; varying vec3 vL; varying float vS; varying float vTop; varying vec2 vG;
    void main(){ vL=position; vG=(instanceMatrix*vec4(position,1.)).xz; vS=aSeg.x+position.x*aSeg.y; vTop=step(.5,normal.y);
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
  fragmentShader: `
    varying vec3 vL; varying float vS; varying float vTop;
    varying vec2 vG; uniform sampler2D uMask; uniform float uMine;
    uniform vec3 uCol; uniform float uTime,uHead,uDead,uTail;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
    void main(){
      if(uDead>0. && hash(floor(vec2(vS*3.,vL.y*4.)))<uDead) discard;
      if(abs(texture2D(uMask,vG/vec2(${W}.,${H}.)+.5).r*255.-uMine)>.5) discard; // trou de bombe ou de tir
      // La queue s'effrite par blocs avant de disparaître.
      if(uTail>0. && hash(floor(vec2(vS*2.5,vL.y*4.+vL.z*3.)))>(vS-uTail)/9.) discard;
      float fresh=exp(-max(uHead-vS,0.)*.22);
      float fin=smoothstep(.36,.5,abs(fract(vS*.9+vL.y*.55)-.5));       // lames inclinées
      float flow=pow(.5+.5*sin(vS*.4-uTime*9.),14.);  // impulsions vers la moto
      vec3 side=uCol*(.16+.55*vL.y*vL.y+fin*.42+flow*.35);
      float a=.3+.3*vL.y+fin*.25;
      vec3 top=uCol*1.05+vec3(.03)+(uCol*.5+.25)*flow;
      vec3 c=mix(side,top,vTop)+uCol*fresh*.12+vec3(.5)*uDead;
      gl_FragColor=vec4(c,mix(a,1.,vTop));
    }`,
};

const CITY = {
  vertexShader: `attribute vec2 aB; varying vec3 vW; varying float vTop; varying vec2 vB; varying vec3 vN;
    void main(){ vB=aB; vN=normal; vTop=step(.5,normal.y); vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vW; varying float vTop; varying vec2 vB; varying vec3 vN; uniform sampler2D uMask; uniform float uTime,uReveal;
    const vec2 S=vec2(${W}.,${H}.);
    float same(vec2 c){ return step(abs(texture2D(uMask,(c+.5)/S).r*255.-vB.y),.5); }
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
    void main(){
      if(length(vW.xz)>uReveal-7.) discard;
      vec2 g=vW.xz-vN.xz*.02+S*.5, c=floor(g), f=fract(g); float crate=step(vB.y,254.5);
      float e=max(max((1.-same(c+vec2(1,0)))*smoothstep(.74,.84,f.x),(1.-same(c-vec2(1,0)))*smoothstep(.26,.16,f.x)),
                  max((1.-same(c+vec2(0,1)))*smoothstep(.74,.84,f.y),(1.-same(c-vec2(0,1)))*smoothstep(.26,.16,f.y)));
      vec2 u=floor(g/3.); float vent=step(.72,hash(u))*step(.25,fract(g.x/3.))*step(.35,fract(g.y/3.));
      vec3 roof=vec3(.020,.012,.052)+vec3(.018,.010,.04)*vent+vec3(.22,.13,.62)*e;
      float along=mix(vW.x,vW.z,abs(vN.x)); vec2 q=vec2(along*1.6,vW.y*2.2);
      float win=step(.3,fract(q.x))*step(.4,fract(q.y))*step(.5,hash(floor(q)+c));
      vec3 side=vec3(.014,.008,.036)+mix(vec3(.2,.1,.6),vec3(.9,.42,.2),step(.8,hash(floor(q)*1.7)))*win*.7;
      vec2 k=abs(fract(g*.5+.5)-.5);
      vec3 box=mix(vec3(.13,.05,.012),vec3(.9,.42,.07),max(e,smoothstep(.05,.02,abs(k.x-k.y))*vTop))*(.75+.25*sin(uTime*3.+c.x));
      gl_FragColor=vec4(mix(mix(side,roof,vTop),box,crate),1.);
    }`,
};

/** Dessin des rues, vu du ciel : trottoirs en rouge, marquages en vert (lus comme deux couches par le sol). */
function streets(map) {
  const K = 8, c = document.createElement('canvas');
  c.width = W * K; c.height = H * K;
  const p = c.getContext('2d');
  p.fillStyle = '#000'; p.fillRect(0, 0, c.width, c.height);
  p.fillStyle = '#0f0';
  for (const x of AVENUES) for (let z = 0; z < H; z += 2) p.fillRect(x * K + 3, z * K, 2, K * 1.1);
  for (const z of STREETS) for (let x = 0; x < W; x += 2) p.fillRect(x * K, z * K + 3, K * 1.1, 2);
  for (const x of AVENUES) for (const z of STREETS) { // carrefours et passages piétons
    p.fillStyle = '#000'; p.fillRect((x - 2.6) * K, (z - 2.6) * K, 6.2 * K, 6.2 * K);
    p.fillStyle = '#060';
    for (let n = -2; n <= 2.5; n += 0.9) for (const o of [-2.6, 2.9]) { p.fillRect((x + n) * K, (z + o) * K, 3, 6); p.fillRect((x + o) * K, (z + n) * K, 6, 3); }
  }
  p.fillStyle = '#f00';
  map.cells.forEach((v, i) => { if (v === WALL) p.fillRect((i % W) * K - 6, ((i / W) | 0) * K - 6, K + 12, K + 12); });
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
}

/** Charge : un octaèdre serti dans un trépied. Bonus : trois formes, trois couleurs. */
function charge(color) {
  const g = new THREE.Group(), lit = new THREE.MeshBasicMaterial({ color: color.clone().addScalar(0.15) }), dark = new THREE.MeshBasicMaterial({ color: '#160b2c' });
  g.core = new THREE.Mesh(new THREE.OctahedronGeometry(1.05), lit);
  g.core.position.y = 2;
  g.add(g.core);
  for (let k = 0; k < 3; k++) g.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 0.5).translate(1.1, 1, 0).rotateY(k * 2.094), k ? dark : lit));
  return g;
}
function token(kind) {
  const g = new THREE.Group(), lit = new THREE.MeshBasicMaterial({ color: BONUS[kind] }), plate = new THREE.MeshBasicMaterial({ color: BONUS[kind].clone().multiplyScalar(0.12) });
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.3, 6), plate));
  const add = (geo) => g.add(new THREE.Mesh(geo, lit));
  if (kind === 'bombs') add(new THREE.OctahedronGeometry(1.05).translate(0, 0.9, 0));
  if (kind === 'power') { add(new THREE.BoxGeometry(2.7, 0.5, 0.65).translate(0, 0.5, 0)); add(new THREE.BoxGeometry(0.65, 0.5, 2.7).translate(0, 0.5, 0)); }
  if (kind === 'shots') for (const o of [-0.65, 0.65]) add(new THREE.ConeGeometry(0.75, 1.3, 3).rotateX(-Math.PI / 2).translate(0, 0.6, o));
  return g;
}
const scrap = (o) => o.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });

/**
 * Une moto originale et simple : une coque basse à facettes, un pilote couché, feu arrière en V.
 * Elle roule vers +x, posée sur y = 0.
 */
function craft(color) {
  const std = (k, add, rough = 0.42) => new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(k).addScalar(add), metalness: 0.35, roughness: rough, flatShading: true, side: THREE.DoubleSide });
  const shell = std(1, 0.02), dark = std(0.05, 0.03), suit = std(0.55, 0.22, 0.6);
  shell.emissive = color.clone().multiplyScalar(0.55); suit.emissive = color.clone().multiplyScalar(0.25); // lisible de très haut
  const lit = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.15).addScalar(0.02) });
  const hot = new THREE.MeshBasicMaterial({ color: color.clone().addScalar(0.5) });
  const ship = new THREE.Group();
  const add = (geo, mat, parent = ship) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  // Un profil vu de côté, épaissi puis pincé vers le haut.
  const slab = (pts, half, mat, pinch = 0.6) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: half * 2, bevelEnabled: false }).translate(0, 0, -half);
    const p = g.attributes.position, ys = pts.map((q) => q[1]), lo = Math.min(...ys), hi = Math.max(...ys);
    for (let k = 0; k < p.count; k++) p.setZ(k, p.getZ(k) * (1 - (1 - pinch) * (p.getY(k) - lo) / (hi - lo)));
    g.computeVertexNormals();
    return add(g, mat);
  };
  const bar = (a, b, w, mat, h = w) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const m = add(new THREE.BoxGeometry(w, h, A.distanceTo(B)), mat);
    m.position.copy(A).lerp(B, 0.5); m.lookAt(B);
  };
  // Roues octogonales pleines, à trois rayons lumineux.
  const wheels = [[0.92, 0.4, 0.2], [-0.82, 0.48, 0.34]].map(([x, radius, width]) => {
    const w = new THREE.Group();
    w.position.set(x, radius, 0);
    add(new THREE.CylinderGeometry(radius, radius, width, 8).rotateX(Math.PI / 2), dark, w);
    for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(radius * 0.72, 0.06, width + 0.03).translate(radius * 0.4, 0, 0).rotateZ((k * Math.PI * 2) / 3), lit, w);
    ship.add(w);
    return w;
  });
  // Une seule coque, longue et basse, du museau à la selle relevée.
  slab([[1.42, 0.5], [1.02, 0.86], [0.3, 0.98], [-0.3, 0.74], [-1.38, 1.06], [-1.2, 0.72], [-0.5, 0.34], [0.5, 0.3]], 0.27, shell, 0.62);
  // Pilote couché : un buste, un casque.
  slab([[-0.72, 0.86], [-0.3, 0.76], [0.42, 1.0], [0.3, 1.28], [-0.1, 1.3]], 0.23, suit, 0.8);
  add(new THREE.IcosahedronGeometry(0.21, 0).scale(1.3, 1, 0.9).translate(0.5, 1.28, 0), dark);
  for (const z of [-1, 1]) {
    bar([1.36, 0.52, 0.25 * z], [-1.15, 0.72, 0.27 * z], 0.05, lit);  // trait de flanc
    bar([-1.38, 0.98, 0.04 * z], [-1.42, 1.22, 0.3 * z], 0.08, hot);  // feu en V
  }
  ship.position.x = -1.7; // le nez touche l'obstacle au moment du choc, pas avant
  const root = new THREE.Group();
  root.add(ship);
  return { root, ship, wheels };
}

export class View {
  constructor(canvas, { adaptive = true } = {}) {
    this.adaptive = adaptive;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(VOID);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
    this.scene.add(new THREE.HemisphereLight('#a99bff', '#2a0f45', 2.4));
    const key = new THREE.DirectionalLight('#ffffff', 2.6);
    key.position.set(-12, 30, 14);
    this.scene.add(key);

    this.time = 0; this.blend = 0; this.want = 0; this.shake = 0; this.reveal = 0;
    this.eye = new THREE.Vector3(); this.look = new THREE.Vector3();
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
    this.small = Math.min(innerWidth, innerHeight) < 500;
    this.frame();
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
      uMap: { value: this.map }, uStreet: { value: null }, uCity: { value: 0 }, uTime: { value: 0 }, uReveal: { value: 0 },
      uHead: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uHeadCol: { value: Array.from({ length: 4 }, () => new THREE.Color()) },
      uRip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 9, 0)) },
      uRipCol: { value: Array.from({ length: RIPPLES }, () => new THREE.Color()) },
    };
    this.nextRip = 0;
    this.mask = new THREE.DataTexture(new Uint8Array(W * H), W, H, THREE.RedFormat);
    this.maskU = { value: this.mask };
    this.props = new Map(); // bombes, souffles et bonus affichés, par objet du moteur
    this.beams = [];
    const geo = new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2);
    this.scene.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...FLOOR, uniforms: this.floorU })));
    // Le plateau : une dalle épaisse, un rebord bas et une arête lumineuse.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 3, H + 1.6), new THREE.MeshStandardMaterial({ color: '#150a2b', roughness: 0.6, metalness: 0.3 }));
    slab.position.y = -1.53;
    this.scene.add(slab);
    const rim = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9a6bff').multiplyScalar(1.15) });
    const wall = new THREE.MeshStandardMaterial({ color: '#1d0f3a', roughness: 0.5, metalness: 0.4 });
    for (const [w, d, x, z] of [[W + 1.6, 0.8, 0, H / 2 + 0.4], [W + 1.6, 0.8, 0, -H / 2 - 0.4], [0.8, H, W / 2 + 0.4, 0], [0.8, H, -W / 2 - 0.4, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, d), wall);
      b.position.set(x, 0.75, z);
      const l = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w - 0.6, 0.14), 0.08, Math.max(d - 0.6, 0.14)), rim);
      l.position.set(x, 1.53, z);
      this.scene.add(b, l);
    }
  }

  /** Le gouffre : basses près du plateau, les colonnes deviennent des tours géantes vers l'horizon. */
  buildAbyss() {
    const spots = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let x = -330; x <= 330; x += 11) for (let z = -310; z <= 310; z += 11) {
      const out = Math.max(Math.abs(x) - W / 2, Math.abs(z) - H / 2);
      if (out < 5 || rnd() < 0.12) continue;
      const far = Math.min(1, Math.max(0, (out - 26) / 200));
      const giant = out > 60 && rnd() < 0.07;
      const top = -12 + rnd() * 9 + far * (12 + rnd() * 52) + (giant ? 40 + rnd() * 70 : 0);
      const size = giant ? 9 + rnd() * 7 : 4 + rnd() * 5;
      spots.push([x + rnd() * 5, out < 26 ? Math.min(top, -3) : top, z + rnd() * 5, size, size * (0.7 + rnd() * 0.6), rnd()]);
    }
    const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { uHaze: { value: HAZE }, uVoid: { value: VOID } },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uHaze,uVoid;
        void main(){ float h=vD.y; float g=exp(-abs(h)*(h>0.?5.5:14.)); float band=smoothstep(.93,1.,sin(h*150.))*exp(-abs(h-.12)*14.)*step(0.,h);
          gl_FragColor=vec4(mix(uVoid,uHaze,g)+uHaze*band*.5,1.); }`,
    }));
    this.scene.add(sky);
    this.abyssU = { uTime: { value: 0 }, uVoid: { value: VOID }, uHaze: { value: HAZE } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.abyssU,
      vertexShader: `attribute float aRnd; varying vec3 vL; varying vec3 vW; varying float vTop; varying float vRnd;
        void main(){ vL=position; vTop=step(.5,normal.y); vRnd=aRnd; vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vL; varying vec3 vW; varying float vTop; varying float vRnd; uniform float uTime; uniform vec3 uVoid,uHaze;
        void main(){
          float edge=max(smoothstep(.46,.485,abs(vL.x)),smoothstep(.46,.485,abs(vL.z))), crown=smoothstep(-.0035,-.002,vL.y);
          vec2 q=vec2((vW.x+vW.z)*.8,vW.y*.55), cell=floor(q), f=fract(q);
          float on=fract(sin(dot(cell,vec2(12.9,78.2))+vRnd*90.)*43758.5);
          float px=fwidth(q.x)+fwidth(q.y);
          float slit=mix(step(.25,f.x)*step(.45,f.y)*step(.72,on)*(.5+on),.11,clamp(px*1.3,0.,1.));
          vec3 body=vec3(.012,.005,.035);
          vec3 c=mix(body+mix(vec3(.30,.12,.85),vec3(.95,.42,.30),step(.93,on))*slit*.42+vec3(.13,.05,.42)*crown, body*1.6+vec3(.13,.05,.42)*edge*(.5+.5*sin(uTime*.8+vRnd*40.)), vTop);
          float deep=smoothstep(0.,-30.,vW.y), far=1.-exp(-pow(distance(vW,cameraPosition)/230.,2.));
          gl_FragColor=vec4(mix(mix(c,uVoid*.5,deep),uHaze*.8,far),1.); }`,
    });
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(spots.map((s) => s[5])), 1));
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, y, z, w, d], i) => mesh.setMatrixAt(i, m.makeScale(w, 160, d).setPosition(x, y, z)));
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
    this.mask.image.data = game.grid;
    this.mask.needsUpdate = true;
    this.loadCity(game.map);
    let foe = 0;
    this.riders = game.riders.map((g) => {
      const color = g.team === 0 ? HERO : FOES[foe++ % FOES.length];
      const { root, ship, wheels } = craft(color);
      const geo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0);
      const seg = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEG * 2), 2);
      geo.setAttribute('aSeg', seg);
      const mat = new THREE.ShaderMaterial({ ...RIBBON, transparent: true, depthWrite: false, uniforms: { uCol: { value: color }, uTime: { value: 0 }, uHead: { value: 0 }, uDead: { value: 0 }, uTail: { value: 0 }, uMask: this.maskU, uMine: { value: g.id + 1 } } });
      const wall = new THREE.InstancedMesh(geo, mat, MAX_SEG);
      wall.frustumCulled = false; wall.count = 0;
      this.scene.add(root, wall);
      return { g, root, ship, wheels, wall, seg, color, yaw: -g.dir * Math.PI / 2, bank: 0, erased: 0, done: 0, base: 0, dead: 0, x: wx(g.x), z: wz(g.z) };
    });
  }

  loadCity(map) {
    for (const o of this.props.values()) { this.scene.remove(o); scrap(o); }
    for (const b of this.beams) { this.scene.remove(b); scrap(b); }
    this.props.clear(); this.beams = [];
    if (this.city) { this.scene.remove(this.city); scrap(this.city); this.city.dispose(); this.city = null; }
    this.floorU.uStreet.value?.dispose();
    this.floorU.uStreet.value = map ? streets(map) : null;
    this.floorU.uCity.value = map ? 1 : 0;
    if (!map) return;
    const list = [...map.cells.keys()].filter((i) => map.cells[i]);
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    geo.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((i) => [map.height[i], map.cells[i]])), 2));
    this.city = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ ...CITY, uniforms: { uMask: this.maskU, uTime: this.floorU.uTime, uReveal: this.floorU.uReveal } }), list.length);
    this.city.frustumCulled = false;
    const m = new THREE.Matrix4();
    this.slot = new Map(list.map((i, k) => [i, k]));
    list.forEach((i, k) => this.city.setMatrixAt(k, m.makeScale(1, map.height[i], 1).setPosition(wx(i % W), 0, wz((i / W) | 0))));
    this.scene.add(this.city);
  }

  /** Bombes, souffles et bonus : un objet affiché par objet du moteur. */
  drawProps() {
    const { bombs, blasts, items, time } = this.game, live = new Set([...bombs, ...blasts, ...items]);
    for (const [k, o] of this.props) if (!live.has(k)) { this.scene.remove(o); scrap(o); this.props.delete(k); }
    const get = (k, make) => { if (!this.props.has(k)) { const o = make(); this.props.set(k, o); this.scene.add(o); } return this.props.get(k); };
    for (const b of bombs) {
      const o = get(b, () => charge(this.riders[b.id].color)), left = Math.max(0, b.at - time);
      o.position.set(wx(b.x), 0, wz(b.z));
      o.core.scale.setScalar(1 + 0.35 * Math.abs(Math.sin(18 / (left + 0.45)))); // bat de plus en plus vite
      o.core.rotation.y = time * 5;
    }
    for (const it of items) {
      const o = get(it, () => token(it.kind));
      o.position.set(wx(it.x), 0.5 + Math.sin(this.time * 4 + it.x) * 0.2, wz(it.z));
      o.rotation.y = this.time * 1.5;
    }
    // Souffle : quatre murs faits du même ruban que les motos.
    for (const b of blasts) {
      const o = get(b, () => {
        const geo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0), wide = 0.85, m = new THREE.Matrix4();
        geo.setAttribute('aSeg', new THREE.InstancedBufferAttribute(new Float32Array(b.arms.flatMap((n) => [0, n + 0.5])), 2));
        const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ ...RIBBON, transparent: true, depthWrite: false, uniforms: { uCol: { value: this.riders[b.id].color }, uTime: { value: 0 }, uHead: { value: 0 }, uDead: { value: 0 }, uTail: { value: 0 }, uMask: this.maskU, uMine: { value: BLAST + b.id } } }), 4);
        b.arms.forEach((n, d) => mesh.setMatrixAt(d, m.makeRotationY(-d * Math.PI / 2).multiply(new THREE.Matrix4().makeScale(n + 0.5, 2.1, wide)).setPosition(wx(b.x), 0.03, wz(b.z))));
        mesh.frustumCulled = false;
        return mesh;
      });
      const u = o.material.uniforms, age = (time - b.start) / (b.at - b.start);
      u.uTime.value = -this.time;
      u.uDead.value = age < 0.12 ? 0.5 - age * 4 : Math.max(0, (age - 0.6) * 2);
    }
    this.beams = this.beams.filter((b) => {
      b.scale.y = b.scale.z = Math.max(0.01, 1 - (this.time - b.born) / 0.22);
      if (this.time - b.born < 0.22) return true;
      this.scene.remove(b); scrap(b);
      return false;
    });
  }

  /** Réagit aux événements du moteur. */
  on(e) {
    const r = this.riders[e.id];
    if (e.type === 'raze') {
      const x = wx(e.i % W), z = wz((e.i / W) | 0), k = e.id === undefined ? this.slot.get(e.i) : -1;
      const crate = k >= 0 && this.game.map.cells[e.i] === CRATE, color = k < 0 ? r.color : crate ? BONUS.bombs : new THREE.Color('#6a45d8');
      if (k >= 0) { this.city.setMatrixAt(k, new THREE.Matrix4().makeScale(0, 0, 0)); this.city.instanceMatrix.needsUpdate = true; }
      for (let n = 0; n < 7; n++) this.cube(x, Math.random() * 2, z, (Math.random() - 0.5) * 9, 3 + Math.random() * 8, (Math.random() - 0.5) * 9, 0.25 + Math.random() * 0.35, 0.6 + Math.random() * 0.7, color);
    }
    if (e.type === 'blast') {
      const x = wx(e.x), z = wz(e.z);
      this.ripple(x, z, 1.1, r.color);
      if (!calm) this.shake = Math.max(this.shake, 0.6);
      for (let n = 0; n < 60; n++) { const a = Math.random() * 6.283, v = 4 + Math.random() * 13; this.cube(x, 1, z, Math.cos(a) * v, 4 + Math.random() * 9, Math.sin(a) * v, 0.2 + Math.random() * 0.35, 0.5 + Math.random() * 0.7, r.color); }
    }
    if (e.type === 'shot') {
      const len = Math.abs(e.tx - e.x) + Math.abs(e.tz - e.z), beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 0.7).translate(len / 2, 0, 0), new THREE.MeshBasicMaterial({ color: r.color.clone().addScalar(0.45) }));
      beam.position.set(wx(e.x), 1.1, wz(e.z)); beam.rotation.y = -r.g.dir * Math.PI / 2; beam.born = this.time;
      this.scene.add(beam); this.beams.push(beam);
      this.ripple(wx(e.tx), wz(e.tz), 0.6, r.color);
    }
    if (e.type === 'take') {
      this.ripple(wx(e.x), wz(e.z), 0.6, BONUS[e.kind]);
      for (let n = 0; n < 16; n++) this.cube(wx(e.x), 0.8, wz(e.z), (Math.random() - 0.5) * 8, 4 + Math.random() * 6, (Math.random() - 0.5) * 8, 0.25, 0.6, BONUS[e.kind]);
    }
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
      const cells = r.g.cells.slice(r.g.tail).filter((c) => c >= 0), stride = Math.max(1, Math.ceil(cells.length / 500));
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
    r.bank += (turn * 0.62 - r.bank) * (1 - Math.exp(-dt * 14));
    r.root.visible = g.alive && this.reveal > 46;
    const born = Math.min(1, Math.max(0, (this.reveal - 46) / 16));
    r.root.position.set(r.x, (1 - born) * 9, r.z);
    r.root.rotation.y = r.yaw;
    r.ship.rotation.x = -r.bank;
    if (g.alive) for (const w of r.wheels) w.rotation.z -= dt * (g.boosting ? 26 : 15) * (this.rolling ? 1 : 0);
    r.ship.scale.setScalar(this.small ? 2.4 : 1.95);
    r.ship.rotation.z = g.boosting ? 0.07 : 0; // l'avant se lève à l'accélération
    if (g.boosting) this.cube(r.x - dx * 2, 0.5, r.z - dz * 2, -dx * 6 + (Math.random() - 0.5) * 3, Math.random() * 2, -dz * 6 + (Math.random() - 0.5) * 3, 0.16, 0.35, r.color);

    // Ruban : un pavé par ligne droite ; seul le dernier change.
    const p = g.points, n = Math.min(p.length, MAX_SEG), m = r.wall.instanceMatrix.array;
    for (let s = Math.max(0, r.done); s < n; s++) {
      const a = p[s], b = p[s + 1], [ux, uz] = DIRS[a.dir];
      const len = b ? Math.abs(b.x - a.x) + Math.abs(b.z - a.z) : Math.max(0, Math.abs(g.x - a.x) + Math.abs(g.z - a.z) + g.t - 3.4);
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

    for (; r.erased < g.tail; r.erased++) {
      const c = g.cells[r.erased];
      if (g.alive && c >= 0 && r.erased % 2) this.cube(wx(c % W), 0.6, wz((c / W) | 0), (Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2, 0.26, 0.7, r.color);
    }
    r.wall.material.uniforms.uTail.value = g.tail ? g.tail + (g.alive ? g.t : 0) : 0;

    this.floorU.uHead.value[i].set(r.x, r.z, r.root.visible ? (g.boosting ? 1.5 : 0.9) : 0, 0);
    this.floorU.uHeadCol.value[i].copy(r.color);
  }

  /** Lumière des rubans et des souffles posée sur le sol. */
  glow() {
    const { grid } = this.game, p = this.pixels;
    for (let i = 0, q = 0; i < grid.length; i++, q += 4) {
      const v = grid[i], r = v && v < CRATE ? this.riders[v >= BLAST ? v - BLAST : v - 1] : null;
      const f = r ? 255 * (v >= BLAST ? 1 : 1 - r.dead) : 0;
      p[q] = f && r.color.r * f; p[q + 1] = f && r.color.g * f; p[q + 2] = f && r.color.b * f;
    }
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

  /** En portrait, la grille est tournée d'un quart de tour : l'est est en haut de l'écran. */
  get tall() { return this.camera.aspect < 1; }

  /** Recul nécessaire pour voir toute la grille, avec de la place pour l'affichage. */
  frame() {
    const cam = this.camera, tall = this.tall, tilt = 1.2, p = new THREE.Vector3();
    cam.fov = 34; cam.updateProjectionMatrix();
    let near = 40, far = 500;
    for (let n = 0; n < 22; n++) {
      const d = (near + far) / 2, back = Math.cos(tilt) * d;
      cam.position.set(tall ? -back : 0, Math.sin(tilt) * d, tall ? 0 : back);
      cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      const fits = [-1, 1].every((x) => [-1, 1].every((z) => { p.set(x * (W / 2 + 1), 0, z * (H / 2 + 1)).project(cam); return Math.abs(p.x) < 0.96 && Math.abs(p.y) < (tall ? 0.8 : 0.88); }));
      if (fits) far = d; else near = d;
    }
    this.top = [tall ? -Math.cos(tilt) * far : 0, Math.sin(tilt) * far, tall ? 0 : Math.cos(tilt) * far];
  }

  /** Caméra : 0 = accueil, tournante ; 1 = jeu, fixe au-dessus de toute la grille. */
  aim(dt) {
    const cam = this.camera, tall = this.tall;
    this.blend += (this.want - this.blend) * (1 - Math.exp(-dt * 2.6));
    if (Math.abs(this.want - this.blend) < 0.001) this.blend = this.want;
    const k = ease(this.blend), mix = (u, v) => u + (v - u) * k;
    const a = 0.55 + Math.sin(this.time * 0.07) * 0.5, far = tall ? 112 : 70;
    this.eye.set(mix(Math.sin(a) * far, this.top[0]), mix(tall ? 58 : 30, this.top[1]), mix(Math.cos(a) * far, this.top[2]));
    this.look.set(mix(tall ? 0 : -14, 0), mix(tall ? 12 : 3, 0), 0);
    this.shake = Math.max(0, this.shake - dt * 2);
    const s = this.shake * this.shake;
    this.eye.x += Math.sin(this.time * 71) * s; this.eye.z += Math.sin(this.time * 59 + 2) * s;
    const fov = mix(38, 34);
    if (Math.abs(fov - cam.fov) > 0.001) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.position.copy(this.eye); cam.lookAt(this.look);
  }

  /** dt : temps de jeu (ralenti compris) ; real : temps réel, pour la caméra et la mesure de fluidité. */
  render(dt, real) {
    this.rolling = this.game.time > 0 && !this.game.over;
    this.time += dt;
    this.reveal = Math.min(80, this.reveal + real * 48);
    const u = this.floorU;
    u.uTime.value = this.abyssU.uTime.value = this.time;
    u.uReveal.value = this.reveal;
    for (const r of u.uRip.value) r.z += dt;
    for (let i = this.riders.length; i < 4; i++) u.uHead.value[i].z = 0;
    this.riders.forEach((r, i) => this.drawRider(r, i, dt));
    this.drawProps();
    this.glow();
    this.mask.needsUpdate = true;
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
