// The flip phone in 3D: the real Orak's model (model/build.py), the firmware's live frame buffer on its screen, lit for
// the page it stands on. It draws only when something moved. Loaded on demand; see Phone.tsx.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Cable } from "./cable";
import { Floor, FLOOR } from "./floor";
import { Keys, type KeysAt } from "./Keys";
import { LIGHT } from "./keys3d";
import { lamps, milk } from "./milk";
import { CAMERA, GEO, KEYS } from "./pose";
import type { Rig } from "./rig";

const MODEL = "/orak/orak-flip.glb";
/** Reads the model's pictures as images. The loader's own way is to fetch() them from blob: addresses, which this site's
 *  security policy refuses (and should: nothing but Stellar is worth connecting to). */
const asImages = (loader: GLTFLoader) =>
  void loader.setMeshoptDecoder(MeshoptDecoder).register((parser) => {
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

/** The room it stands in, and the one lamp. */
export function Light() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl), room = new RoomEnvironment();
    const t = pm.fromScene(room, 0.03).texture;
    scene.environment = t;
    scene.environmentIntensity = 0.62;
    room.dispose();
    pm.dispose();
    return () => {
      scene.environment = null;
      t.dispose();
    };
  }, [gl, scene]);
  return <directionalLight position={LIGHT} intensity={1.7} color="#fff8ef" />;
}
/** Puts the camera where one CSS pixel at the hinge is `px` metres. */
export function aim(camera: THREE.Camera, size: { width: number; height: number }, px: number) {
  const c = camera as THREE.PerspectiveCamera, d = CAMERA * MM;
  c.position.set(0, 0, d);
  c.near = d * 0.4;
  c.far = d * 2;
  c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(((size.height / 2) * px) / d));
  c.aspect = size.width / size.height;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}

function Model({ rig, cable, glass, onPaint, ground, onReady, onLost }: SceneProps) {
  const { gl, camera, invalidate, size } = useThree();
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
    // the case: frosted plastic, lit from inside by the lamps and the screen
    const glow = lamps(), made: THREE.Material[] = [];
    glow.screen.value = texture;
    phone.updateMatrixWorld(true);
    for (const half of ["Top", "Bottom"] as const) {
      const at = phone.getObjectByName(half)!, up = at.matrixWorld.clone().invert();
      at.traverse((o) => {
        const x = o as THREE.Mesh, was = x.material as THREE.MeshPhysicalMaterial | undefined;
        if (!was) return;
        if (was.name.startsWith("Frost")) made.push((x.material = milk(was, half, up.clone().multiply(x.matrixWorld), glow)));
        else if (was.name === "KeypadPanel") {
          const p = was.clone();
          p.map = p.normalMap = null;
          p.color.set("#23282a");
          p.roughness = 0.7;
          made.push((x.material = p));
        } else if (/^(Wire|Expander)/.test(was.name) || x.name === "Radio") {
          // seen only as colour through the plastic, where a strong one reads as a stain
          const p = was.clone();
          p.color.lerp(new THREE.Color("#66736f"), 0.7);
          p.metalness = 0;
          p.roughness = 0.8;
          made.push((x.material = p));
        } else if (was.name === "Key") {
          const p = was.clone();
          p.clearcoat = 0;
          p.roughness = 0.52;
          p.envMapIntensity = 0.45;
          made.push((x.material = p));
        }
      });
    }
    // the cable meets the lid where it will stand; the lid of a phone on a cable doesn't move
    const lid = phone.getObjectByName("Top")!, tilt = rad(cable ?? 0);
    let lead: Cable | undefined;
    if (cable !== undefined) {
      const usb = find("Usb"), turn = new THREE.Matrix4().makeRotationX(tilt);
      usb.geometry.computeBoundingBox();
      const mouth = usb.geometry.boundingBox!.clone().applyMatrix4(usb.matrix);
      lead = new Cable(new THREE.Vector3(0, mouth.max.y, (mouth.min.z + mouth.max.z) / 2).applyMatrix4(turn).add(lid.position).add(phone.position), new THREE.Vector3(0, 1, 0).transformDirection(turn), FLOOR);
    }
    const floor = new Floor(phone, lead?.group);
    const keys = KEYS.map((k) => ({ k, node: find(`Key_${NODE[k] ?? k}`) })).map((x) => ({ ...x, z: x.node.position.z }));
    return { phone, top: find("Top"), texture, screen, glow, made, floor, lead, orange: [own("LED_orange"), own("LED_orange_2")], red: own("LED_red"), keys };
  }, [gltf, glass, cable, rig]);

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
      parts.floor.dispose();
      parts.lead?.dispose();
      for (const m of [parts.screen, parts.red.m, ...parts.orange.map((x) => x.m), ...parts.made]) m.dispose();
    },
    [parts],
  );

  useLayoutEffect(() => parts.floor.ground(ground), [parts, ground]);
  const slow = useRef(0);
  useFrame((_, dt) => {
    // a machine that needs a fifth of a second for every frame is better off with the still: the hold must stay honest
    slow.current = dt > 0.2 && dt < 1.5 ? slow.current + 1 : 0;
    if (slow.current > 7) return onLost();
    const p = rig.pose(), g = group.current;
    if (!g || !size.width || !p.s) return;
    const px = MM / p.s; // one CSS pixel at the hinge, in metres
    g.position.set((p.x - size.width / 2) * px, (size.height / 2 - p.y) * px, 0);
    g.rotation.set(rad(p.rx), rad(p.ry), rad(p.rz));
    parts.top.rotation.x = rad(p.fold);
    parts.lead?.slide(rig.plug.get());
    for (const { k, node, z } of parts.keys) node.position.z = z - rig.keys[k].get() * TRAVEL;
    for (const { m, at } of parts.orange) m.emissiveIntensity = at * rig.orange.get();
    parts.red.m.emissiveIntensity = parts.red.at * rig.red.get();
    parts.glow.orange.value = rig.orange.get();
    parts.glow.red.value = rig.red.get();
    const c = aim(camera, size, px);
    parts.floor.draw(gl, c, g, parts.top.rotation.x, LIGHT);
    if (first.current) {
      first.current = false;
      requestAnimationFrame(onReady);
    }
  });

  return (
    <>
      <Light />
      <Ground color={ground} />
      <group ref={group}>
        <primitive object={parts.phone} />
        {parts.lead && <primitive object={parts.lead.group} />}
        <primitive object={parts.floor.mesh} />
      </group>
    </>
  );
}

export interface SceneProps {
  rig: Rig;
  /** it has a cable, and its lid stands at this angle */
  cable?: number;
  /** the 320x480 canvas the firmware paints */
  glass: HTMLCanvasElement;
  onPaint: (f: () => void) => () => void;
  /** the page's colour behind it */
  ground: string;
  onReady: () => void;
  onLost: () => void;
  /** the account's two keys, in the same scene */
  keys?: KeysAt;
}
export default function Scene(p: SceneProps) {
  return (
    <Canvas
      className="phone-scene"
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", toneMapping: THREE.NeutralToneMapping }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", p.onLost, { once: true })}
      aria-hidden="true"
    >
      <Model {...p} />
      {p.keys && <Keys key={p.keys.how} rig={p.rig} {...p.keys} />}
    </Canvas>
  );
}
