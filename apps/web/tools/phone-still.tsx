// One pose of the flip phone, or one of the two keys, on a clear ground, for tools/phone-stills.mjs. Not part of the build.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createRoot } from "react-dom/client";
import "@fontsource-variable/tektur";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { LYING } from "../src/orak/phone/Keys";
import { Hung, Key3D } from "../src/orak/phone/keys3d";
import Scene, { Light, aim } from "../src/orak/phone/Scene";
import { HUNG_PICTURE, KEY_PICTURE, STILL, type Kind, type Pose } from "../src/orak/phone/pose";
import { Rig } from "../src/orak/phone/rig";

interface Shot { w: number; h: number; pose: Pose; ground: string; screen?: string; orange?: number; red?: number }
const DECK = "#0b231d", BONE = "#e4e9e3";
const SHOTS: Record<string, Shot> = {
  // these two stand in for the live phone, so their screen is dark: the page lays the live one over it
  open: { w: STILL.w, h: STILL.h, pose: { s: STILL.s, ...STILL.open }, ground: DECK },
  shut: { w: STILL.w, h: STILL.h, pose: { s: STILL.s, ...STILL.shut }, ground: DECK },
  // pictures, with the screens the firmware drew in the recorded demos
  "wont-sign": { w: 1500, h: 1400, pose: { fold: 13, rx: -16, ry: 27, rz: -13, s: 10.4, x: 700, y: 1210 }, ground: BONE, screen: "/device/9-browser-wont-sign.png", orange: 0.12, red: 2.6 },
  og: { w: 1200, h: 630, pose: { fold: 50, rx: -38, ry: -12, rz: 7, s: 3.35, x: 902, y: 372 }, ground: DECK, screen: "/device/9-browser-wont-sign.png", orange: 0.3, red: 2.2 },
  review: { w: 900, h: 1200, pose: { fold: 44, rx: -34, ry: -20, rz: 5, s: 4.25, x: 440, y: 570 }, ground: BONE, screen: "/device/9-browser-review.png" },
};
const root = document.getElementById("root")!, name = location.search.slice(1);

/** A key as it lies beside the phone, `key-ring-wait` and so on: 2.4 pixels to a board unit. */
function Key({ kind, state }: { kind: Kind; state: string }) {
  const k = new Key3D(kind, 3), px = 0.0004, side = kind === "ring" ? 1 : -1, P = KEY_PICTURE;
  k.set(state === "ok" ? 1 : 0, state === "bad" ? 1 : 0);
  k.group.scale.setScalar(2.4 * px);
  k.group.position.set((P.left + 60 - P.w / 2) * 2.4 * px, (P.h / 2 - P.top - 123) * 2.4 * px, 0);
  k.group.rotation.set(...([LYING.rx, side * LYING.ry, side * LYING.rz].map(THREE.MathUtils.degToRad) as [number, number, number]));
  useFrame(({ camera, size }) => (aim(camera, size, px), void requestAnimationFrame(() => root.setAttribute("data-ready", `${size.width}x${size.height}`))));
  return <><Light /><primitive object={k.group} /></>;
}
/** Both on their cord, at rest: 10 pixels to a millimetre. */
function Pair({ state }: { state: string }) {
  const k = new Hung(), px = 0.0001, P = HUNG_PICTURE;
  for (const x of k.keys) x.set(state === "ok" ? 1 : 0, 0);
  k.group.scale.setScalar(0.001);
  k.group.position.set((P.left - P.w / 2) * 0.001, (P.h / 2 - P.top) * 0.001, 0);
  useFrame(({ camera, size }) => (aim(camera, size, px), void requestAnimationFrame(() => root.setAttribute("data-ready", `${size.width}x${size.height}`))));
  return <><Light /><primitive object={k.group} /></>;
}
if (name.startsWith("key-")) {
  const [, kind, state] = name.split("-");
  createRoot(root).render(
    <div style={kind === "hung" ? { width: HUNG_PICTURE.w * 10, height: HUNG_PICTURE.h * 10 } : { width: KEY_PICTURE.w * 2.4, height: KEY_PICTURE.h * 2.4 }}>
      <Canvas frameloop="demand" dpr={1} gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping }}>{kind === "hung" ? <Pair state={state} /> : <Key kind={kind as Kind} state={state} />}</Canvas>
    </div>,
  );
} else await phone();

async function phone() {
  const shot = SHOTS[name];
  const rig = new Rig();
  rig.w = shot.w;
  rig.h = shot.h;
  rig.go(shot.pose, true);
  rig.orange.set(shot.orange ?? 1);
  rig.red.set(shot.red ?? 1);
  const glass = document.createElement("canvas");
  glass.width = 960; // three times the panel, so its pixels stay square and crisp when the picture is large
  glass.height = 1440;
  const g = glass.getContext("2d")!;
  g.fillRect(0, 0, 960, 1440);
  if (shot.screen) {
    const img = new Image();
    img.src = shot.screen;
    await img.decode();
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, 960, 1440);
  }
  const og = name === "og";
  createRoot(root).render(
    <div style={{ position: "relative", width: shot.w, height: shot.h, ...(og && { background: DECK, overflow: "hidden" }) }}>
      {og && (
        <div style={{ position: "absolute", left: 72, top: 70, bottom: 66, color: "#f1f6f2", fontFamily: "Tektur Variable", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <b style={{ fontSize: 38, fontWeight: 500 }}>Orak <span style={{ color: "#e39a68", fontSize: 27 }}>Stellar</span></b>
          <h1 style={{ margin: 0, fontSize: 86, lineHeight: 0.98, fontWeight: 480, letterSpacing: "-0.04em" }}>A hacked<br />laptop can’t<br />move your<br />money.</h1>
        </div>
      )}
      <Scene rig={rig} glass={glass} onPaint={(f) => (f(), () => {})} ground={shot.ground} onReady={() => root.setAttribute("data-ready", `${shot.w}x${shot.h}`)} onLost={() => {}} />
    </div>,
  );
}
