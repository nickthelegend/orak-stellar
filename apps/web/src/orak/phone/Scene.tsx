// The flip phone in 3D: the real Orak's model (model/build.py), the firmware's live frame buffer on its screen, lit for
// the page it stands on. It draws only when something moved. Loaded on demand; see Phone.tsx.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CAMERA, GEO, KEYS } from "./pose";
import type { Rig } from "./rig";

const MODEL = "/orak/orak-flip.glb";
/** Reads the model's pictures as images. The loader's own way is to fetch() them from blob: addresses, which this site's
 *  security policy refuses (and should: nothing but Stellar is worth connecting to). */
const asImages = (loader: GLTFLoader) =>
  void loader.register((parser) => {
    const read = new Map<number, Promise<THREE.Texture>>();
    parser.loadImageSource = async (i: number) => {
      const had = read.get(i);
      if (had) return (await had).clone();
      const { bufferView, mimeType } = parser.json.images[i];
      const image = parser.getDependency("bufferView", bufferView).then(async (bytes: ArrayBuffer) => {
        const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
        return new THREE.TextureLoader().loadAsync(url).finally(() => URL.revokeObjectURL(url));
      });
      read.set(i, image);
      return image;
    };
    return { name: "pictures-as-images" };
  });
useLoader.preload(GLTFLoader, MODEL, asImages);
const NODE: Record<string, string> = { "*": "star", "#": "hash" };
const TRAVEL = 0.0013; // how far a key goes down, metres
const MM = 0.001;
const rad = THREE.MathUtils.degToRad;

/** The page behind the phone, for the frosted case to show. Only the pass that looks through the case may draw it: the
 *  canvas itself stays clear, so the page's own ground and type show around the phone. */
function Ground({ color }: { color: string }) {
  const m = useMemo(() => new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }), []);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    m.color.set(color);
    invalidate();
  }, [m, color, invalidate]);
  useEffect(() => () => m.dispose(), [m]);
  return (
    <mesh position={[0, 0, -0.3]} renderOrder={-1} material={m} onBeforeRender={(gl) => void (m.colorWrite = gl.getRenderTarget() !== null)}>
      <planeGeometry args={[6, 6]} />
    </mesh>
  );
}

function Model({ rig, glass, onPaint, ground, onReady }: SceneProps) {
  const { gl, scene, camera, invalidate, size } = useThree();
  const gltf = useLoader(GLTFLoader, MODEL, asImages);
  const group = useRef<THREE.Group>(null);
  const first = useRef(true);
  const parts = useMemo(() => {
    const phone = gltf.scene.clone(true);
    phone.position.z = -GEO.axis * MM; // turn about the hinge
    const find = (n: string) => phone.getObjectByName(n) as THREE.Mesh;
    const own = (n: string) => {
      const m = (find(n).material as THREE.MeshStandardMaterial).clone();
      find(n).material = m;
      return { m, at: m.emissiveIntensity };
    };
    const texture = new THREE.CanvasTexture(glass);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const screen = own("Screen").m;
    screen.emissiveMap = texture;
    screen.map = null;
    const keys = KEYS.map((k) => ({ k, node: find(`Key_${NODE[k] ?? k}`) })).map((x) => ({ ...x, z: x.node.position.z }));
    return { phone, top: find("Top"), texture, screen, orange: [own("LED_orange"), own("LED_orange_2")], red: own("LED_red"), keys };
  }, [gltf, glass]);

  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), room = new RoomEnvironment();
    const t = pm.fromScene(room, 0.03).texture;
    scene.environment = t;
    scene.environmentIntensity = 0.6;
    room.dispose();
    pm.dispose();
    return () => {
      scene.environment = null;
      t.dispose();
    };
  }, [gl, scene]);
  useEffect(() => rig.onChange(invalidate), [rig, invalidate]);
  useEffect(
    () =>
      onPaint(() => {
        parts.texture.needsUpdate = true;
        invalidate();
      }),
    [onPaint, parts, invalidate],
  );
  useEffect(
    () => () => {
      parts.texture.dispose();
      for (const m of [parts.screen, parts.red.m, ...parts.orange.map((x) => x.m)]) m.dispose();
    },
    [parts],
  );

  useFrame(() => {
    const p = rig.pose(), g = group.current;
    if (!g || !size.width || !p.s) return;
    const px = MM / p.s; // one CSS pixel at the hinge, in metres
    g.position.set((p.x - size.width / 2) * px, (size.height / 2 - p.y) * px, 0);
    g.rotation.set(rad(p.rx), rad(p.ry), rad(p.rz));
    parts.top.rotation.x = rad(p.fold);
    for (const { k, node, z } of parts.keys) node.position.z = z - rig.keys[k].get() * TRAVEL;
    for (const { m, at } of parts.orange) m.emissiveIntensity = at * rig.orange.get();
    parts.red.m.emissiveIntensity = parts.red.at * rig.red.get();
    const c = camera as THREE.PerspectiveCamera, d = CAMERA * MM;
    c.position.set(0, 0, d);
    c.near = d * 0.4;
    c.far = d * 2;
    c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(((size.height / 2) * px) / d));
    c.aspect = size.width / size.height;
    c.updateProjectionMatrix();
    if (first.current) {
      first.current = false;
      requestAnimationFrame(onReady);
    }
  });

  return (
    <>
      <directionalLight position={[0.25, 0.35, 0.45]} intensity={1.7} color="#fff4e6" />
      <directionalLight position={[-0.4, 0.2, -0.25]} intensity={1.6} color="#bfe6ff" />
      <Ground color={ground} />
      <group ref={group}>
        <primitive object={parts.phone} />
      </group>
    </>
  );
}

export interface SceneProps {
  rig: Rig;
  /** the 320x480 canvas the firmware paints */
  glass: HTMLCanvasElement;
  onPaint: (f: () => void) => () => void;
  /** the page's colour behind it */
  ground: string;
  onReady: () => void;
  onLost: () => void;
}
export default function Scene(p: SceneProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.NeutralToneMapping }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", p.onLost, { once: true })}
      aria-hidden="true"
    >
      <Model {...p} />
    </Canvas>
  );
}
