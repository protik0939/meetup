export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  format: "avif" | "webp" | "jpeg" | "original";
}

const TARGET_MAX_BYTES = 95 * 1024; // Aim under 100 KB

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Picks the highest-efficiency format supported by the user's browser canvas encoder:
 * 1. image/avif (smallest file size)
 * 2. image/webp
 * 3. image/jpeg
 */
async function detectPreferredMime(canvas: HTMLCanvasElement): Promise<{
  mimeType: string;
  format: "avif" | "webp" | "jpeg";
}> {
  const avifTest = await canvasToBlob(canvas, "image/avif", 0.5);
  if (avifTest && avifTest.type === "image/avif" && avifTest.size > 0) {
    return { mimeType: "image/avif", format: "avif" };
  }

  const webpTest = await canvasToBlob(canvas, "image/webp", 0.5);
  if (webpTest && webpTest.type === "image/webp" && webpTest.size > 0) {
    return { mimeType: "image/webp", format: "webp" };
  }

  return { mimeType: "image/jpeg", format: "jpeg" };
}

function replaceExtension(filename: string, format: "avif" | "webp" | "jpeg"): string {
  const ext = format === "jpeg" ? "jpg" : format;
  const base = filename.replace(/\.[^/.]+$/, "") || "image";
  return `${base}.${ext}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Compresses and converts an image client-side to AVIF (with WebP/JPEG fallback),
 * iteratively tuning quality and dimensions to get as low as possible (< 100 KB).
 */
export async function compressImageClientSide(
  file: File,
  purpose: "cover" | "receipt" | "avatar" = "cover",
  targetMaxBytes = TARGET_MAX_BYTES,
): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  const img = await loadImageElement(file);
  const initialMaxDim =
    purpose === "avatar" ? 480 : purpose === "receipt" ? 1100 : 1200;

  let maxDim = Math.min(
    initialMaxDim,
    Math.max(img.naturalWidth, img.naturalHeight),
  );

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      format: "original",
    };
  }

  // Probe supported encoder on a small test canvas
  canvas.width = 4;
  canvas.height = 4;
  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, 0, 4, 4);
  const { mimeType, format } = await detectPreferredMime(canvas);

  let bestBlob: Blob | null = null;
  const qualitySteps = [0.7, 0.55, 0.42, 0.32, 0.24, 0.16, 0.1];

  for (let scalePass = 0; scalePass < 5; scalePass++) {
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);

    if (mimeType === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualitySteps) {
      const blob = await canvasToBlob(canvas, mimeType, q);
      if (!blob || blob.size === 0) continue;

      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }

      if (blob.size <= targetMaxBytes) {
        const compressedFile = new File(
          [blob],
          replaceExtension(file.name, format),
          { type: mimeType, lastModified: Date.now() },
        );
        return {
          file: compressedFile,
          originalBytes,
          compressedBytes: compressedFile.size,
          format,
        };
      }
    }

    if (maxDim <= 260) break;
    maxDim = Math.max(260, Math.round(maxDim * 0.72));
  }

  if (bestBlob && bestBlob.size < originalBytes) {
    const compressedFile = new File(
      [bestBlob],
      replaceExtension(file.name, format),
      { type: mimeType, lastModified: Date.now() },
    );
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      format,
    };
  }

  return {
    file,
    originalBytes,
    compressedBytes: originalBytes,
    format: "original",
  };
}
