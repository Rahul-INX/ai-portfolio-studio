import { supportsPortfolioImage } from "@/lib/media";

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

export async function isAnimatedPng(file: Blob) {
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (!pngSignature.every((byte, index) => signature[index] === byte)) return false;
  let offset = 8;
  while (offset + 12 <= file.size) {
    const header = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const size = header.getUint32(0);
    const type = String.fromCharCode(...new Uint8Array(header.buffer, 4, 4));
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND" || size > file.size - offset - 12) return false;
    offset += size + 12;
  }
  return false;
}

export async function optimizePortfolioImageUpload(file: File) {
  if (!supportsPortfolioImage(file.type) || (file.type === "image/png" && await isAnimatedPng(file))) return null;
  let bitmap: ImageBitmap | undefined;
  try {
    if (typeof createImageBitmap !== "function") return null;
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 960 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.78));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return null;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-optimized.webp`, { type: "image/webp", lastModified: file.lastModified });
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}
