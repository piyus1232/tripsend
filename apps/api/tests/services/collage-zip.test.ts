import { describe, expect, it } from "bun:test";
import { zipPngSlides } from "../../../web/src/lib/collage/zip";

describe("carousel ZIP export", () => {
  it("stores numbered PNGs in slide order with valid directory offsets", async () => {
    const first = new Blob([Uint8Array.of(1, 2, 3)], { type: "image/png" });
    const second = new Blob([Uint8Array.of(4, 5)], { type: "image/png" });
    const bytes = new Uint8Array(await (await zipPngSlides([first, second])).arrayBuffer());
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let central = view.getUint32(end + 16, true);
    for (const [index, expected] of [[1, [1, 2, 3]], [2, [4, 5]]] as const) {
      expect(view.getUint32(central, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(central + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(central + 46, central + 46 + nameLength));
      expect(name).toBe(`slide-0${index}.png`);
      const local = view.getUint32(central + 42, true);
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const dataStart = local + 30 + view.getUint16(local + 26, true);
      expect([...bytes.subarray(dataStart, dataStart + expected.length)]).toEqual([...expected]);
      central += 46 + nameLength;
    }
  });
});
