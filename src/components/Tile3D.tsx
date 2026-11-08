"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { tileCanvas } from "@/lib/tileFit";

// A tile at its true size and thickness: the catalogue's close-up on its face, the body colour on its edges, an
// unglazed back, and a surface that shines as its finish does. It can turn on its own, or be shown where it would
// go (a floor, a wall, a ceiling, a desk or worktop) under the light of the room: daylight, warm, cool or evening.
// Several tiles are set with grout, the photo turned and flipped tile to tile as real tiling varies. The photo is
// fitted to one tile first (see tileFit): turned to lie as the size is listed, page margins trimmed, and from a laid
// sample the middle tile only.

export type TileSpec = { image: string | null; sampleTiles?: [number, number] | null; widthCm: number; heightCm: number; thicknessMm: number; finish: string; base: string | null };
export type TilePlace = "turn" | "floor" | "wall" | "ceiling" | "worktop";
export type TileLight = "day" | "warm" | "cool" | "evening";
export const PLACE_LABEL: Record<TilePlace, string> = { turn: "Turning", floor: "Floor", wall: "Wall", ceiling: "Ceiling", worktop: "Desk or worktop" };
export const LIGHT_LABEL: Record<TileLight, string> = { day: "Daylight", warm: "Warm", cool: "Cool", evening: "Evening" };

// how glossy each finish reads: roughness, and a clear coat for polished glaze
function surface(finish: string) {
  const f = finish.toLowerCase();
  if (/polish|gloss|lucid|lux/.test(f)) return { roughness: 0.06, clearcoat: 1 };
  if (/lappat|semi|satin|silk/.test(f)) return { roughness: 0.28, clearcoat: 0.4 };
  if (/honed|soft/.test(f)) return { roughness: 0.45, clearcoat: 0 };
  if (/struct|grip|anti|r1[01]|textur|rough|bush/.test(f)) return { roughness: 0.92, clearcoat: 0 };
  return { roughness: 0.68, clearcoat: 0 };
}

// the colour and strength of each kind of light: daylight about 5500 K, warm lamps about 2700 K, cool white about
// 6500 K, evening a low warm key with dim blue fill
const LIGHTS: Record<TileLight, { key: number; keyI: number; sky: number; skyI: number; env: number; exposure: number }> = {
  day: { key: 0xfff4e6, keyI: 2.4, sky: 0xffffff, skyI: 0.4, env: 0.7, exposure: 0.88 },
  warm: { key: 0xffc58a, keyI: 2.2, sky: 0xffe2c0, skyI: 0.35, env: 0.45, exposure: 0.92 },
  cool: { key: 0xd8e6ff, keyI: 2.5, sky: 0xdfeaff, skyI: 0.45, env: 0.75, exposure: 0.86 },
  evening: { key: 0xffb070, keyI: 1.4, sky: 0x7d8fb5, skyI: 0.25, env: 0.3, exposure: 0.95 },
};

// "162x324", "60 × 120 cm", "600x1200 mm" -> centimetres
export function parseSize(s: string | undefined): [number, number] | null {
  const m = s?.match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
  if (!m) return null;
  let [a, b] = [Number(m[1].replace(",", ".")), Number(m[2].replace(",", "."))];
  if (/mm/i.test(s!) || Math.max(a, b) > 400) { a /= 10; b /= 10; }
  return a > 0 && b > 0 ? [a, b] : null;
}

export default function Tile3D({ spec, place = "turn", light = "day" }: { spec: TileSpec; place?: TilePlace; light?: TileLight }) {
  const box = useRef<HTMLDivElement>(null);
  const tilesKey = spec.sampleTiles ? spec.sampleTiles.join("x") : "";

  useEffect(() => {
    const host = box.current!;
    const dark = matchMedia("(prefers-color-scheme: dark)").matches || document.documentElement.dataset.theme === "dark";
    const L = LIGHTS[light];
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    R.setPixelRatio(Math.min(2, devicePixelRatio));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = L.exposure;
    host.appendChild(R.domElement);
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(R);
    const envRT = pm.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture; scene.environmentIntensity = L.env;
    scene.add(new THREE.HemisphereLight(L.sky, dark ? 0x2a2622 : 0xd9cfbf, L.skyI));
    const sun = new THREE.DirectionalLight(L.key, L.keyI);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.radius = 6;
    scene.add(sun, sun.target);

    // metres; a tile is drawn at its real proportions, thin edge and all
    const w = spec.widthCm / 100, h = spec.heightCm / 100, t = Math.max(0.003, spec.thicknessMm / 1000);
    const big = Math.max(w, h);
    const { roughness, clearcoat } = surface(spec.finish);
    const body = new THREE.Color(spec.base && /^#[0-9a-f]{6}$/i.test(spec.base) ? spec.base : "#D8D2C8");
    const edgeM = new THREE.MeshStandardMaterial({ color: body.clone().multiplyScalar(0.92), roughness: 0.75 });
    const backM = new THREE.MeshStandardMaterial({ color: new THREE.Color("#C9C1B4").lerp(body, 0.3), roughness: 0.95 });
    // the body colour shows until the photo has loaded, and stays if it can't be loaded, never a blank white face
    const faceM = new THREE.MeshPhysicalMaterial({ color: body, roughness, clearcoat, clearcoatRoughness: 0.08, envMapIntensity: 1 });
    const textures: THREE.Texture[] = [];
    // the photo is loaded once and fitted to one tile; each face takes its own copy, turned or flipped
    const waiting: ((c: HTMLCanvasElement) => void)[] = [];
    let fitted: HTMLCanvasElement | null = null, gone = false;
    if (spec.image) {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => { if (gone) return; fitted = tileCanvas(img, w, h, spec.sampleTiles); waiting.splice(0).forEach((f) => f(fitted!)); };
      img.src = spec.image;
    }
    // the photo covers a face of pw by ph metres without stretching: cropped from its middle
    const faceFor = (pw: number, ph: number, rot: number, flip: boolean) => {
      if (!spec.image) return faceM;
      const m = faceM.clone();
      const put = (c: HTMLCanvasElement) => {
        const tx = new THREE.CanvasTexture(c);
        tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = R.capabilities.getMaxAnisotropy();
        const faceA = pw / ph, imgA = c.width / c.height;
        tx.center.set(0.5, 0.5);
        if (imgA > faceA) tx.repeat.set(faceA / imgA, 1); else tx.repeat.set(1, imgA / faceA);
        tx.rotation = rot; if (flip) tx.repeat.x *= -1;
        m.map = tx; m.color.set(0xffffff); m.needsUpdate = true; textures.push(tx);
      };
      if (fitted) put(fitted); else waiting.push(put);
      return m;
    };
    // a box whose top is the face; its six sides come in the order +x, -x, +y (face), -y (back), +z, -z
    const slab = (pw: number, ph: number, pt: number, rot = 0, flip = false) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(pw, pt, ph), [edgeM, edgeM, faceFor(pw, ph, rot, flip), backM, edgeM, edgeM]);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    // a patch of tiling, face up, centred on the origin: n by n tiles with 4 mm joints, each turned or flipped
    const patch = (n: number) => {
      const g = new THREE.Group(), gap = 0.004;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const tl = slab(w, h, t, ((i * 7 + j * 3) % 2) * Math.PI, (i + j) % 3 === 1);
        tl.position.set((i - (n - 1) / 2) * (w + gap), t / 2, (j - (n - 1) / 2) * (h + gap));
        g.add(tl);
      }
      const grout = new THREE.Mesh(new THREE.PlaneGeometry(n * (w + gap), n * (h + gap)), new THREE.MeshStandardMaterial({ color: new THREE.Color("#BDB6AA").lerp(body, 0.35), roughness: 1 }));
      grout.rotation.x = -Math.PI / 2; grout.position.y = 0.0005; grout.receiveShadow = true; g.add(grout);
      return { g, span: n * Math.max(w, h) };
    };
    const room = new THREE.MeshStandardMaterial({ color: dark ? 0x4a453f : 0xe9e3d9, roughness: 0.95 });

    const group = new THREE.Group(); scene.add(group);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: dark ? 0.45 : 0.18 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
    const target = new THREE.Vector3();
    const spinRate = place === "turn" ? 0.35 : 0.08;
    let spin = place === "turn" || place === "floor", reach = big;
    const n = big > 1.4 ? 2 : 3;

    if (place === "turn") {
      // one tile standing tipped toward the viewer, so face, edge and back all show as it turns
      const one = slab(w, h, t); one.rotation.x = 0.95; group.add(one);
      group.position.y = big * 0.62;
      cam.position.set(0, big * 1.05, big * 3.6); target.set(0, big * 0.5, 0);
      sun.position.set(big * 1.2, big * 2.6, big * 1.6);
    } else if (place === "floor") {
      const { g, span } = patch(n); group.add(g); reach = span;
      cam.position.set(span * 0.7, span * 1.25, span * 1.55);
      sun.position.set(span * 0.8, span * 2, span * 0.6);
    } else if (place === "wall") {
      // tiles on a wall from the floor up, the light grazing across them from above to the side
      const { g, span } = patch(n); g.rotation.x = Math.PI / 2; g.position.y = span / 2 + 0.02; group.add(g); reach = span;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(span * 3, span * 2.2), room); back.position.set(0, span * 1.1, -0.01); back.receiveShadow = true; scene.add(back);
      cam.position.set(span * 0.45, span * 0.55, span * 1.9); target.set(0, span * 0.5, 0);
      sun.position.set(span * 1.6, span * 2.2, span * 1.1);
    } else if (place === "ceiling") {
      // tiles overhead at ceiling height, seen from below as you'd stand in the room
      const H = Math.max(2.7, n * big * 0.8);
      const { g, span } = patch(n); g.rotation.x = Math.PI; g.position.y = H; group.add(g); reach = span;
      ground.visible = false;
      cam.position.set(span * 0.1, H * 0.35, span * 1.1); target.set(0, H, -span * 0.05);
      sun.position.set(span * 0.6, H * 0.2, span * 0.9); sun.target.position.set(0, H, 0);
      const lamp = new THREE.PointLight(L.key, 6 * L.keyI, span * 4); lamp.position.set(0, H * 0.4, span * 0.4); scene.add(lamp);
    } else {
      // a worktop or desk top cut from the slab: 1.8 by 0.62 m on a 0.9 m cabinet, its edge thickness on show
      const TW = 1.8, TD = 0.62, TT = Math.max(t, 0.012), CH = 0.9;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(TW - 0.04, CH - TT, TD - 0.06), new THREE.MeshStandardMaterial({ color: dark ? 0x3a352f : 0xcfc6b8, roughness: 0.7 }));
      cab.position.set(0, (CH - TT) / 2, -0.02); cab.castShadow = cab.receiveShadow = true; group.add(cab);
      const top = slab(TW, TD, TT); top.position.y = CH - TT / 2; group.add(top);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), room); back.position.set(0, 1.5, -TD / 2 - 0.01); back.receiveShadow = true; scene.add(back);
      cam.position.set(1.5, 1.9, 2.9); target.set(0, CH * 0.6, 0); reach = TW;
      sun.position.set(1.4, 2.8, 1.6);
    }
    const S = reach * 3;
    Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 0.01, far: S * 6 });
    const ctl = new OrbitControls(cam, R.domElement);
    ctl.target.copy(target); ctl.enableDamping = true; ctl.enablePan = false;
    ctl.minDistance = reach * 0.3; ctl.maxDistance = reach * 8;
    if (place !== "ceiling") ctl.maxPolarAngle = Math.PI * 0.49;
    // turning stops once someone takes hold of it
    ctl.addEventListener("start", () => { spin = false; });

    const resize = () => { const cw = host.clientWidth, ch = host.clientHeight; R.setSize(cw, ch, false); cam.aspect = cw / ch; cam.updateProjectionMatrix(); };
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (spin && !reduce) group.rotation.y += dt * spinRate;
      ctl.update(); R.render(scene, cam);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      textures.forEach((x) => x.dispose()); envRT.dispose(); pm.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose()); });
      R.dispose(); R.forceContextLoss(); host.replaceChildren();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sampleTiles is read through tilesKey
  }, [spec.image, tilesKey, spec.widthCm, spec.heightCm, spec.thicknessMm, spec.finish, spec.base, place, light]);

  return <div className="tile3d" ref={box} role="img" aria-label={`3D view of the tile, ${spec.widthCm} by ${spec.heightCm} cm, ${spec.thicknessMm} mm thick, ${spec.finish}, ${PLACE_LABEL[place].toLowerCase()}, ${LIGHT_LABEL[light].toLowerCase()} light. Drag to turn it.`} />;
}
