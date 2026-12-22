import { v2 as cloudinary } from "cloudinary";

const ALLOWED_MIME_TYPES = new Set([
  "image/avif",
  "image/webp",
  "image/jpeg",
  "image/png",
  "image/gif",
]);

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

export function isCloudinaryConfigured(): boolean {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) return false;
  if (
    cloudName === "your-cloud-name" ||
    apiKey === "your-api-key" ||
    apiSecret === "your-api-secret"
  ) {
    return false;
  }
  return true;
}

function getConfiguredCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return cloudinary;
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Unsupported file format. Please upload AVIF, WEBP, JPG, PNG, or GIF.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File exceeds the 8MB size limit.";
  }
  return null;
}

export async function uploadImageToCloudinary(params: {
  buffer: Buffer;
  mimeType: string;
  folder: string;
}): Promise<{ url: string; publicId: string }> {
  const cld = getConfiguredCloudinary();
  const dataUri = `data:${params.mimeType};base64,${params.buffer.toString("base64")}`;

  const result = await cld.uploader.upload(dataUri, {
    folder: params.folder,
    resource_type: "image",
    transformation: [{ quality: "auto", fetch_format: "auto" }],
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}
