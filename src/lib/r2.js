import {
  deleteFile,
  getStorageProvider,
  uploadFile,
} from "../services/uploadService";
import {
  generateR2Key,
  getR2PublicUrl,
  R2_FOLDERS,
  UPLOAD_CONFIG,
} from "./uploadConfig";

export { generateR2Key, getR2PublicUrl, R2_FOLDERS, UPLOAD_CONFIG };

export async function uploadToR2(file, folder, userId) {
  if (getStorageProvider() !== "r2") {
    throw new Error("R2 is not configured as the active storage provider.");
  }

  return uploadFile(file, { folder, userId });
}

export function deleteFromR2(key) {
  return deleteFile(getR2PublicUrl(key));
}
