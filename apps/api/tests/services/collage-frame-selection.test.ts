import { describe, expect, it } from "bun:test";
import { collageTemplates, findCollageFrameAt } from "../../../web/src/lib/collage/templates";

describe("collage frame selection", () => {
  it("selects the uppermost frame where photos overlap", () => {
    const template = collageTemplates.find((item) => item.id === "memory-board-v1")!;
    expect(findCollageFrameAt(template, 0.5, 0.5)?.id).toBe("popup");
  });

  it("uses the rotated frame bounds for photo selection", () => {
    const template = collageTemplates.find((item) => item.id === "polaroid-pair-v1")!;
    const frame = template.frames[1]!;
    const centerX = frame.x + frame.width / 2;
    const centerY = frame.y + frame.height / 2;
    const localX = frame.x + frame.width * 0.02;
    const localY = frame.y + frame.height * 0.02;
    const dx = (localX - centerX) * template.width;
    const dy = (localY - centerY) * template.height;
    const angle = frame.rotation!;
    const x = centerX + (dx * Math.cos(angle) - dy * Math.sin(angle)) / template.width;
    const y = centerY + (dx * Math.sin(angle) + dy * Math.cos(angle)) / template.height;
    expect(findCollageFrameAt(template, x, y)?.id).toBe("front");
  });

  it("returns no frame outside the layout", () => {
    expect(findCollageFrameAt(collageTemplates[0]!, 0.98, 0.98)).toBeUndefined();
  });
});
