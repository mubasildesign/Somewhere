import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { DeskObject, Placement, WorldGraph, Zone } from "../../domain/types";

const UNIT = 100;
const BOARD = 36;

const BUILT = ["desk", "table", "cupboard", "shelf", "chair", "lamp", "plant", "monitor"] as const;
type Built = (typeof BUILT)[number];
type Piece = Built | "photo" | "sticker" | "model" | "card";

export function isBuilt(piece: string): piece is Built {
  return (BUILT as readonly string[]).includes(piece);
}

function extension(path: string | null): string {
  if (!path) return "";
  const name = path.split(/[/\\]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function pieceOf(object: DeskObject): Piece {
  if (object.prop && isBuilt(object.prop)) return object.prop;
  if (object.prop === "sticker") return "sticker";
  if (object.kind === "surface" || object.prop === "photo") return "photo";
  const ext = extension(object.path);
  if (object.kind === "model" || ext === "glb" || ext === "gltf") return "model";
  return "card";
}

function localTop(object: DeskObject): number {
  const piece = pieceOf(object);
  if (piece === "desk") return 0.78;
  if (piece === "table") return 0.7;
  if (piece === "cupboard") return 1.52;
  if (piece === "shelf") return 1.15;
  if (piece === "chair") return 0.46;
  if (piece === "monitor") return 0.55;
  if (piece === "photo" || piece === "sticker") return 0.03;
  return 0;
}

function contains(placement: Placement, rotation: number, px: number, py: number): boolean {
  const cx = placement.x + placement.width / 2;
  const cy = placement.y + placement.height / 2;
  const dx = px - cx;
  const dy = py - cy;
  const c = Math.cos(-rotation);
  const s = Math.sin(-rotation);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= placement.width / 2 && Math.abs(ly) <= placement.height / 2;
}

function wood(color: number) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.02 });
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function furniture(piece: Built, w: number, d: number) {
  const group = new THREE.Group();
  if (piece === "shelf") {
    const oak = wood(0xc4a574);
    const board = wood(0xd7c4a3);
    group.add(box(0.08, 1.25, d, oak, -w / 2 + 0.04, 0.62, 0));
    group.add(box(0.08, 1.25, d, oak, w / 2 - 0.04, 0.62, 0));
    group.add(box(w, 0.05, d, board, 0, 0.28, 0));
    group.add(box(w, 0.05, d, board, 0, 0.7, 0));
    group.add(box(w, 0.05, d, board, 0, 1.12, 0));
    return group;
  }
  if (piece === "chair") {
    const oak = wood(0xb08968);
    const seat = wood(0xd2b48a);
    group.add(box(w * 0.86, 0.07, d * 0.86, seat, 0, 0.42, 0));
    group.add(box(w * 0.86, 0.55, 0.07, oak, 0, 0.72, -d * 0.38));
    for (const x of [-w * 0.34, w * 0.34]) {
      for (const z of [-d * 0.34, d * 0.34]) group.add(box(0.06, 0.4, 0.06, oak, x, 0.2, z));
    }
    return group;
  }
  if (piece === "lamp") {
    const metal = wood(0x8d8a84);
    const shade = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.7 });
    group.add(box(0.08, 0.9, 0.08, metal, 0, 0.45, 0));
    group.add(box(0.42, 0.22, 0.42, shade, 0, 1.0, 0));
    return group;
  }
  if (piece === "plant") {
    const pot = wood(0xc47b5a);
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7d4e, roughness: 0.8 });
    group.add(box(0.36, 0.28, 0.36, pot, 0, 0.14, 0));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), leaf);
    ball.position.y = 0.52;
    ball.castShadow = true;
    group.add(ball);
    return group;
  }
  if (piece === "monitor") {
    const body = wood(0x2f3437);
    const stand = wood(0x8a8680);
    group.add(box(0.12, 0.28, 0.12, stand, 0, 0.14, 0));
    group.add(box(0.36, 0.03, 0.22, stand, 0, 0.02, 0));
    group.add(box(w * 0.92, 0.5, 0.05, body, 0, 0.52, 0));
    return group;
  }
  if (piece === "cupboard") {
    const body = wood(0xc4b5a0);
    const door = wood(0xd5c7b2);
    const handle = wood(0x6d5c4d);
    group.add(box(w, 1.4, d, body, 0, 0.78, 0));
    group.add(box(w * 0.46, 1.22, 0.03, door, -w * 0.24, 0.8, d / 2 + 0.01));
    group.add(box(w * 0.46, 1.22, 0.03, door, w * 0.24, 0.8, d / 2 + 0.01));
    group.add(box(0.04, 0.16, 0.03, handle, -0.08, 0.8, d / 2 + 0.03));
    group.add(box(0.04, 0.16, 0.03, handle, 0.08, 0.8, d / 2 + 0.03));
    return group;
  }
  const topH = piece === "desk" ? 0.08 : 0.05;
  const legH = piece === "desk" ? 0.7 : 0.65;
  const top = wood(piece === "desk" ? 0xd2b48a : 0xe4d5c1);
  const leg = wood(0x6b5344);
  group.add(box(w, topH, d, top, 0, legH + topH / 2, 0));
  const insetX = w / 2 - 0.12;
  const insetZ = d / 2 - 0.12;
  for (const x of [-insetX, insetX]) {
    for (const z of [-insetZ, insetZ]) {
      group.add(box(0.07, legH, 0.07, leg, x, legH / 2, z));
    }
  }
  return group;
}

function stickerMesh(w: number, d: number) {
  const group = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  face.name = "face";
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), face);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function sectionMesh(zone: Zone) {
  const w = Math.max(zone.width / UNIT, 0.8);
  const d = Math.max(zone.height / UNIT, 0.8);
  const group = new THREE.Group();
  const fillColor = zone.color === "blue" ? 0xc5dff5 : zone.color === "green" ? 0xd5e6d4 : zone.color === "yellow" ? 0xf3e6b8 : zone.color === "red" ? 0xf6d5d4 : 0xe7e2d8;
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ color: fillColor, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.004;
  group.add(fill);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d)),
    new THREE.LineBasicMaterial({ color: 0x8a8a8a }),
  );
  edges.name = "edge";
  edges.rotation.x = -Math.PI / 2;
  edges.position.y = 0.008;
  group.add(edges);
  const label = sectionLabel(zone.label);
  label.position.set(-w / 2 + 0.12, 0.02, -d / 2 + 0.02);
  group.add(label);
  group.position.set((zone.x + zone.width / 2) / UNIT, 0, (zone.y + zone.height / 2) / UNIT);
  return group;
}

function sectionLabel(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const material = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#2f3437";
    ctx.font = "600 56px Outfit, Helvetica Neue, sans-serif";
    ctx.fillText(text.slice(0, 22), 8, 80);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const texture = new THREE.DataTexture(pixels.data, canvas.width, canvas.height);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = true;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    material.map = texture;
  }
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0, 1);
  sprite.scale.set(1.7, 0.42, 1);
  return sprite;
}

function sheet(w: number, d: number) {
  const group = new THREE.Group();
  const edge = new THREE.MeshStandardMaterial({ color: 0xf3f1ec, roughness: 0.92 });
  const face = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  face.name = "face";
  const thick = 0.02;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thick, d), [edge, edge, face, edge, edge, edge]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.y = thick / 2;
  group.add(mesh);
  return group;
}

function faceTexture(title: string, label: string, image: CanvasImageSource | null, missing: boolean, bleed: boolean) {
  const drawn = textureFromCard(title, label, image, missing, bleed);
  if (drawn || !image) return drawn;
  return textureFromCard(title, label, null, missing, false);
}

function textureFromCard(title: string, label: string, image: CanvasImageSource | null, missing: boolean, bleed: boolean) {
  try {
    const canvas = drawCard(title, label, image, missing, bleed);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const texture = new THREE.DataTexture(pixels.data, canvas.width, canvas.height);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = true;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

function drawCard(title: string, label: string, image: CanvasImageSource | null, missing: boolean, bleed: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = bleed ? 480 : 800;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.fillStyle = bleed ? "#ffffff" : missing ? "#fdebec" : "#fbfbfa";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const frame = bleed ? { x: 36, y: 36, w: 568, h: 408 } : { x: 28, y: 28, w: 584, h: 560 };
  if (image) {
    const source = image as HTMLImageElement;
    const sw = "videoWidth" in image && image.videoWidth ? image.videoWidth : source.naturalWidth || frame.w;
    const sh = "videoHeight" in image && image.videoHeight ? image.videoHeight : source.naturalHeight || frame.h;
    const scale = Math.max(frame.w / sw, frame.h / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(frame.x, frame.y, frame.w, frame.h);
    ctx.clip();
    ctx.drawImage(image, frame.x + (frame.w - dw) / 2, frame.y + (frame.h - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.strokeStyle = missing ? "#9f2f2d" : "#d9d3c8";
    ctx.lineWidth = 4;
    ctx.strokeRect(frame.x + 8, frame.y + 8, frame.w - 16, frame.h - 16);
  }
  if (!bleed) {
    ctx.fillStyle = missing ? "#9f2f2d" : "#2f3437";
    ctx.font = "600 42px Outfit, Helvetica Neue, sans-serif";
    ctx.fillText(title.slice(0, 28), 36, 680, 560);
    ctx.fillStyle = "#5c5955";
    ctx.font = "500 28px Outfit, Helvetica Neue, sans-serif";
    ctx.fillText(label.slice(0, 32), 36, 736, 560);
  }
  return canvas;
}

export class BoardEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private root = new THREE.Group();
  private zoneRoot = new THREE.Group();
  private zones = new Map<string, Zone>();
  private floorMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private floor: THREE.Mesh;
  private light: THREE.DirectionalLight;
  private byId = new Map<string, THREE.Group>();
  private placements = new Map<string, Placement>();
  private objects = new Map<string, DeskObject>();
  private loader = new GLTFLoader();
  private frame = 0;
  target = new THREE.Vector3(4, 0, 3);
  zoom = 1;
  yaw = 0;
  pitch = 1.28;
  private selected: string | null = null;
  private zoneSelected: string | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    this.light = new THREE.DirectionalLight(0xffffff, 0.45);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.camera.near = 1;
    this.light.shadow.camera.far = 80;
    this.light.shadow.camera.left = -24;
    this.light.shadow.camera.right = 24;
    this.light.shadow.camera.top = 24;
    this.light.shadow.camera.bottom = -24;
    this.light.shadow.bias = -0.00035;
    this.scene.add(this.light);
    this.scene.add(this.light.target);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.scene.add(this.floor);
    this.scene.add(this.zoneRoot);
    this.scene.add(this.root);
    this.resize();
    this.frameCamera();
    this.loop();
  }

  resize() {
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setTarget(x: number, z: number) {
    this.target.set(Math.min(BOARD, Math.max(-BOARD, x)), 0, Math.min(BOARD, Math.max(-BOARD, z)));
    this.frameCamera();
  }

  nudgeTarget(dx: number, dz: number) {
    this.setTarget(this.target.x + dx, this.target.z + dz);
  }

  setZoom(zoom: number) {
    this.zoom = Math.min(2.4, Math.max(0.45, zoom));
    this.frameCamera();
  }

  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.006;
    this.pitch = Math.min(1.42, Math.max(0.62, this.pitch - dy * 0.005));
    this.frameCamera();
  }

  setView(yaw: number, pitch: number) {
    this.yaw = yaw;
    this.pitch = Math.min(1.42, Math.max(0.62, pitch));
    this.frameCamera();
  }

  setCanvasColor(color: string) {
    this.renderer.setClearColor(color, 1);
    this.floorMat.color.set(color);
  }

  focus(id: string) {
    const placement = this.placements.get(id);
    if (!placement) return;
    this.setTarget((placement.x + placement.width / 2) / UNIT, (placement.y + placement.height / 2) / UNIT);
  }

  sync(graph: WorldGraph) {
    this.placements = new Map(graph.placements.map((item) => [item.id, { ...item }]));
    this.objects = new Map(graph.objects.map((item) => [item.id, item]));
    const live = new Set(graph.placements.map((item) => item.id));
    for (const [id, group] of this.byId) {
      if (!live.has(id)) {
        this.disposeGroup(group);
        this.root.remove(group);
        this.byId.delete(id);
      }
    }
    for (const placement of graph.placements) {
      const object = this.objects.get(placement.objectId);
      if (!object) continue;
      let group = this.byId.get(placement.id);
      if (!group) {
        group = this.create(placement, object);
        group.userData.placementId = placement.id;
        this.root.add(group);
        this.byId.set(placement.id, group);
      }
      this.place(placement.id);
    }
    this.select(this.selected);
  }

  move(id: string, x: number, y: number) {
    const placement = this.placements.get(id);
    if (!placement) return;
    placement.x = x;
    placement.y = y;
    this.place(id);
  }

  turn(id: string, rotation: number) {
    const placement = this.placements.get(id);
    if (!placement) return;
    const object = this.objects.get(placement.objectId);
    if (!object) return;
    object.rotation = rotation;
    this.place(id);
  }

  select(id: string | null) {
    this.selected = id;
    for (const group of this.byId.values()) {
      const ring = group.getObjectByName("ring");
      if (ring) {
        group.remove(ring);
        if (ring instanceof THREE.Mesh) {
          ring.geometry.dispose();
          (ring.material as THREE.Material).dispose();
        }
      }
    }
    if (!id) return;
    const group = this.byId.get(id);
    const placement = this.placements.get(id);
    if (!group || !placement) return;
    const radius = Math.max(placement.width, placement.height) / UNIT / 2 + 0.16;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.04, radius, 64),
      new THREE.MeshBasicMaterial({ color: 0x1f6c9f, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }),
    );
    ring.name = "ring";
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.renderOrder = 3;
    group.add(ring);
  }

  setPreview(id: string, title: string, label: string, image: CanvasImageSource | null, missing: boolean, bleed: boolean) {
    const group = this.byId.get(id);
    if (!group) return;
    const faces: THREE.MeshStandardMaterial[] = [];
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of list) {
        if (material.name === "face" && material instanceof THREE.MeshStandardMaterial) faces.push(material);
      }
    });
    const face = faces[0];
    if (!face) return;
    const texture = faceTexture(title, label, image, missing, bleed);
    if (!texture) return;
    const previous = face.map;
    face.map = texture;
    face.needsUpdate = true;
    previous?.dispose();
  }

  loadModel(id: string, url: string) {
    const group = this.byId.get(id);
    const placement = this.placements.get(id);
    if (!group || !placement || !url) return;
    this.loader.load(url, (gltf) => {
      if (this.byId.get(id) !== group) return;
      const model = gltf.scene;
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.z, 0.001);
      const fit = Math.max(placement.width, placement.height) / UNIT / span;
      model.scale.setScalar(fit);
      const fitted = new THREE.Box3().setFromObject(model);
      const center = fitted.getCenter(new THREE.Vector3());
      model.position.sub(center);
      model.position.y -= fitted.min.y;
      const old = group.getObjectByName("model");
      if (old) group.remove(old);
      model.name = "model";
      group.add(model);
    });
  }

  pick(clientX: number, clientY: number): string | null {
    this.aim(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (typeof node.userData.placementId === "string") return node.userData.placementId;
        node = node.parent;
      }
    }
    return null;
  }

  syncZones(zones: Zone[]) {
    this.zones = new Map(zones.map((zone) => [zone.id, { ...zone }]));
    for (const child of [...this.zoneRoot.children]) {
      this.zoneRoot.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments || node instanceof THREE.Sprite) {
          if ("geometry" in node && node.geometry) node.geometry.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          for (const material of materials) {
            if ("map" in material && material.map) material.map.dispose();
            material.dispose();
          }
        }
      });
    }
    for (const zone of zones) {
      const group = sectionMesh(zone);
      group.userData.zoneId = zone.id;
      this.zoneRoot.add(group);
    }
    this.markZone(this.zoneSelected);
  }

  moveZone(id: string, x: number, y: number) {
    const zone = this.zones.get(id);
    const group = this.zoneRoot.children.find((child) => child.userData.zoneId === id);
    if (!zone || !group) return;
    zone.x = x;
    zone.y = y;
    group.position.set((x + zone.width / 2) / UNIT, 0, (y + zone.height / 2) / UNIT);
  }

  pickZone(clientX: number, clientY: number): string | null {
    this.aim(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.zoneRoot.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (typeof node.userData.zoneId === "string") return node.userData.zoneId;
        node = node.parent;
      }
    }
    return null;
  }

  selectZone(id: string | null) {
    this.zoneSelected = id;
    this.markZone(id);
  }

  focusZone(zone: Zone) {
    this.setTarget((zone.x + zone.width / 2) / UNIT, (zone.y + zone.height / 2) / UNIT);
  }

  ground(clientX: number, clientY: number): { x: number; y: number } | null {
    this.aim(clientX, clientY);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return null;
    return { x: hit.x * UNIT, y: hit.z * UNIT };
  }

  fit(placements: Placement[]) {
    if (placements.length === 0) {
      this.setTarget(2, 2);
      this.setZoom(1);
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const placement of placements) {
      minX = Math.min(minX, placement.x);
      minY = Math.min(minY, placement.y);
      maxX = Math.max(maxX, placement.x + placement.width);
      maxY = Math.max(maxY, placement.y + placement.height);
    }
    const span = Math.max(maxX - minX, maxY - minY) / UNIT;
    this.setTarget((minX + maxX) / 2 / UNIT, (minY + maxY) / 2 / UNIT);
    this.setZoom(Math.min(2.4, Math.max(0.2, 7 / Math.max(span, 1))));
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
    this.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
      }
    });
  }

  private create(placement: Placement, object: DeskObject) {
    const piece = pieceOf(object);
    const w = Math.max(placement.width / UNIT, 0.4);
    const d = Math.max(placement.height / UNIT, 0.3);
    if (isBuilt(piece)) return furniture(piece, w, d);
    if (piece === "sticker") return stickerMesh(w, d);
    if (piece === "model") return new THREE.Group();
    return sheet(w, d);
  }

  private place(id: string) {
    const placement = this.placements.get(id);
    const group = this.byId.get(id);
    if (!placement || !group) return;
    const object = this.objects.get(placement.objectId);
    if (!object) return;
    group.position.set((placement.x + placement.width / 2) / UNIT, this.baseY(placement, object), (placement.y + placement.height / 2) / UNIT);
    group.rotation.y = object.rotation || 0;
  }

  private baseY(placement: Placement, object: DeskObject): number {
    if (isBuilt(pieceOf(object))) return 0;
    const cx = placement.x + placement.width / 2;
    const cy = placement.y + placement.height / 2;
    let y = 0;
    for (const other of this.placements.values()) {
      if (other.id === placement.id) continue;
      const otherObject = this.objects.get(other.objectId);
      if (!otherObject || localTop(otherObject) <= 0) continue;
      const mine = pieceOf(object);
      const theirs = pieceOf(otherObject);
      if ((mine === "photo" || mine === "sticker") && (theirs === "photo" || theirs === "sticker")) continue;
      if (!contains(other, otherObject.rotation || 0, cx, cy)) continue;
      const shelf = (isBuilt(theirs) ? 0 : this.baseY(other, otherObject)) + localTop(otherObject);
      y = Math.max(y, shelf);
    }
    return y;
  }

  private markZone(id: string | null) {
    for (const child of this.zoneRoot.children) {
      const line = child.getObjectByName("edge");
      if (line instanceof THREE.LineSegments && line.material instanceof THREE.LineBasicMaterial) {
        line.material.color.set(child.userData.zoneId === id ? 0x0d99ff : 0x8a8a8a);
      }
    }
  }

  private aim(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private frameCamera() {
    const radius = 18 / this.zoom;
    const horizontal = Math.cos(this.pitch) * radius;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horizontal,
      Math.sin(this.pitch) * radius,
      this.target.z + Math.cos(this.yaw) * horizontal,
    );
    this.camera.lookAt(this.target);
    this.light.position.set(this.target.x + 8, 16, this.target.z + 5);
    this.light.target.position.copy(this.target);
    this.light.target.updateMatrixWorld();
    this.floor.position.set(this.target.x, 0, this.target.z);
  }

  private disposeGroup(group: THREE.Group) {
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of list) {
        if (material.name === "face") {
          material.map?.dispose();
          material.dispose();
        }
      }
    });
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    this.renderer.render(this.scene, this.camera);
  };
}
