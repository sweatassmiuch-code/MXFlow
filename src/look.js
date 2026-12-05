import * as THREE from 'three';

// ------------------------------------------------------------------ Lichtbild
// Abendsonne tief ueber der Arena: lange Schatten, warmes Gegenlicht, kuehle
// Himmelsreflexe. Der Himmel ist eine Kuppel mit Sonnenscheibe und Wolkenband,
// aus ihr wird zusaetzlich die Umgebungskarte (IBL) fuer Metall und Lack gebaut.
export const SUN_DIR = new THREE.Vector3(0.36, 0.82, 0.30).normalize();

const SKY = {
  zenith: new THREE.Color('#1f5aa8'),
  mid: new THREE.Color('#6e9fd0'),
  horizon: new THREE.Color('#d7e3ea'),
  ground: new THREE.Color('#64734a'),
  sun: new THREE.Color('#fff8e8'),
};

const SKY_VERT = [
  'varying vec3 vDir;',
  'void main() {',
  '  vDir = position;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}',
].join('\n');

const SKY_FRAG = [
  'uniform vec3 uZenith, uMid, uHorizon, uGround, uSunCol, uSunDir;',
  'varying vec3 vDir;',
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }',
  'float noise(vec2 p) {',
  '  vec2 i = floor(p), f = fract(p);',
  '  f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),',
  '             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}',
  'void main() {',
  '  vec3 d = normalize(vDir);',
  '  float h = d.y;',
  '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));',
  '  col = mix(col, uZenith, smoothstep(0.18, 0.78, h));',
  '  col = mix(uGround, col, smoothstep(-0.10, 0.015, h));',
  '  float sd = max(dot(d, uSunDir), 0.0);',
  '  col += uSunCol * pow(sd, 2200.0) * 7.0;',
  '  col += uSunCol * pow(sd, 44.0) * 0.30;',
  '  col += uSunCol * pow(sd, 6.0) * 0.10;',
  '  vec2 uv = d.xz / max(0.14, h + 0.14) * 0.85;',
  '  float cl = noise(uv * 1.7) * 0.62 + noise(uv * 3.9) * 0.30 + noise(uv * 8.3) * 0.14;',
  '  float band = smoothstep(0.015, 0.15, h) * (1.0 - smoothstep(0.30, 0.64, h));',
  '  col = mix(col, col * 0.74 + uSunCol * 0.34, band * smoothstep(0.44, 0.86, cl) * 0.6);',
  '  col += (hash(gl_FragCoord.xy) - 0.5) * 0.006;',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: SKY.zenith.clone() },
      uMid: { value: SKY.mid.clone() },
      uHorizon: { value: SKY.horizon.clone() },
      uGround: { value: SKY.ground.clone() },
      uSunCol: { value: SKY.sun.clone() },
      uSunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

export function setupSky(scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 24), skyMaterial());
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.castShadow = false;
  dome.receiveShadow = false;
  scene.add(dome);
  scene.fog = new THREE.Fog(0xc4d1d8, 105, 520);
  return dome;
}

// Umgebungskarte: dieselbe Kuppel einmal in die PMREM-Kette gerendert, damit
// Chrom, Alu und Lack echte Reflexe statt flacher Farbe zeigen.
export function buildEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMaterial());
  dome.material.depthTest = true;
  envScene.add(dome);
  // dunkler Boden unter dem Horizont, sonst spiegelt Metall den Himmel von unten
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(49, 32),
    new THREE.MeshBasicMaterial({ color: 0x4a3b2a, side: THREE.DoubleSide })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.2;
  envScene.add(ground);
  const tex = pmrem.fromScene(envScene, 0, 0.5, 200).texture;
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  ground.geometry.dispose();
  ground.material.dispose();
  return tex;
}

export function setupLighting(scene) {
  const hemi = new THREE.HemisphereLight(0xd7e7fb, 0x6b7948, 0.95);
  scene.add(hemi);

  // 1024er Schattenkarte ueber 36 m: gleiche Schaerfe wie vorher, ein Viertel
  // der Fuellkosten im Schatten-Durchlauf.
  const sun = new THREE.DirectionalLight(0xfff3e0, 3.15);
  sun.position.copy(SUN_DIR).multiplyScalar(70);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -22; c.right = 22; c.top = 22; c.bottom = -22;
  c.near = 1; c.far = 150;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  // kuehles Gegenlicht von der Gegenseite haelt die Schattenseite lesbar
  const fill = new THREE.DirectionalLight(0xa8cbee, 0.38);
  fill.position.set(-SUN_DIR.x * 50, 24, -SUN_DIR.z * 50);
  scene.add(fill);

  // warmes Streiflicht von unten gegen die Flutlichtanlage
  const bounce = new THREE.DirectionalLight(0xffd9a0, 0.15);
  bounce.position.set(0, -1, 0);
  scene.add(bounce);

  return { sun, hemi, fill };
}

// Weicher Lichtkranz fuer Flutlichter und Lampen (kein Postprocessing noetig).
export function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,246,224,1)');
  grd.addColorStop(0.25, 'rgba(255,232,190,0.55)');
  grd.addColorStop(0.6, 'rgba(255,214,150,0.16)');
  grd.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
