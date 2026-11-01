// Realism layer shared by the build-stage hero and the finishes plan:
// image-based reflections, ambient occlusion and photo tile faces.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// The old renderer measured light without the physical π factor; multiplying keeps the prototype's balance.
export const LUX = Math.PI;

// A soft studio room baked into a reflection map: polished stone, glass and water pick up highlights.
export function addEnvironment(renderer, scene, intensity = 0.4) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const rt = pmrem.fromScene(room, 0.04);
  room.dispose(); pmrem.dispose();
  scene.environment = rt.texture;
  scene.environmentIntensity = intensity;
  return rt;
}

// Ambient occlusion where corners and furniture meet the floor. Skipped on small screens and for reduced motion.
export function makePost(renderer, scene, camera) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || window.innerWidth < 900) return null;
  const composer = new EffectComposer(renderer);
  const rp = new RenderPass(scene, camera);
  const ao = new GTAOPass(scene, camera, 1, 1);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1 });
  ao.blendIntensity = 0.85;
  composer.addPass(rp); composer.addPass(ao); composer.addPass(new OutputPass());
  return {
    render(cam) { if (rp.camera !== cam) { rp.camera = cam; ao.camera = cam; } composer.render(); },
    setSize(w, h) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); },
    dispose() { composer.dispose(); },
  };
}

// Loads catalogue surface photos before the plan builds, so tile textures can draw from them.
export function preloadImages(urls, timeout = 6000) {
  const out = {};
  const one = (url) => new Promise((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(done, timeout);
    img.onload = () => { clearTimeout(t); out[url] = img; done(); };
    img.onerror = () => { clearTimeout(t); done(); };
    img.src = url;
  });
  return Promise.all([...new Set(urls.filter(Boolean))].map(one)).then(() => out);
}
