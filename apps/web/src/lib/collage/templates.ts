export interface PhotoFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  radius?: number;
}

export interface CollageTemplate {
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
  background: string;
  accent: string;
  frames: readonly PhotoFrame[];
  caption: { x: number; y: number; width: number; size: number; color: string; align?: "start" | "center" | "end" };
}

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
];

export const collageTemplateById = new Map(collageTemplates.map((template) => [template.id, template]));

/** Find the uppermost photo frame at normalized canvas coordinates. */
export function findCollageFrameAt(template: CollageTemplate, x: number, y: number): PhotoFrame | undefined {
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
