import { describe, expect, it } from "bun:test";
import { collageTemplates } from "../../../web/src/lib/collage/templates";
import { scrapbookVariations } from "@tripsend/collage-templates";

describe("continuous carousel geometry", () => {
  it("places the same frame on both sides of each intended slide seam", () => {
    for (const template of collageTemplates.filter((item) => item.slides)) {
      expect(template.sharedFrames?.length).toBe((template.slides?.length ?? 1) - 1);
      for (let seam = 1; seam < template.slides!.length; seam++) {
        const crossing = template.sharedFrames!.filter((frame) => frame.x < seam && frame.x + frame.width > seam);
        expect(crossing).toHaveLength(1);
        const frame = crossing[0]!;
        const leftEdge = (frame.x + frame.width - seam) * template.width;
        const rightEdge = (frame.x - seam) * template.width;
        expect(leftEdge - rightEdge).toBeCloseTo(frame.width * template.width);
      }
    }
  });

  it("authors five structurally distinct scrapbook stories within the photo limit", () => {
    expect(scrapbookVariations).toHaveLength(5);
    const layouts = scrapbookVariations.map((template) => JSON.stringify({
      pages: template.slides?.map((slide) => slide.frames.map((frame) => [frame.x, frame.y, frame.width, frame.height, frame.treatment])),
      seams: template.sharedFrames?.map((frame) => [frame.x, frame.y, frame.width, frame.height]),
    }));
    expect(new Set(layouts).size).toBe(5);
    expect(new Set(scrapbookVariations.map((template) => template.slides?.[0]?.art?.motif)).size).toBe(5);
    for (const template of scrapbookVariations) {
      expect(template.slides?.length).toBeGreaterThanOrEqual(4);
      expect(template.slides?.length).toBeLessThanOrEqual(10);
      expect(template.slides!.flatMap((slide) => slide.frames).length).toBeLessThanOrEqual(20);
    }
  });
});

describe("editorial template families", () => {
  it("offers five different compositions and preserves legacy drafts", async () => {
    const { editorialTemplates } = await import("@tripsend/collage-templates");
    const { collageGalleryTemplates, collageTemplateById } = await import("../../../web/src/lib/collage/templates");
    expect(editorialTemplates.map((template) => template.style)).toEqual(["diary", "film-grid", "type-grid", "message", "panorama"]);
    expect(editorialTemplates.filter((template) => !template.slides)).toHaveLength(4);
    expect(editorialTemplates.filter((template) => template.slides)).toHaveLength(1);
    for (const template of editorialTemplates) {
      expect(collageGalleryTemplates.some((item) => item.id === template.id)).toBe(false);
      expect((template.slides ?? [template]).flatMap((slide) => slide.frames).length + (template.sharedFrames?.length ?? 0)).toBeLessThanOrEqual(20);
    }
    for (const legacy of scrapbookVariations) {
      expect(collageGalleryTemplates.some((item) => item.id === legacy.id)).toBe(false);
      expect(collageTemplateById.get(legacy.id)).toBe(legacy);
    }
  });
});

describe("reference-based story templates", () => {
  it("shows five different multi-slide families with valid shared photo sources", async () => {
    const { storyTemplates } = await import("@tripsend/collage-templates");
    const { collageGalleryTemplates } = await import("../../../web/src/lib/collage/templates");
    expect(storyTemplates.map((template) => template.story?.family)).toEqual(["editorial", "garden", "coast", "film", "postcard"]);
    expect(storyTemplates).toHaveLength(5);
    for (const template of storyTemplates) {
      expect(collageGalleryTemplates.some((item) => item.id === template.id)).toBe(true);
      expect(template.slides).toHaveLength(5);
      expect(template.sharedFrames).toHaveLength(4);
      expect(template.slides!.flatMap((slide) => slide.frames).length + template.sharedFrames!.length).toBeLessThanOrEqual(20);
      for (const [index, frame] of template.sharedFrames!.entries()) {
        expect(template.slides![index]!.frames.some((source) => source.id === frame.sourceSlotId)).toBe(true);
      }
      expect(new Set(template.slides!.map((slide) => JSON.stringify(slide.frames.map((frame) => [frame.x, frame.y, frame.width, frame.height])))).size).toBe(5);
    }
  });
});
