import type { NewWorld, ZoneColor } from "./types";

export function uid(): string {
  return crypto.randomUUID();
}

export const TEMPLATE_CHOICES = [
  {
    id: "blank",
    name: "Blank desk",
    line: "One room. Nothing placed.",
    body: "Start empty when the work does not fit a preset.",
  },
  {
    id: "everyday",
    name: "Everyday life",
    line: "Manuals, warranties, shopping.",
    body: "A home shelf for the papers you keep hunting down.",
  },
  {
    id: "study",
    name: "Study",
    line: "Seminar, readings, drafts.",
    body: "Keep a term together without moving the source files.",
  },
  {
    id: "studio",
    name: "Creative studio",
    line: "References, assets, in progress.",
    body: "Put source images next to the project they belong to.",
  },
  {
    id: "sample",
    name: "Lisbon, March",
    line: "A trip you can throw away.",
    body: "Tickets, the stay, and a note for the train. Sample notes and links only.",
  },
] as const;

export type TemplateId = (typeof TEMPLATE_CHOICES)[number]["id"];

function zone(
  label: string,
  color: ZoneColor,
  icon: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return { id: uid(), parentId: null, label, color, icon, x, y, width, height };
}

function note(title: string, notes: string, zoneId: string, x: number, y: number, z: number) {
  const id = uid();
  return {
    object: { id, kind: "note" as const, title, notes, url: null, path: null },
    placement: {
      id: uid(),
      objectId: id,
      zoneId,
      x,
      y,
      width: 220,
      height: 140,
      z,
      locked: false,
    },
  };
}

function link(title: string, url: string, zoneId: string, x: number, y: number, z: number) {
  const id = uid();
  return {
    object: { id, kind: "link" as const, title, notes: "", url, path: null },
    placement: {
      id: uid(),
      objectId: id,
      zoneId,
      x,
      y,
      width: 220,
      height: 140,
      z,
      locked: false,
    },
  };
}

export function buildTemplate(id: TemplateId): NewWorld {
  if (id === "blank") {
    return {
      name: "Desk",
      camera: { x: 660, y: 480, zoom: 1 },
      zones: [zone("Desk", "bone", "desk", 120, 120, 1080, 720)],
      objects: [],
      placements: [],
    };
  }
  if (id === "everyday") {
    return {
      name: "Home",
      camera: { x: 760, y: 520, zoom: 0.82 },
      zones: [
        zone("Manuals", "blue", "book", 120, 140, 560, 420),
        zone("Warranties", "red", "shield", 740, 140, 520, 420),
        zone("Shopping", "yellow", "bag", 120, 620, 1140, 300),
      ],
      objects: [],
      placements: [],
    };
  }
  if (id === "study") {
    return {
      name: "Study",
      camera: { x: 760, y: 520, zoom: 0.82 },
      zones: [
        zone("Seminar", "blue", "seminar", 120, 140, 540, 460),
        zone("Readings", "green", "book", 720, 140, 560, 460),
        zone("Drafts", "bone", "pencil", 120, 660, 1160, 280),
      ],
      objects: [],
      placements: [],
    };
  }
  if (id === "studio") {
    return {
      name: "Studio",
      camera: { x: 760, y: 540, zoom: 0.8 },
      zones: [
        zone("References", "yellow", "image", 120, 140, 500, 500),
        zone("Assets", "blue", "stack", 680, 140, 560, 500),
        zone("In progress", "green", "pencil", 120, 700, 1120, 280),
      ],
      objects: [],
      placements: [],
    };
  }

  const tickets = zone("Tickets", "blue", "ticket", 80, 120, 700, 480);
  const stay = zone("Stay", "yellow", "bed", 820, 120, 560, 480);
  const notes = zone("Notes", "green", "notebook", 80, 640, 1300, 360);
  const passport = note(
    "Passport",
    "Navy cover. Expires March 2028. Keep it with the tickets.",
    tickets.id,
    140,
    220,
    1,
  );
  const train = link("Train to Porto", "https://www.cp.pt", tickets.id, 400, 240, 2);
  const hotel = note(
    "Hotel on Rua da Prata",
    "The door code lives in the booking email. It is not written here.",
    stay.id,
    880,
    230,
    3,
  );
  const stayLink = link("Apartment listing", "https://www.airbnb.com", stay.id, 1120, 250, 4);
  const reading = note(
    "Reading for the train",
    "Chapter 4 of The Living Mountain, Nan Shepherd.",
    notes.id,
    160,
    740,
    5,
  );
  const pieces = [passport, train, hotel, stayLink, reading];
  return {
    name: "Lisbon, March",
    camera: { x: 760, y: 560, zoom: 0.78 },
    zones: [tickets, stay, notes],
    objects: pieces.map((piece) => piece.object),
    placements: pieces.map((piece) => piece.placement),
  };
}

export function buildStress(count = 1000): NewWorld {
  const safeCount = Math.max(1, Math.min(1000, Math.floor(count)));
  const columns = 40;
  const zoneId = uid();
  const objects = [];
  const placements = [];
  for (let index = 0; index < safeCount; index += 1) {
    const objectId = uid();
    const column = index % columns;
    const row = Math.floor(index / columns);
    objects.push({
      id: objectId,
      kind: "note" as const,
      title: `Marker ${index + 1}`,
      notes: "Synthetic marker for pan and zoom.",
      url: null,
      path: null,
    });
    placements.push({
      id: uid(),
      objectId,
      zoneId,
      x: 80 + column * 220,
      y: 80 + row * 160,
      width: 200,
      height: 132,
      z: index + 1,
      locked: false,
    });
  }
  const rows = Math.ceil(safeCount / columns);
  return {
    name: "Benchmark field",
    camera: { x: 520, y: 360, zoom: 0.45 },
    zones: [
      {
        id: zoneId,
        parentId: null,
        label: "Markers",
        x: 40,
        y: 40,
        width: columns * 220 + 80,
        height: rows * 160 + 80,
        color: "bone",
        icon: "square",
      },
    ],
    objects,
    placements,
  };
}
