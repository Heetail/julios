// Ljus, himmel och efterbehandling.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

export const QUALITY = {
  low: { name: 'Låg', ratio: 0.8, shadows: 0, post: false, ao: false },
  medium: { name: 'Medel', ratio: 1, shadows: 2048, post: true, ao: false },
  high: { name: 'Hög', ratio: 1, shadows: 4096, post: true, ao: true },
  ultra: { name: 'Ultra', ratio: 2, shadows: 4096, post: true, ao: true }
};

// Lite varmare färger och mörkare hörn, som en kamera.
const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = mix(vec3(dot(t.rgb, vec3(.299,.587,.114))), t.rgb, 1.12);
      c = (c - .5) * 1.07 + .5;
      c *= vec3(1.03, 1.0, .96);
      c *= 1.0 - .38 * smoothstep(.35, .85, distance(vUv, vec2(.5)));
      gl_FragColor = vec4(c, t.a);
    }`
};

export function createLighting(renderer, scene, center) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.55;
  const sunDirection = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(48), THREE.MathUtils.degToRad(55));

  const sky = new Sky();
  sky.scale.setScalar(900);
  const u = sky.material.uniforms;
  u.turbidity.value = 2.5;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.002;
  u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(sunDirection);

  // Himlen används också för reflektioner i metall.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyScene = new THREE.Scene();
  skyScene.add(sky);
  scene.environment = pmrem.fromScene(skyScene, 0.02).texture;
  scene.environmentIntensity = 0.18;
  scene.add(sky);
  scene.fog = new THREE.Fog('#b9ab90', 55, 190);

  scene.add(new THREE.HemisphereLight('#bcd4ff', '#8a6a44', 0.5));
  const sun = new THREE.DirectionalLight('#ffe2b0', 3.0);
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(sunDirection, 95);
  Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 66, bottom: -66, near: 1, far: 190 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  return sun;
}

export function createPipeline(renderer, scene, camera, sun) {
  let composer = null, quality = QUALITY.high, width = 1, height = 1;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  function build() {
    composer?.passes.forEach(pass => pass.dispose?.());
    composer?.dispose();
    composer = null;
    renderer.setPixelRatio(Math.min(quality.ratio, window.devicePixelRatio >= 2 ? 2 : quality.ratio));
    renderer.setSize(width, height, false);
    if (!quality.post) return;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    if (quality.ao) {
      const ao = new GTAOPass(scene, camera, width, height);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
      ao.blendIntensity = 0.9;
      composer.addPass(ao);
    }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.1, 0.3, 3.2));
    composer.addPass(new OutputPass());
    composer.addPass(new ShaderPass(Grade));
    composer.addPass(new SMAAPass());
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
  }

  return {
    setQuality(id) {
      quality = QUALITY[id] || QUALITY.high;
      renderer.shadowMap.enabled = quality.shadows > 0;
      sun.castShadow = quality.shadows > 0;
      sun.shadow.mapSize.setScalar(quality.shadows || 512);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      scene.traverse(object => { if (object.material) object.material.needsUpdate = true; });
      build();
    },
    resize(w, h) {
      if (w === width && h === height) return;
      width = w;
      height = h;
      camera.aspect = w / h;
      build();
    },
    render() { if (composer) composer.render(); else renderer.render(scene, camera); }
  };
}
