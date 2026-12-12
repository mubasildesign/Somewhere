export type ObjectKind = "file" | "folder" | "link" | "note" | "image" | "application" | "furniture" | "surface" | "model";

export type ZoneColor = "bone" | "blue" | "green" | "yellow" | "red";

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface WorldSummary {
  id: string;
  name: string;
  createdAt: string;
  archivedAt: string | null;
  placementCount: number;
  zoneCount: number;
  missingCount: number;
  zones: Array<{ label: string; color: ZoneColor }>;
}

export interface WorldHeader {
  id: string;
  name: string;
  createdAt: string;
  archivedAt: string | null;
}

export interface Zone {
  id: string;
  worldId: string;
  parentId: string | null;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: ZoneColor;
  icon: string;
}

export interface DeskObject {
  id: string;
  kind: ObjectKind;
  title: string;
  notes: string;
  url: string | null;
  path: string | null;
  fileName: string | null;
  status: "ready" | "present" | "missing";
  createdAt: string;
  updatedAt: string;
  prop: string | null;
  rotation: number;
}

export interface Placement {
  id: string;
  objectId: string;
  worldId: string;
  zoneId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  locked: boolean;
}

export interface WorldGraph {
  world: WorldHeader;
  zones: Zone[];
  objects: DeskObject[];
  placements: Placement[];
  camera: Camera;
  canUndo: boolean;
  canRedo: boolean;
}

export interface NewZone {
  id: string;
  parentId: string | null;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: ZoneColor;
  icon: string;
}

export interface NewObject {
  id: string;
  kind: ObjectKind;
  title: string;
  notes: string;
  url: string | null;
  path: string | null;
  prop?: string | null;
  rotation?: number;
}

export interface NewPlacement {
  id: string;
  objectId: string;
  zoneId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  locked: boolean;
}

export interface NewWorld {
  name: string;
  camera: Camera;
  zones: NewZone[];
  objects: NewObject[];
  placements: NewPlacement[];
}

export interface Manifest {
  format: "somewhere-world";
  version: 1;
  exportedAt: string;
  name: string;
  camera: Camera;
  zones: NewZone[];
  objects: NewObject[];
  placements: NewPlacement[];
}

export interface PlacementMove {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  zoneId: string | null;
}

export interface SearchHit {
  objectId: string;
  placementId: string | null;
  worldId: string | null;
  worldName: string | null;
  zoneLabel: string | null;
  title: string;
  kind: ObjectKind;
  status: string;
  fileName: string | null;
  path: string | null;
  snippet: string;
}

export interface OpenPlan {
  action: "url" | "path" | "confirm-app";
  target: string;
  title: string;
}

export interface StorageInfo {
  engine: string;
  path: string | null;
}

export interface AppFailure {
  code: string;
  message: string;
  retryable: boolean;
}
