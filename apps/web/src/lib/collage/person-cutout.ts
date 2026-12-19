/** Lazy, on-device foreground extraction for scrapbook pages. */
import type { ImageSegmenter } from "@mediapipe/tasks-vision";

let segmenterPromise: Promise<ImageSegmenter> | undefined;

function getSegmenter(): Promise<ImageSegmenter> {
  segmenterPromise ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
    const wasm = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm");
    return ImageSegmenter.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: "https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass/resolve/main/selfie_multiclass_256x256.tflite" },
      runningMode: "IMAGE",
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })().catch((error) => { segmenterPromise = undefined; throw error; });
  return segmenterPromise;
}

export async function cutoutPerson(image: HTMLImageElement | ImageBitmap): Promise<ImageBitmap> {
  const segmenter = await getSegmenter();
  const result = segmenter.segment(image);
  try {
    const masks = result.confidenceMasks;
    if (!masks || masks.length < 5) throw new Error("Person mask unavailable");
    const width = masks[0]!.width;
    const height = masks[0]!.height;
    const alpha = new ImageData(width, height);
    const layers = masks.slice(1, 5).map((mask) => mask.getAsFloat32Array());
    let foreground = 0;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    for (let pixel = 0; pixel < width * height; pixel++) {
      const probability = Math.min(1, layers.reduce((sum, layer) => sum + layer[pixel]!, 0));
      const value = Math.round(Math.max(0, Math.min(1, (probability - 0.12) / 0.76)) * 255);
      const offset = pixel * 4;
      alpha.data[offset] = alpha.data[offset + 1] = alpha.data[offset + 2] = 255;
      alpha.data[offset + 3] = value;
      if (value > 128) {
        foreground++;
        const x = pixel % width, y = Math.floor(pixel / width);
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    if (foreground < width * height * 0.006) throw new Error("No person found in this photo");
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = width;
    maskCanvas.height = height;
    maskCanvas.getContext("2d")!.putImageData(alpha, 0, 0);

    // Cap the temporary bitmap while keeping enough detail for a 1080px export.
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(maskCanvas, 0, 0, canvas.width, canvas.height);
    const padding = 4;
    const sx = Math.max(0, Math.floor((minX - padding) / width * canvas.width));
    const sy = Math.max(0, Math.floor((minY - padding) / height * canvas.height));
    const ex = Math.min(canvas.width, Math.ceil((maxX + padding + 1) / width * canvas.width));
    const ey = Math.min(canvas.height, Math.ceil((maxY + padding + 1) / height * canvas.height));
    return createImageBitmap(canvas, sx, sy, ex - sx, ey - sy);
  } finally {
    result.close();
  }
}
