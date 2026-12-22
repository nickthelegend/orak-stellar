// The USB cable on the connect page: copper braid, aluminium plug. It lies on the same page as the phone and shares its
// light and shadow, so plugging in is a thing you can watch. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const MM = 0.001;
/** How far the plug waits from its port, in metres. */
const GAP = 0.034;

/** A few threads of braid, crossing. */
function braid(): THREE.Texture {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 64;
  g.fillStyle = "#5e2c12";
  g.fillRect(0, 0, 64, 64);
  g.lineWidth = 9;
  for (const [a, tone] of [[1, "#c97b47"], [-1, "#a85a2c"]] as const)
    for (let i = -64; i <= 128; i += 32) {
      g.strokeStyle = tone;
      g.beginPath();
      g.moveTo(i, a > 0 ? 0 : 64);
      g.lineTo(i + 64, a > 0 ? 64 : 0);
      g.stroke();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export class Cable {
  /** Add it beside the model, in the phone's own frame. */
  readonly group = new THREE.Group();
  private bin: { dispose(): void }[] = [];
  private way = new THREE.Vector3();
  /** `port`: the mouth of the USB socket; `out`: away from it; `floor`: the page. */
  constructor(port: THREE.Vector3, out: THREE.Vector3, floor: number) {
    const keep = <T extends { dispose(): void }>(x: T) => (this.bin.push(x), x);
    const metal = keep(new THREE.MeshStandardMaterial({ color: "#c9cfce", metalness: 0.92, roughness: 0.34 }));
    const tip = keep(new THREE.MeshStandardMaterial({ color: "#e4e8e7", metalness: 1, roughness: 0.2 }));
    const plug = new THREE.Group();
    plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => {
      const x = new THREE.Mesh(keep(g), m);
      x.position.y = y * MM;
      plug.add(x);
    };
    add(new RoundedBoxGeometry(8.3 * MM, 7 * MM, 2.5 * MM, 4, 1.2 * MM), tip, -3.2);
    add(new RoundedBoxGeometry(12 * MM, 23 * MM, 6.4 * MM, 6, 2.8 * MM), metal, 11.8);
    add(new THREE.CylinderGeometry(2.1 * MM, 2.7 * MM, 9 * MM, 24), metal, 27);
    // from the back of the plug it falls to the page and runs off it in one slow bend
    const at = (d: number, side = 0, up?: number) => {
      const v = out.clone().multiplyScalar(d * MM);
      if (up !== undefined) v.z = floor + up * MM - port.z;
      v.x += side * MM;
      return v;
    };
    const line = new THREE.CatmullRomCurve3([at(30), at(44), at(74, 1, 7), at(110, 10, 2), at(160, 26, 2), at(230, 22, 2), at(320, -14, 2), at(420, -30, 2), at(540, 4, 2), at(700, 10, 2), at(900, 0, 2)], false, "centripetal");
    const skin = braid();
    skin.repeat.set(260, 3);
    const cord = new THREE.Mesh(keep(new THREE.TubeGeometry(line, 420, 1.9 * MM, 14)), keep(new THREE.MeshStandardMaterial({ map: keep(skin), roughness: 0.62, metalness: 0.15 })));
    this.group.add(plug, cord);
    this.way.copy(out).multiplyScalar(GAP);
    this.group.position.copy(port);
    this.group.userData.port = port.clone();
  }
  /** 0 is in, 1 is waiting. */
  slide(t: number) {
    this.group.position.copy(this.group.userData.port as THREE.Vector3).addScaledVector(this.way, t);
  }
  dispose() {
    for (const x of this.bin) x.dispose();
  }
}
