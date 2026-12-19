export interface PhotoFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  radius?: number;
  sourceSlotId?: string;
  treatment?: "full" | "torn" | "cutout" | "border" | "stamp" | "polaroid" | "film" | "arch";
}

export interface CollageSlideTemplate {
  id: string;
  width: number;
  height: number;
  background: string;
  accent: string;
  frames: readonly PhotoFrame[];
  caption: { x: number; y: number; width: number; size: number; color: string; align?: "start" | "center" | "end" };
  style?: "diary" | "film-grid" | "type-grid" | "message" | "panorama";
  story?: { family: "editorial" | "garden" | "coast" | "film" | "postcard"; pageIndex: number; pageCount: number };
  art?: { motif: "coast" | "postcard" | "sunset" | "wildflower" | "night"; pageIndex: number; pageCount: number; texture?: boolean; cutoutDefault?: boolean };
}

export interface CollageTemplate extends CollageSlideTemplate {
  name: string;
  description: string;
  slides?: readonly CollageSlideTemplate[];
  sharedFrames?: readonly PhotoFrame[];
}

type Motif = NonNullable<CollageSlideTemplate["art"]>["motif"];
type Box = readonly [x: number, y: number, width: number, height: number];
type PageDesign = {
  background: string;
  main: Box;
  mainTreatment?: PhotoFrame["treatment"];
  details?: readonly { box: Box; rotation?: number }[];
  cutout?: boolean;
  texture?: boolean;
};
type SeamDesign = Box;

const FULL: Box = [0, 0, 1, 1];

function makeVariation(id: string, name: string, description: string, motif: Motif,
  pages: readonly PageDesign[], seams: readonly SeamDesign[]): CollageTemplate {
  if (seams.length !== pages.length - 1) throw new Error(`Invalid seams for ${id}`);
  const slides: CollageSlideTemplate[] = pages.map((page, index) => ({
    id: `${id}-page-${index + 1}`, width: 1080, height: 1350,
    background: page.background, accent: "#fff9ee",
    frames: [
      { id: `main-${index + 1}`, x: page.main[0], y: page.main[1], width: page.main[2], height: page.main[3], treatment: page.mainTreatment ?? "full" },
      ...(page.details ?? []).map((detail, detailIndex) => ({
        id: `detail-${index + 1}-${detailIndex + 1}`, x: detail.box[0], y: detail.box[1], width: detail.box[2], height: detail.box[3],
        treatment: "torn" as const, rotation: detail.rotation,
      })),
    ],
    caption: { x: 0.07, y: 0.9, width: 0.86, size: 0.057, color: "#fff9ee" },
    art: { motif, pageIndex: index, pageCount: pages.length, texture: page.texture, cutoutDefault: page.cutout },
  }));
  const sharedFrames: PhotoFrame[] = seams.map((box, index) => ({
    id: `bridge-${index + 1}`, sourceSlotId: `main-${index + 1}`,
    x: index + box[0], y: box[1], width: box[2], height: box[3], treatment: "torn",
  }));
  return { ...slides[0]!, id, name, description, slides, sharedFrames };
}

/** Five authored page sequences. Coordinates are fractions of a 1080 × 1350 slide. */
export const scrapbookVariations: readonly CollageTemplate[] = [
  makeVariation("coastal-notes-v1", "Coastal notes", "Airy sea views, torn edges and overlapping memories", "coast", [
    { background: "#7ca9bb", main: FULL, details: [{ box: [0.56, 0.09, 0.36, 0.38], rotation: -0.045 }] },
    { background: "#f5dfbb", main: [0.05, 0.04, 0.9, 0.91], mainTreatment: "torn", texture: true, details: [{ box: [0.06, 0.55, 0.43, 0.31], rotation: 0.045 }] },
    { background: "#d39e75", main: FULL, cutout: true },
    { background: "#192e38", main: [0.09, 0.08, 0.82, 0.84], mainTreatment: "torn", texture: true },
    { background: "#b4c5bc", main: FULL, details: [{ box: [0.07, 0.14, 0.41, 0.49], rotation: -0.035 }] },
  ], [[0.76, 0.3, 0.4, 0.49], [0.81, 0.13, 0.36, 0.59], [0.72, 0.47, 0.43, 0.35], [0.79, 0.2, 0.39, 0.6]]),

  makeVariation("postcard-trail-v1", "Postcard trail", "Layered travel prints and handwritten postcard marks", "postcard", [
    { background: "#ece2d0", main: [0.08, 0.11, 0.8, 0.71], mainTreatment: "torn", texture: true, details: [{ box: [0.52, 0.51, 0.4, 0.29], rotation: 0.075 }] },
    { background: "#9b6953", main: FULL, details: [{ box: [0.08, 0.49, 0.4, 0.35], rotation: -0.055 }] },
    { background: "#283e3b", main: [0.12, 0.08, 0.76, 0.84], mainTreatment: "torn", texture: true },
    { background: "#d4af88", main: FULL, details: [{ box: [0.54, 0.12, 0.38, 0.34], rotation: 0.065 }] },
    { background: "#f0e6d5", main: [0.08, 0.08, 0.84, 0.78], mainTreatment: "torn", texture: true, details: [{ box: [0.1, 0.59, 0.32, 0.26], rotation: -0.055 }] },
    { background: "#a9b8a4", main: FULL },
  ], [[0.77, 0.14, 0.41, 0.52], [0.7, 0.33, 0.46, 0.42], [0.81, 0.56, 0.33, 0.3], [0.73, 0.18, 0.42, 0.59], [0.79, 0.35, 0.4, 0.47]]),

  makeVariation("golden-hour-pages-v1", "Golden hour pages", "Warm portraits, sunset layers and hand-drawn rays", "sunset", [
    { background: "#c7815a", main: FULL, cutout: true },
    { background: "#513d47", main: [0.06, 0.07, 0.87, 0.86], mainTreatment: "torn", texture: true, details: [{ box: [0.54, 0.1, 0.34, 0.35], rotation: 0.04 }] },
    { background: "#efb96c", main: FULL, details: [{ box: [0.06, 0.12, 0.43, 0.4], rotation: -0.045 }] },
    { background: "#342c3e", main: [0.09, 0.08, 0.82, 0.83], mainTreatment: "torn", texture: true },
    { background: "#d58e69", main: FULL, cutout: true },
  ], [[0.72, 0.39, 0.44, 0.42], [0.78, 0.18, 0.39, 0.61], [0.75, 0.5, 0.42, 0.32], [0.81, 0.22, 0.35, 0.54]]),

  makeVariation("wildflower-memories-v1", "Wildflower memories", "Soft paper, garden doodles and portrait photo pieces", "wildflower", [
    { background: "#ede5d7", main: [0.08, 0.09, 0.84, 0.79], mainTreatment: "torn", texture: true },
    { background: "#8b9d85", main: FULL, details: [{ box: [0.56, 0.42, 0.35, 0.43], rotation: 0.04 }] },
    { background: "#e5b7a2", main: [0.07, 0.08, 0.86, 0.85], mainTreatment: "torn", texture: true, details: [{ box: [0.07, 0.55, 0.32, 0.29], rotation: -0.07 }] },
    { background: "#5b746b", main: FULL, cutout: true },
    { background: "#f1e8dc", main: [0.07, 0.13, 0.86, 0.74], mainTreatment: "torn", texture: true },
    { background: "#b97d77", main: FULL },
  ], [[0.8, 0.19, 0.37, 0.56], [0.73, 0.47, 0.44, 0.37], [0.81, 0.2, 0.35, 0.62], [0.7, 0.35, 0.47, 0.43], [0.78, 0.12, 0.4, 0.52]]),

  makeVariation("after-dark-journal-v1", "After dark journal", "Night scenes, torn prints and ink-white sketches", "night", [
    { background: "#151e28", main: FULL, details: [{ box: [0.52, 0.1, 0.41, 0.39], rotation: 0.045 }] },
    { background: "#20232a", main: [0.08, 0.08, 0.84, 0.83], mainTreatment: "torn", texture: true },
    { background: "#334153", main: FULL, cutout: true },
    { background: "#1d2835", main: [0.06, 0.11, 0.88, 0.76], mainTreatment: "torn", texture: true, details: [{ box: [0.12, 0.54, 0.34, 0.29], rotation: -0.055 }] },
    { background: "#3b3541", main: FULL, details: [{ box: [0.08, 0.19, 0.37, 0.41], rotation: -0.04 }] },
  ], [[0.79, 0.36, 0.4, 0.44], [0.71, 0.16, 0.44, 0.6], [0.82, 0.45, 0.36, 0.38], [0.75, 0.21, 0.42, 0.58]]),
];

/** Five different composition families. Legacy scrapbook variations remain registered for saved drafts. */
const editorialCaption = (color: string, x = 0.07, y = 0.92, width = 0.86, size = 0.055) => ({ x, y, width, size, color });
const photo = (id: string, x: number, y: number, width: number, height: number, radius = 0): PhotoFrame =>
  ({ id, x, y, width, height, radius });

const panoramaSlides: readonly CollageSlideTemplate[] = [
  { id: "panorama-intro", width: 1080, height: 1350, background: "#f6f2e9", accent: "#202c2b", style: "panorama",
    frames: [photo("opening", 0.07, 0.19, 0.86, 0.58), photo("detail-1", 0.07, 0.795, 0.25, 0.115)],
    caption: editorialCaption("#202c2b", 0.07, 0.12, 0.86, 0.075) },
  { id: "panorama-middle", width: 1080, height: 1350, background: "#f6f2e9", accent: "#202c2b", style: "panorama",
    frames: [photo("middle", 0.07, 0.19, 0.86, 0.58), photo("detail-2", 0.68, 0.795, 0.25, 0.115)],
    caption: editorialCaption("#202c2b", 0.07, 0.12, 0.86, 0.075) },
  { id: "panorama-end", width: 1080, height: 1350, background: "#f6f2e9", accent: "#202c2b", style: "panorama",
    frames: [photo("ending", 0.07, 0.19, 0.86, 0.58), photo("detail-3", 0.07, 0.795, 0.25, 0.115)],
    caption: editorialCaption("#202c2b", 0.07, 0.12, 0.86, 0.075) },
];

export const editorialTemplates: readonly CollageTemplate[] = [
  { id: "trip-diary-v1", name: "Trip diary", description: "One large cover photo and six moments in a journal page",
    width: 1080, height: 1350, background: "#eeeae2", accent: "#252725", style: "diary",
    frames: [photo("cover", 0, 0, 1, 0.55), ...Array.from({ length: 6 }, (_, i) =>
      photo(`memory-${i + 1}`, 0.045 + (i % 3) * 0.307, 0.605 + Math.floor(i / 3) * 0.155, 0.295, 0.14))],
    caption: editorialCaption("#ffffff", 0.06, 0.445, 0.87, 0.09) },
  { id: "midnight-contact-v1", name: "Midnight contact", description: "Nine square film frames on a black page",
    width: 1080, height: 1350, background: "#0e0e0e", accent: "#ffffff", style: "film-grid",
    frames: Array.from({ length: 9 }, (_, i) =>
      photo(`film-${i + 1}`, 0.035 + (i % 3) * 0.312, 0.085 + Math.floor(i / 3) * 0.292, 0.305, 0.255)),
    caption: editorialCaption("#ffffff", 0.04, 0.96, 0.92, 0.035) },
  { id: "little-things-v1", name: "Little things", description: "Alternating photos and words in a white editorial grid",
    width: 1080, height: 1350, background: "#f8f7f2", accent: "#292b29", style: "type-grid",
    frames: [photo("day-1", 0.025, 0.055, 0.31, 0.27), photo("day-2", 0.665, 0.055, 0.31, 0.27),
      photo("day-3", 0.345, 0.335, 0.31, 0.27), photo("day-4", 0.025, 0.615, 0.31, 0.27),
      photo("day-5", 0.665, 0.615, 0.31, 0.27)],
    caption: editorialCaption("#292b29", 0.35, 0.19, 0.3, 0.037) },
  { id: "sent-with-love-v1", name: "Sent with love", description: "Two photo messages inside a playful conversation",
    width: 1080, height: 1350, background: "#faf9f6", accent: "#2c2c2c", style: "message",
    frames: [photo("message-photo-1", 0.25, 0.16, 0.68, 0.27, 0.025), photo("message-photo-2", 0.07, 0.52, 0.65, 0.27, 0.025)],
    caption: editorialCaption("#333333", 0.14, 0.88, 0.7, 0.04) },
  { ...panoramaSlides[0]!, id: "wide-open-v1", name: "Wide open", description: "Three calm pages with photos continuing across the swipe",
    slides: panoramaSlides, sharedFrames: [
      { id: "wide-seam-1", sourceSlotId: "opening", x: 0.72, y: 0.26, width: 0.56, height: 0.35, treatment: "full" },
      { id: "wide-seam-2", sourceSlotId: "middle", x: 1.72, y: 0.39, width: 0.56, height: 0.35, treatment: "full" },
    ] },
];

export { storyTemplates } from "./story-templates";
