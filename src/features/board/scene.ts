import * as THREE from "three";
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

function stickerMesh(w: number, d: number) {
  const group = new THREE.Group();
  const face = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
  });
  face.name = "face";
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), face);
  mesh.name = "face";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.renderOrder = 2;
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

function faceTexture(
  title: string,
  label: string,
  image: CanvasImageSource | null,
  missing: boolean,
  width: number,
  height: number,
) {
  const drawn = textureFromCard(title, label, image, missing, width, height);
  if (drawn || !image) return drawn;
  return textureFromCard(title, label, null, missing, width, height);
}

function textureFromCard(
  title: string,
  label: string,
  image: CanvasImageSource | null,
  missing: boolean,
  width: number,
  height: number,
) {
  try {
    const canvas = drawFinderThumb(title, label, image, missing, width, height);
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

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function middleEllipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let start = Math.ceil(text.length / 2);
  let end = Math.floor(text.length / 2);
  while (start > 1 && end < text.length - 1) {
    const next = `${text.slice(0, start - 1)}${ellipsis}${text.slice(end + 1)}`;
    if (ctx.measureText(next).width <= maxWidth) return next;
    start -= 1;
    end += 1;
  }
  return ellipsis;
}

function drawFinderThumb(
  title: string,
  label: string,
  image: CanvasImageSource | null,
  missing: boolean,
  width: number,
  height: number,
) {
  const canvas = document.createElement("canvas");
  const aspect = Math.max(height, 1) / Math.max(width, 1);
  canvas.width = 640;
  canvas.height = Math.max(420, Math.round(640 * aspect));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const pad = Math.round(canvas.width * 0.06);
  const nameSize = Math.max(28, Math.round(canvas.width * 0.078));
  const nameBand = Math.round(nameSize * 1.8);
  const box = {
    x: pad,
    y: pad,
    w: canvas.width - pad * 2,
    h: canvas.height - nameBand - pad,
  };

  ctx.save();
  ctx.globalAlpha = missing ? 0.45 : 1;
  let thumbBottom = box.y + box.h;
  if (image) {
    const source = image as HTMLImageElement;
    const sw = "videoWidth" in image && image.videoWidth ? image.videoWidth : source.naturalWidth || box.w;
    const sh = "videoHeight" in image && image.videoHeight ? image.videoHeight : source.naturalHeight || box.h;
    const scale = Math.min(box.w / sw, box.h / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = box.x + (box.w - dw) / 2;
    const dy = box.y + box.h - dh;
    thumbBottom = dy + dh;
    ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(image, dx, dy, dw, dh);
    ctx.shadowColor = "transparent";
  } else {
    const iconW = Math.min(box.w * 0.62, box.h * 0.72);
    const iconH = iconW * 1.22;
    const ix = box.x + (box.w - iconW) / 2;
    const iy = box.y + box.h - iconH;
    thumbBottom = iy + iconH;
    ctx.shadowColor = "rgba(0, 0, 0, 0.16)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = missing ? "#f4d6d4" : "#f4f4f5";
    rounded(ctx, ix, iy, iconW, iconH, 18);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = missing ? "#c45c58" : "#d0d0d4";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = missing ? "#9f2f2d" : "#3a3a3c";
    ctx.font = `600 ${Math.round(iconW * 0.22)}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((missing ? "Missing" : label).slice(0, 8), ix + iconW / 2, iy + iconH / 2, iconW - 24);
  }
  ctx.restore();

  ctx.fillStyle = missing ? "#9f2f2d" : "#1d1d1f";
  ctx.font = `500 ${nameSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    middleEllipsis(ctx, title, canvas.width - pad * 2),
    canvas.width / 2,
    Math.min(canvas.height - nameSize * 0.7, thumbBottom + nameSize * 0.85),
  );
  return canvas;
}

export class BoardEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-9, 9, 9, -9, 0.1, 400);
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
  private frame = 0;
  target = new THREE.Vector3(0, 0, 0);
  zoom = 1;
  private selected: string | null = null;
  private zoneSelected: string | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.camera.up.set(0, 0, -1);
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
    this.frameCamera();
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

  boardToScreen(x: number, y: number) {
    const rect = this.canvas.getBoundingClientRect();
    const point = new THREE.Vector3(x / UNIT, 0.02, y / UNIT);
    point.project(this.camera);
    return {
      x: (point.x * 0.5 + 0.5) * rect.width,
      y: (-point.y * 0.5 + 0.5) * rect.height,
    };
  }

  viewCenter() {
    const rect = this.canvas.getBoundingClientRect();
    return this.ground(rect.left + rect.width / 2, rect.top + rect.height / 2) ?? { x: this.target.x * UNIT, y: this.target.z * UNIT };
  }

  setCanvasColor(color: string) {
    this.renderer.setClearColor(color, 1);
    this.floorMat.color.set(color);
  }

  topView() {
    this.frameCamera();
  }

  inView(id: string) {
    const placement = this.placements.get(id);
    if (!placement) return false;
    const point = new THREE.Vector3(
      (placement.x + placement.width / 2) / UNIT,
      0.03,
      (placement.y + placement.height / 2) / UNIT,
    );
    point.project(this.camera);
    return point.x > -0.82 && point.x < 0.82 && point.y > -0.82 && point.y < 0.82 && point.z < 1;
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

  resizePlacement(id: string, x: number, y: number, width: number, height: number) {
    const placement = this.placements.get(id);
    if (!placement) return;
    placement.x = x;
    placement.y = y;
    placement.width = width;
    placement.height = height;
    this.place(id);
    if (this.selected === id) this.select(id);
  }

  pickCorner(clientX: number, clientY: number): { id: string; corner: "nw" | "ne" | "sw" | "se" } | null {
    this.aim(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.root.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        const corner = node.userData.corner;
        const id = node.userData.placementId;
        if ((corner === "nw" || corner === "ne" || corner === "sw" || corner === "se") && typeof id === "string") {
          return { id, corner };
        }
        node = node.parent;
      }
    }
    return null;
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
    for (const group of this.byId.values()) this.clearSelect(group);
    if (!id) return;
    const group = this.byId.get(id);
    const placement = this.placements.get(id);
    if (!group || !placement) return;
    const w = Math.max(placement.width / UNIT, 0.4);
    const d = Math.max(placement.height / UNIT, 0.3);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(w + 0.18, d + 0.18),
      new THREE.MeshBasicMaterial({ color: 0x0a64d8, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    plate.name = "ring";
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = 0.012;
    plate.renderOrder = 1;
    group.add(plate);
    const corners = [
      ["nw", -w / 2, -d / 2],
      ["ne", w / 2, -d / 2],
      ["sw", -w / 2, d / 2],
      ["se", w / 2, d / 2],
    ] as const;
    const handleSize = 0.22 / Math.max(this.zoom, 0.45);
    for (const [corner, x, z] of corners) {
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(handleSize, 0.08, handleSize),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(handleSize, 0.08, handleSize)),
        new THREE.LineBasicMaterial({ color: 0x1a1a1a }),
      );
      handle.add(edge);
      handle.name = corner;
      handle.position.set(x, 0.1, z);
      handle.userData.corner = corner;
      handle.userData.placementId = id;
      handle.renderOrder = 4;
      group.add(handle);
    }
  }

  setPreview(id: string, title: string, label: string, image: CanvasImageSource | null, missing: boolean, _bleed = false) {
    const group = this.byId.get(id);
    const placement = this.placements.get(id);
    if (!group || !placement) return;
    const faces: THREE.MeshBasicMaterial[] = [];
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const list = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of list) {
        if (material.name === "face" && material instanceof THREE.MeshBasicMaterial) faces.push(material);
      }
    });
    const face = faces[0];
    if (!face) return;
    const texture = faceTexture(title, label, image, missing, placement.width, placement.height);
    if (!texture) return;
    const previous = face.map;
    face.map = texture;
    face.needsUpdate = true;
    previous?.dispose();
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
      this.setTarget(0, 0);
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
    this.setZoom(Math.min(2.4, Math.max(0.45, 7 / Math.max(span, 1))));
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

  private create(placement: Placement, _object: DeskObject) {
    const w = Math.max(placement.width / UNIT, 0.4);
    const d = Math.max(placement.height / UNIT, 0.3);
    return stickerMesh(w, d);
  }

  private place(id: string) {
    const placement = this.placements.get(id);
    const group = this.byId.get(id);
    if (!placement || !group) return;
    const object = this.objects.get(placement.objectId);
    if (!object) return;
    const face = group.getObjectByName("face");
    if (face instanceof THREE.Mesh) {
      face.geometry.dispose();
      face.geometry = new THREE.PlaneGeometry(Math.max(placement.width / UNIT, 0.4), Math.max(placement.height / UNIT, 0.3));
    }
    group.position.set((placement.x + placement.width / 2) / UNIT, 0.02, (placement.y + placement.height / 2) / UNIT);
    group.rotation.y = object.rotation || 0;
  }

  private clearSelect(group: THREE.Group) {
    for (const name of ["ring", "nw", "ne", "sw", "se"]) {
      const node = group.getObjectByName(name);
      if (!node) continue;
      group.remove(node);
      node.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
          child.geometry.dispose();
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const material of materials) material.dispose();
        }
      });
    }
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
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    const aspect = width / height;
    const halfH = 9 / this.zoom;
    this.camera.left = -halfH * aspect;
    this.camera.right = halfH * aspect;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.position.set(this.target.x, 24, this.target.z);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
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
        material.map?.dispose();
        material.dispose();
      }
    });
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    this.renderer.render(this.scene, this.camera);
  };
}
