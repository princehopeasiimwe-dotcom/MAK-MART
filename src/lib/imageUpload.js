import { supabase } from "./supabase";
import { uploadFile, getStorageProvider } from "../services/uploadService";

// Which R2 folder each Supabase bucket name maps to.
const R2_FOLDER_FOR_BUCKET = {
  "product-images": "products",
  "event-images": "events",
  "vendor-images": "vendors",
};

// Phone photos are often 3-8MB and every shape under the sun. We fix that in the
// browser before uploading, so the site stays fast and every picture looks the same:
//   shape "square" (products, services): a neat 800 x 800 square on white. The whole
//                  photo is kept (never cut off), small and long ones just get white
//                  borders. About 60-150KB each.
//   shape "free"   (banners, logos, posters): keeps its own shape, longest side 1200px.
// If anything goes wrong we just upload the original file.
export const SQUARE_SIZE = 800;
const FREE_MAX_SIDE = 1200;
const JPEG_QUALITY = 0.82;

export async function normaliseImage(file, { shape = "free" } = {}) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (shape === "square") {
      canvas.width = SQUARE_SIZE;
      canvas.height = SQUARE_SIZE;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, SQUARE_SIZE, SQUARE_SIZE);
      // fit the whole photo inside the square; never blow a tiny one up more than 2x
      const scale = Math.min(SQUARE_SIZE / bitmap.width, SQUARE_SIZE / bitmap.height, 2);
      const w = Math.round(bitmap.width * scale);
      const h = Math.round(bitmap.height * scale);
      ctx.drawImage(bitmap, Math.round((SQUARE_SIZE - w) / 2), Math.round((SQUARE_SIZE - h) / 2), w, h);
    } else {
      const scale = Math.min(1, FREE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }

    if (bitmap.close) bitmap.close();

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );

    if (!blob) return file;
    // a "free" picture that is already smaller than our result stays as it was
    if (shape !== "square" && blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
      type: "image/jpeg",
    });
  } catch {
    return file;
  }
}

// Uploads a file into a bucket under a folder named after the
// current auth user (matches the storage RLS policies, which
// require the first path segment to equal auth.uid()).
// Returns the public URL, or throws on failure.
export async function uploadImage(bucket, file, userId, options = {}) {
  if (!file) {
    throw new Error("No file selected.");
  }

  if (!userId) {
    throw new Error("You must be signed in to upload images.");
  }

  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  file = await normaliseImage(file, { shape: options.shape });

  const maxSizeBytes = 5 * 1024 * 1024; // 5MB (after shrinking)

  if (file.size > maxSizeBytes) {
    throw new Error("Image is too large. Please pick one under 5MB.");
  }

  // Photos go to Cloudflare R2 when VITE_STORAGE_PROVIDER=r2 (10GB free), so
  // Supabase only has to hold the database. Anything else uses Supabase Storage.
  if (getStorageProvider() === "r2") {
    return uploadFile(file, {
      folder: R2_FOLDER_FOR_BUCKET[bucket] || "temp",
      userId,
    });
  }

  const fileExt = file.name.split(".").pop();
  const fileName = `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${fileExt}`;
  const filePath = `${userId}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(bucket).getPublicUrl(filePath);

  return publicUrl;
}