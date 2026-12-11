import sharp from "sharp";
import { supportsPortfolioImage } from "@/lib/media";

export { supportsPortfolioImage };

export async function portfolioImage(input: Buffer) {
  const metadata = await sharp(input, { animated: true }).metadata();
  if ((metadata.pages ?? 1) > 1) return null;
  return sharp(input).rotate().resize({ width: 960, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
}

export async function portfolioImageOrOriginal(input: Buffer) {
  try {
    const output = await portfolioImage(input);
    return output && output.length < input.length ? output : input;
  }
  catch { return input; }
}
