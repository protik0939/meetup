export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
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
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function detectPreferredMime(canvas: HTMLCanvasElement): Promise<string> {
  const test = await canvasToBlob(canvas, "image/webp", 0.5);
  if (test && test.type === "image/webp") {
    return "image/webp";
  }
  return "image/jpeg";
}

function replaceExtension(filename: string, mimeType: string): string {
  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const base = filename.replace(/\.[^/.]+$/, "") || "image";
  return `${base}.${ext}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Compresses an image file client-side using HTML5 Canvas, targeting < 100 KB
 * by iteratively tuning WebP/JPEG quality and dimensions.
 */
export async function compressImageClientSide(
  file: File,
  purpose: "cover" | "receipt" | "avatar" = "cover",
  targetMaxBytes = TARGET_MAX_BYTES,
): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  // Decode image via browser Image element
  const img = await loadImageElement(file);
  const initialMaxDim =
    purpose === "avatar" ? 512 : purpose === "receipt" ? 1200 : 1280;

  let maxDim = Math.min(
    initialMaxDim,
    Math.max(img.naturalWidth, img.naturalHeight),
  );

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  // Tiny probe to pick WebP if supported, else JPEG
  canvas.width = 2;
  canvas.height = 2;
  const mimeType = await detectPreferredMime(canvas);

  let bestBlob: Blob | null = null;
  const qualitySteps = [0.78, 0.62, 0.48, 0.36, 0.26, 0.18, 0.12];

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

    // White background fallback for JPEG transparency
    if (mimeType === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualitySteps) {
      const blob = await canvasToBlob(canvas, mimeType, q);
      if (!blob) continue;

      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }

      if (blob.size <= targetMaxBytes) {
        const compressedFile = new File(
          [blob],
          replaceExtension(file.name, mimeType),
          { type: mimeType, lastModified: Date.now() },
        );
        return {
          file: compressedFile,
          originalBytes,
          compressedBytes: compressedFile.size,
        };
      }
    }

    // Reduce dimensions by 25% for next pass (down to 280px minimum)
    if (maxDim <= 280) break;
    maxDim = Math.max(280, Math.round(maxDim * 0.75));
  }

  // Return the smallest compressed version achieved (or original if original was already smaller)
  if (bestBlob && bestBlob.size < originalBytes) {
    const compressedFile = new File(
      [bestBlob],
      replaceExtension(file.name, mimeType),
      { type: mimeType, lastModified: Date.now() },
    );
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  }

  return { file, originalBytes, compressedBytes: originalBytes };
}
