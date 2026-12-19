/** Write uncompressed ZIP files for the small, already-compressed PNG slide set. */
export async function zipPngSlides(slides: readonly Blob[]): Promise<Blob> {
  if (slides.length < 2 || slides.length > 10) throw new Error("Expected 2–10 slides");
  const encoder = new TextEncoder();
  const pieces: ArrayBuffer[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (let index = 0; index < slides.length; index++) {
    const data = new Uint8Array(await slides[index]!.arrayBuffer());
    const name = encoder.encode(`slide-${String(index + 1).padStart(2, "0")}.png`);
    if (data.length > 0xffffffff || offset + data.length > 0xffffffff) throw new Error("Carousel export is too large");
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;

    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(8, 0, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, data.length, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    pieces.push(local.buffer as ArrayBuffer, data.buffer as ArrayBuffer);

    const record = new Uint8Array(46 + name.length);
    const c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    record.set(name, 46);
    central.push(record);
    offset += local.length + data.length;
  }

  const centralSize = central.reduce((sum, record) => sum + record.length, 0);
  if (offset + centralSize > 0xffffffff) throw new Error("Carousel export is too large");
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, slides.length, true);
  e.setUint16(10, slides.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...pieces, ...central.map((record) => record.buffer as ArrayBuffer), end.buffer as ArrayBuffer], { type: "application/zip" });
}
