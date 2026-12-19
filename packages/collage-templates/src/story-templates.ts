import type { CollageSlideTemplate, CollageTemplate, PhotoFrame } from "./index";

type Family = NonNullable<CollageSlideTemplate["story"]>["family"];
type Frame = readonly [id: string, x: number, y: number, width: number, height: number, treatment?: PhotoFrame["treatment"], rotation?: number];

function page(id: string, family: Family, index: number, count: number, background: string, accent: string,
  frames: readonly Frame[], captionY = 0.9): CollageSlideTemplate {
  return { id, width: 1080, height: 1350, background, accent,
    frames: frames.map(([frameId, x, y, width, height, treatment, rotation]) => ({ id: frameId, x, y, width, height, treatment, rotation, radius: 0 })),
    caption: { x: 0.07, y: captionY, width: 0.86, size: 0.055, color: accent },
    story: { family, pageIndex: index, pageCount: count },
  };
}

function story(id: string, name: string, description: string, pages: readonly CollageSlideTemplate[],
  seams: readonly [x: number, y: number, width: number, height: number, treatment: PhotoFrame["treatment"], sourceSlotId: string][]): CollageTemplate {
  if (seams.length !== pages.length - 1) throw new Error(`Invalid seams for ${id}`);
  return { ...pages[0]!, id, name, description, slides: pages,
    sharedFrames: seams.map(([x, y, width, height, treatment, sourceSlotId], index) => ({
      id: `${id}-seam-${index + 1}`, x: index + x, y, width, height, treatment, sourceSlotId, radius: 0,
    })) };
}

/** Original templates informed by three user-supplied carousel recordings. Each page is authored separately. */
export const storyTemplates: readonly CollageTemplate[] = [
  story("city-light-pages-v1", "City light pages", "Clean white travel pages with changing photo compositions", [
    page("city-light-1", "editorial", 0, 5, "#f8f8f6", "#20201e", [["hero-1", 0.53, 0.04, 0.42, 0.83, "border"], ["portrait-1", 0.04, 0.04, 0.42, 0.62, "border"]], 0.92),
    page("city-light-2", "editorial", 1, 5, "#ffffff", "#20201e", [["top-2", 0.04, 0.04, 0.44, 0.44, "border"], ["bottom-2", 0.04, 0.50, 0.44, 0.43, "border"], ["tall-2", 0.54, 0.04, 0.42, 0.89, "border"]], 0.95),
    page("city-light-3", "editorial", 2, 5, "#ffffff", "#20201e", [["wide-3", 0.04, 0.06, 0.92, 0.56, "border"], ["detail-3", 0.32, 0.66, 0.57, 0.28, "border"]], 0.94),
    page("city-light-4", "editorial", 3, 5, "#f8f8f6", "#20201e", [["left-4", 0.02, 0.08, 0.6, 0.85, "border"], ["right-4", 0.65, 0.2, 0.32, 0.61, "border"]], 0.94),
    page("city-light-5", "editorial", 4, 5, "#ffffff", "#20201e", [["cover-5", 0.04, 0.04, 0.92, 0.9, "border"]], 0.94),
  ], [[0.82, 0.35, 0.35, 0.5, "border", "hero-1"], [0.78, 0.12, 0.42, 0.6, "border", "tall-2"], [0.81, 0.5, 0.38, 0.38, "border", "wide-3"], [0.8, 0.24, 0.39, 0.55, "border", "left-4"]]),

  story("rajasthan-album-v1", "Rajasthan album", "Flowered scrapbook pages, photo stamps and souvenir details", [
    page("rajasthan-1", "garden", 0, 5, "#e9d7bc", "#fff8ed", [["main-1", 0, 0, 1, 1, "full"], ["stamp-1", 0.06, 0.47, 0.38, 0.43, "stamp"], ["camera-shot-1", 0.67, 0.11, 0.23, 0.15, "full", 0.09]], 0.87),
    page("rajasthan-2", "garden", 1, 5, "#ab6d4b", "#fff8ed", [["main-2", 0, 0, 1, 1, "full"], ["portrait-2", 0.52, 0.38, 0.38, 0.47, "stamp"]], 0.9),
    page("rajasthan-3", "garden", 2, 5, "#e9d7bc", "#fff8ed", [["main-3", 0.03, 0.07, 0.94, 0.87, "border"], ["detail-3", -0.06, 0.56, 0.36, 0.33, "polaroid"]], 0.9),
    page("rajasthan-4", "garden", 3, 5, "#5d6655", "#fff8ed", [["main-4", 0, 0, 1, 1, "full"], ["portrait-4", 0.49, 0.22, 0.45, 0.58, "polaroid"]], 0.91),
    page("rajasthan-5", "garden", 4, 5, "#d8b496", "#fff8ed", [["main-5", 0.04, 0.05, 0.92, 0.89, "border"]], 0.9),
  ], [[0.76, 0.14, 0.42, 0.54, "stamp", "main-1"], [0.79, 0.52, 0.4, 0.35, "polaroid", "portrait-2"], [0.79, 0.2, 0.39, 0.57, "stamp", "main-3"], [0.77, 0.32, 0.42, 0.48, "polaroid", "portrait-4"]]),

  story("sea-scrapbook-v1", "Sea scrapbook", "Warm sea photos, bold paper pieces and white hand-drawn marks", [
    page("sea-scrapbook-1", "coast", 0, 5, "#e7a436", "#fff7e7", [["sea-1", 0, 0, 0.81, 1, "full"], ["detail-1", 0.82, 0.07, 0.29, 0.44, "torn"]], 0.9),
    page("sea-scrapbook-2", "coast", 1, 5, "#e8a832", "#fff7e7", [["door-2", 0.04, 0.03, 0.7, 0.93, "full"], ["walk-2", 0.64, 0.44, 0.43, 0.44, "torn"]], 0.93),
    page("sea-scrapbook-3", "coast", 2, 5, "#1e2422", "#fff7e7", [["palms-3", 0, 0, 1, 1, "full"], ["stamp-3", 0.05, 0.51, 0.42, 0.36, "stamp"]], 0.9),
    page("sea-scrapbook-4", "coast", 3, 5, "#191d1c", "#fff7e7", [["sunset-4", 0, 0, 1, 1, "full"], ["portrait-4", 0.08, 0.06, 0.69, 0.79, "torn"]], 0.89),
    page("sea-scrapbook-5", "coast", 4, 5, "#e9a93a", "#fff7e7", [["sky-5", 0.01, 0.02, 0.49, 0.96, "full"], ["sun-5", 0.52, 0.02, 0.47, 0.96, "full"]], 0.9),
  ], [[0.77, 0, 0.43, 1, "torn", "sea-1"], [0.79, 0.1, 0.41, 0.9, "torn", "door-2"], [0.76, 0, 0.45, 1, "torn", "palms-3"], [0.76, 0, 0.48, 1, "torn", "sunset-4"]]),

  story("sunset-reel-v1", "Sunset reel", "Dark film frames and golden-hour photography", [
    page("sunset-reel-1", "film", 0, 5, "#182123", "#f1cc84", [["hero-1", 0, 0, 1, 1, "full"], ["strip-1", 0.13, 0.14, 0.38, 0.57, "film", -0.11]], 0.9),
    page("sunset-reel-2", "film", 1, 5, "#202525", "#f1cc84", [["land-2", 0.02, 0.06, 0.96, 0.86, "border"], ["strip-2", 0.55, 0.17, 0.31, 0.59, "film", 0.08]], 0.91),
    page("sunset-reel-3", "film", 2, 5, "#252427", "#f1cc84", [["left-3", 0.04, 0.05, 0.42, 0.82, "film"], ["right-3", 0.54, 0.16, 0.42, 0.72, "film"]], 0.9),
    page("sunset-reel-4", "film", 3, 5, "#181f22", "#f1cc84", [["wide-4", 0.02, 0.04, 0.96, 0.9, "full"], ["detail-4", 0.07, 0.56, 0.38, 0.31, "film"]], 0.9),
    page("sunset-reel-5", "film", 4, 5, "#212022", "#f1cc84", [["end-5", 0.08, 0.08, 0.84, 0.77, "film"]], 0.9),
  ], [[0.77, 0.3, 0.41, 0.51, "film", "strip-1"], [0.79, 0.22, 0.4, 0.55, "film", "land-2"], [0.77, 0.51, 0.43, 0.33, "film", "right-3"], [0.8, 0.16, 0.38, 0.58, "film", "wide-4"]]),

  story("postcard-route-v1", "Postcard route", "Layered paper prints, travel marks and a connected photo trail", [
    page("postcard-route-1", "postcard", 0, 5, "#e7e4d8", "#31433d", [["map-1", 0.09, 0.13, 0.61, 0.61, "polaroid", -0.07], ["detail-1", 0.57, 0.52, 0.29, 0.26, "stamp", 0.08]], 0.92),
    page("postcard-route-2", "postcard", 1, 5, "#d1d9d0", "#31433d", [["hero-2", 0.1, 0.06, 0.78, 0.83, "polaroid", 0.04], ["detail-2", -0.04, 0.49, 0.37, 0.31, "stamp", -0.08]], 0.93),
    page("postcard-route-3", "postcard", 2, 5, "#eae0cf", "#31433d", [["top-3", 0.08, 0.06, 0.8, 0.4, "polaroid", -0.03], ["bottom-3", 0.18, 0.49, 0.72, 0.39, "polaroid", 0.04]], 0.94),
    page("postcard-route-4", "postcard", 3, 5, "#cdd7d3", "#31433d", [["main-4", 0.05, 0.04, 0.9, 0.84, "stamp"], ["stamp-4", 0.65, 0.52, 0.25, 0.26, "polaroid", 0.08]], 0.92),
    page("postcard-route-5", "postcard", 4, 5, "#ebe5d8", "#31433d", [["last-5", 0.11, 0.08, 0.78, 0.78, "polaroid", -0.02]], 0.93),
  ], [[0.77, 0.4, 0.43, 0.43, "polaroid", "map-1"], [0.81, 0.14, 0.36, 0.59, "stamp", "hero-2"], [0.77, 0.51, 0.43, 0.36, "polaroid", "bottom-3"], [0.79, 0.24, 0.41, 0.51, "stamp", "main-4"]]),
];
