"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// One tile at its true size and thickness, turning slowly: the catalogue's close-up on its face, the body colour on
// its edges, an unglazed back, and a surface that shines as its finish does. "Laid" shows a few of them set with
// grout, the photo turned and flipped tile to tile as a real floor varies.

export type TileSpec = { image: string | null; widthCm: number; heightCm: number; thicknessMm: number; finish: string; base: string | null };

// how glossy each finish reads: roughness, and a clear coat for polished glaze
function surface(finish: string) {
  const f = finish.toLowerCase();
  if (/polish|gloss|lucid|lux/.test(f)) return { roughness: 0.06, clearcoat: 1 };
  if (/lappat|semi|satin|silk/.test(f)) return { roughness: 0.28, clearcoat: 0.4 };
  if (/honed|soft/.test(f)) return { roughness: 0.45, clearcoat: 0 };
  if (/struct|grip|anti|r1[01]|textur|rough|bush/.test(f)) return { roughness: 0.92, clearcoat: 0 };
  return { roughness: 0.68, clearcoat: 0 };
}

// "162x324", "60 × 120 cm", "600x1200 mm" -> centimetres
export function parseSize(s: string | undefined): [number, number] | null {
  const m = s?.match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
  if (!m) return null;
  let [a, b] = [Number(m[1].replace(",", ".")), Number(m[2].replace(",", "."))];
  if (/mm/i.test(s!) || Math.max(a, b) > 400) { a /= 10; b /= 10; }
  return a > 0 && b > 0 ? [a, b] : null;
}

export default function Tile3D({ spec, laid }: { spec: TileSpec; laid: boolean }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = box.current!;
    const dark = matchMedia("(prefers-color-scheme: dark)").matches || document.documentElement.dataset.theme === "dark";
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    R.setPixelRatio(Math.min(2, devicePixelRatio));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.88;
    host.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(R);
    const envRT = pm.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture; scene.environmentIntensity = 0.7;
    scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x2a2622 : 0xd9cfbf, 0.4));
    const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.radius = 6;
    scene.add(sun, sun.target);

    // metres; a tile is drawn at its real proportions, thin edge and all
    const w = spec.widthCm / 100, h = spec.heightCm / 100, t = Math.max(0.003, spec.thicknessMm / 1000);
    const big = Math.max(w, h);
    const { roughness, clearcoat } = surface(spec.finish);
    const body = new THREE.Color(spec.base && /^#[0-9a-f]{6}$/i.test(spec.base) ? spec.base : "#D8D2C8");
    const edgeM = new THREE.MeshStandardMaterial({ color: body.clone().multiplyScalar(0.92), roughness: 0.75 });
    const backM = new THREE.MeshStandardMaterial({ color: new THREE.Color("#C9C1B4").lerp(body, 0.3), roughness: 0.95 });
    const faceM = new THREE.MeshPhysicalMaterial({ color: spec.image ? 0xffffff : body, roughness, clearcoat, clearcoatRoughness: 0.08, envMapIntensity: 1 });
    const textures: THREE.Texture[] = [];
    // the photo covers the face without stretching: cropped to the tile's proportions from its middle
    const faceFor = (rot: number, flip: boolean) => {
      if (!spec.image) return faceM;
      const m = faceM.clone();
      new THREE.TextureLoader().setCrossOrigin("anonymous").load(spec.image, (tx) => {
        tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = R.capabilities.getMaxAnisotropy();
        const img = tx.image as { width: number; height: number };
        const tileA = w / h, imgA = img.width / img.height;
        tx.center.set(0.5, 0.5);
        if (imgA > tileA) tx.repeat.set(tileA / imgA, 1); else tx.repeat.set(1, imgA / tileA);
        tx.rotation = rot; if (flip) tx.repeat.x *= -1;
        m.map = tx; m.needsUpdate = true; textures.push(tx);
      });
      return m;
    };
    // a box whose top is the face; its six sides come in the order +x, -x, +y (face), -y (back), +z, -z
    const tile = (rot = 0, flip = false) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, t, h), [edgeM, edgeM, faceFor(rot, flip), backM, edgeM, edgeM]);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };

    const group = new THREE.Group(); scene.add(group);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(big * 12, big * 12), new THREE.ShadowMaterial({ opacity: dark ? 0.45 : 0.18 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const cam = new THREE.PerspectiveCamera(30, 1, big / 100, big * 40);
    let spin = true;
    if (!laid) {
      // the single tile stands tipped toward the viewer, turning slowly, so face, edge and back all show
      const one = tile(); one.rotation.x = 0.95; group.add(one);
      group.position.y = big * 0.62;
      ground.position.y = 0;
      cam.position.set(0, big * 1.05, big * 3.6);
      sun.position.set(big * 1.2, big * 2.6, big * 1.6); sun.target.position.set(0, 0, 0);
    } else {
      // a patch of floor: three by three (two by two for big slabs), 3 mm joints, each tile turned or flipped
      const n = big > 1.4 ? 2 : 3, gap = 0.004;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const tl = tile(((i * 7 + j * 3) % 2) * Math.PI, (i + j) % 3 === 1);
        tl.position.set((i - (n - 1) / 2) * (w + gap), t / 2, (j - (n - 1) / 2) * (h + gap));
        group.add(tl);
      }
      const grout = new THREE.Mesh(new THREE.PlaneGeometry(n * (w + gap), n * (h + gap)), new THREE.MeshStandardMaterial({ color: new THREE.Color("#BDB6AA").lerp(body, 0.35), roughness: 1 }));
      grout.rotation.x = -Math.PI / 2; grout.position.y = 0.0005; grout.receiveShadow = true; group.add(grout);
      const span = n * Math.max(w, h);
      cam.position.set(span * 0.7, span * 1.25, span * 1.55);
      sun.position.set(span * 0.8, span * 2, span * 0.6); sun.target.position.set(0, 0, 0);
    }
    Object.assign(sun.shadow.camera, { left: -big * 3, right: big * 3, top: big * 3, bottom: -big * 3, near: big / 50, far: big * 12 });
    const ctl = new OrbitControls(cam, R.domElement);
    ctl.target.set(0, laid ? 0 : big * 0.5, 0); ctl.enableDamping = true; ctl.enablePan = false;
    ctl.minDistance = big * 0.6; ctl.maxDistance = big * 8; ctl.maxPolarAngle = Math.PI * 0.49;
    // turning stops once someone takes hold of it
    ctl.addEventListener("start", () => { spin = false; });

    const resize = () => { const cw = host.clientWidth, ch = host.clientHeight; R.setSize(cw, ch, false); cam.aspect = cw / ch; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (spin && !reduce) group.rotation.y += dt * (laid ? 0.08 : 0.35);
      ctl.update(); R.render(scene, cam);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      textures.forEach((x) => x.dispose()); envRT.dispose(); pm.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
      R.dispose(); R.forceContextLoss(); host.replaceChildren();
    };
  }, [spec.image, spec.widthCm, spec.heightCm, spec.thicknessMm, spec.finish, spec.base, laid]);

  return <div className="tile3d" ref={box} role="img" aria-label={`3D view of the tile, ${spec.widthCm} by ${spec.heightCm} cm, ${spec.thicknessMm} mm thick, ${spec.finish}. Drag to turn it.`} />;
}
