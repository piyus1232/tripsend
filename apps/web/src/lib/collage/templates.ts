import { editorialTemplates, scrapbookVariations, storyTemplates, type CollageSlideTemplate, type CollageTemplate, type PhotoFrame } from "@tripsend/collage-templates";
export type { CollageSlideTemplate, CollageTemplate, PhotoFrame } from "@tripsend/collage-templates";

const travelStorySlides: readonly CollageSlideTemplate[] = [
  { id: "travel-cover", width: 1080, height: 1350, background: "#eee6d9", accent: "#35483f",
    frames: [{ id: "cover-photo", x: 0.07, y: 0.12, width: 0.86, height: 0.68 }],
    caption: { x: 0.07, y: 0.9, width: 0.86, size: 0.065, color: "#35483f" } },
  { id: "travel-moments", width: 1080, height: 1350, background: "#35483f", accent: "#f8edda",
    frames: [
      { id: "moment-1", x: 0.06, y: 0.14, width: 0.88, height: 0.33 },
      { id: "moment-2", x: 0.06, y: 0.49, width: 0.43, height: 0.33 },
      { id: "moment-3", x: 0.51, y: 0.49, width: 0.43, height: 0.33 },
    ], caption: { x: 0.06, y: 0.91, width: 0.88, size: 0.055, color: "#f8edda" } },
  { id: "travel-detail", width: 1080, height: 1350, background: "#f9f5ee", accent: "#8c513c",
    frames: [
      { id: "detail-photo", x: 0.06, y: 0.13, width: 0.88, height: 0.68 },
      { id: "detail-inset", x: 0.55, y: 0.52, width: 0.33, height: 0.24, rotation: 0.07 },
    ], caption: { x: 0.06, y: 0.91, width: 0.88, size: 0.055, color: "#8c513c" } },
  { id: "travel-closing", width: 1080, height: 1350, background: "#dce5dd", accent: "#314e49",
    frames: [{ id: "closing-photo", x: 0.12, y: 0.16, width: 0.76, height: 0.62 }],
    caption: { x: 0.12, y: 0.9, width: 0.76, size: 0.06, color: "#314e49", align: "center" } },
];

const weekendSlides: readonly CollageSlideTemplate[] = [
  { id: "weekend-opening", width: 1080, height: 1350, background: "#171719", accent: "#fff7e8",
    frames: [
      { id: "opening-left", x: 0.05, y: 0.15, width: 0.44, height: 0.64 },
      { id: "opening-right", x: 0.51, y: 0.15, width: 0.44, height: 0.64 },
    ], caption: { x: 0.05, y: 0.9, width: 0.9, size: 0.06, color: "#fff7e8" } },
  { id: "weekend-middle", width: 1080, height: 1350, background: "#f3e2d3", accent: "#683f3e",
    frames: [
      { id: "middle-top", x: 0.08, y: 0.13, width: 0.84, height: 0.32 },
      { id: "middle-bottom", x: 0.08, y: 0.48, width: 0.84, height: 0.32 },
    ], caption: { x: 0.08, y: 0.91, width: 0.84, size: 0.055, color: "#683f3e" } },
  { id: "weekend-ending", width: 1080, height: 1350, background: "#d7d8c8", accent: "#3c453a",
    frames: [
      { id: "ending-left", x: 0.07, y: 0.16, width: 0.42, height: 0.6 },
      { id: "ending-right", x: 0.51, y: 0.16, width: 0.42, height: 0.6 },
    ], caption: { x: 0.07, y: 0.9, width: 0.86, size: 0.055, color: "#3c453a", align: "center" } },
];

const scrapbookColors = ["#f5ae3d", "#f5ae3d", "#7d9e85", "#c98b6a", "#1e2625", "#e8a145", "#19201f", "#d7a064", "#19201f", "#dc8e71"];
const scrapbookInserts: Record<number, PhotoFrame> = {
  2: { id: "detail-photo-2", x: 0.48, y: 0.44, width: 0.46, height: 0.49, treatment: "torn" },
  10: { id: "detail-photo-10", x: 0.04, y: 0.12, width: 0.47, height: 0.78, treatment: "torn" },
};
const scrapbookSlides: readonly CollageSlideTemplate[] = Array.from({ length: 10 }, (_, index) => ({
  id: `scrapbook-page-${index + 1}`,
  width: 1080, height: 1350,
  background: scrapbookColors[index]!, accent: "#fff9ef",
  frames: [{ id: `page-photo-${index + 1}`,
    x: [5, 7, 9].includes(index + 1) ? 0.08 : 0,
    y: [5, 7, 9].includes(index + 1) ? 0.07 : 0,
    width: [5, 7, 9].includes(index + 1) ? 0.84 : 1,
    height: [5, 7, 9].includes(index + 1) ? 0.85 : 1,
    treatment: [5, 7, 9].includes(index + 1) ? "torn" as const : "full" as const },
    ...(scrapbookInserts[index + 1] ? [scrapbookInserts[index + 1]!] : [])],
  caption: { x: 0.07, y: index === 0 ? 0.88 : 0.92, width: 0.86, size: index === 0 ? 0.074 : 0.048, color: "#fff9ef" },
}));

const scrapbookShared: readonly PhotoFrame[] = Array.from({ length: 9 }, (_, index) => ({
  id: `seam-${index + 1}`,
  sourceSlotId: `page-photo-${index + 1}`,
  x: index + 0.74 + (index % 3) * 0.05,
  y: 0.16 + (index % 4) * 0.07,
  width: 0.43,
  height: 0.59 - (index % 3) * 0.07,
  treatment: "torn" as const,
}));

export const collageTemplates: readonly CollageTemplate[] = [
  {
    id: "postcard-grid-v1", name: "Travel journal", description: "Four moments on one editorial page",
    width: 1080, height: 1350, background: "#f5efe4", accent: "#334f49",
    frames: [
      { id: "hero", x: 0.07, y: 0.13, width: 0.86, height: 0.43, radius: 0.012 },
      { id: "detail-a", x: 0.07, y: 0.585, width: 0.275, height: 0.245, radius: 0.01 },
      { id: "detail-b", x: 0.362, y: 0.585, width: 0.275, height: 0.245, radius: 0.01 },
      { id: "detail-c", x: 0.655, y: 0.585, width: 0.275, height: 0.245, radius: 0.01 },
    ],
    caption: { x: 0.07, y: 0.9, width: 0.86, size: 0.05, color: "#334f49" },
  },
  {
    id: "memory-board-v1", name: "Memory board", description: "Seven photos around a featured memory",
    width: 1080, height: 1350, background: "#efeae5", accent: "#7b514c",
    frames: [
      { id: "top-left", x: 0.04, y: 0.04, width: 0.44, height: 0.26 },
      { id: "top-right", x: 0.52, y: 0.04, width: 0.44, height: 0.26 },
      { id: "middle-left", x: 0.04, y: 0.32, width: 0.44, height: 0.3 },
      { id: "middle-right", x: 0.52, y: 0.32, width: 0.44, height: 0.3 },
      { id: "bottom-left", x: 0.04, y: 0.64, width: 0.44, height: 0.28 },
      { id: "bottom-right", x: 0.52, y: 0.64, width: 0.44, height: 0.28 },
      { id: "popup", x: 0.25, y: 0.38, width: 0.5, height: 0.35, radius: 0.024 },
    ],
    caption: { x: 0.04, y: 0.965, width: 0.92, size: 0.032, color: "#7b514c", align: "center" },
  },
  {
    id: "polaroid-pair-v1", name: "Postcards", description: "Two overlapping photo prints",
    width: 1080, height: 1350, background: "#dce8e5", accent: "#234b4b",
    frames: [
      { id: "back", x: 0.1, y: 0.16, width: 0.64, height: 0.52, rotation: -0.09 },
      { id: "front", x: 0.28, y: 0.38, width: 0.61, height: 0.46, rotation: 0.075 },
    ],
    caption: { x: 0.1, y: 0.93, width: 0.8, size: 0.05, color: "#234b4b", align: "center" },
  },
  {
    id: "film-roll-v1", name: "Day in frames", description: "Three wide moments on a film-inspired page",
    width: 1080, height: 1350, background: "#191919", accent: "#f2e6cc",
    frames: [
      { id: "scene-1", x: 0.09, y: 0.15, width: 0.82, height: 0.205 },
      { id: "scene-2", x: 0.09, y: 0.38, width: 0.82, height: 0.205 },
      { id: "scene-3", x: 0.09, y: 0.61, width: 0.82, height: 0.205 },
    ],
    caption: { x: 0.09, y: 0.905, width: 0.82, size: 0.05, color: "#f2e6cc" },
  },
  {
    id: "contact-sheet-v1", name: "Contact sheet", description: "Nine little moments in one clean grid",
    width: 1080, height: 1350, background: "#f8f7f3", accent: "#282b2a",
    frames: Array.from({ length: 9 }, (_, index) => ({
      id: `frame-${index + 1}`, x: 0.06 + (index % 3) * 0.297,
      y: 0.15 + Math.floor(index / 3) * 0.247, width: 0.277, height: 0.225,
    })),
    caption: { x: 0.06, y: 0.94, width: 0.88, size: 0.045, color: "#282b2a" },
  },
  { ...travelStorySlides[0]!, id: "travel-story-v1", name: "Travel story", description: "Four connected pages from start to finish", slides: travelStorySlides,
    sharedFrames: [
      { id: "seam-photo-1", x: 0.82, y: 0.2, width: 0.42, height: 0.53 },
      { id: "seam-photo-2", x: 1.82, y: 0.26, width: 0.38, height: 0.48 },
      { id: "seam-photo-3", x: 2.82, y: 0.25, width: 0.36, height: 0.48 },
    ] },
  { ...weekendSlides[0]!, id: "weekend-frames-v1", name: "Weekend frames", description: "Three pages with paired and wide photos", slides: weekendSlides,
    sharedFrames: [
      { id: "seam-photo-1", x: 0.8, y: 0.22, width: 0.42, height: 0.54 },
      { id: "seam-photo-2", x: 1.79, y: 0.22, width: 0.42, height: 0.54 },
    ] },
  { ...scrapbookSlides[0]!, id: "scrapbook-journey-v1", name: "Scrapbook journey", description: "Ten illustrated pages with continuous photos and torn-paper details", slides: scrapbookSlides, sharedFrames: scrapbookShared },
  ...editorialTemplates,
  ...storyTemplates,
  ...scrapbookVariations,
];

export const collageTemplateById = new Map(collageTemplates.map((template) => [template.id, template]));
const previousReviewIds = new Set([...scrapbookVariations, ...editorialTemplates].map((template) => template.id));
const storyTemplateIds = new Set(storyTemplates.map((template) => template.id));
export const collageGalleryTemplates = [
  ...storyTemplates,
  ...collageTemplates.filter((template) => template.slides && !previousReviewIds.has(template.id) && !storyTemplateIds.has(template.id)),
];
export const getTemplateSlides = (template: CollageTemplate): readonly CollageSlideTemplate[] => template.slides ?? [template];

/** Find the uppermost photo frame at normalized canvas coordinates. */
export function findCollageFrameAt(template: CollageSlideTemplate, x: number, y: number): PhotoFrame | undefined {
  for (let index = template.frames.length - 1; index >= 0; index--) {
    const frame = template.frames[index]!;
    const centerX = frame.x + frame.width / 2;
    const centerY = frame.y + frame.height / 2;
    const dx = (x - centerX) * template.width;
    const dy = (y - centerY) * template.height;
    const angle = frame.rotation ?? 0;
    const localX = (dx * Math.cos(angle) + dy * Math.sin(angle)) / template.width + centerX;
    const localY = (-dx * Math.sin(angle) + dy * Math.cos(angle)) / template.height + centerY;
    if (localX >= frame.x && localX <= frame.x + frame.width && localY >= frame.y && localY <= frame.y + frame.height) return frame;
  }
}
