/**
 * Upload rules for study materials.
 *
 * Teachers can upload any normal document/image/archive type. Only types that a browser
 * could execute or render as an active page are refused, and the file extension is
 * reduced to a short alphanumeric token before it is used in the storage path.
 */

const BLOCKED_EXTENSIONS = new Set([
  "html", "htm", "xhtml", "shtml", "svg", "svgz", "xml", "js", "mjs", "cjs",
  "exe", "msi", "bat", "cmd", "com", "scr", "ps1", "vbs", "sh", "php", "jar", "apk", "dll",
]);

const ACTIVE_CONTENT_TYPES = [
  "text/html", "application/xhtml+xml", "image/svg+xml", "text/xml", "application/xml",
  "text/javascript", "application/javascript", "application/x-msdownload",
];

export const MAX_MATERIAL_BYTES = 50 * 1024 * 1024;

export type MaterialUploadCheck =
  | { ok: true; extension: string; contentType: string }
  | { ok: false; error: string };

export function checkMaterialUpload(file: { name: string; type?: string; size: number }): MaterialUploadCheck {
  if (file.size > MAX_MATERIAL_BYTES) {
    return { ok: false, error: "File size exceeds 50MB limit" };
  }

  const rawExt = (file.name.includes(".") ? file.name.split(".").pop() : "") ?? "";
  const extension = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "bin";

  if (BLOCKED_EXTENSIONS.has(extension)) {
    return { ok: false, error: "This file type can't be uploaded as a material" };
  }

  const declaredType = (file.type || "").toLowerCase().split(";")[0].trim();
  if (ACTIVE_CONTENT_TYPES.includes(declaredType)) {
    return { ok: false, error: "This file type can't be uploaded as a material" };
  }

  return { ok: true, extension, contentType: declaredType || "application/pdf" };
}
