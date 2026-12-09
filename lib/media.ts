const volatileLinkedInMedia = /^https?:\/\/(?:[\w-]+\.)?(?:linkedin|licdn)\.com\//i;

export function isVolatileExternalMedia(url?: string | null) {
  return typeof url === "string" && volatileLinkedInMedia.test(url);
}

export function supportsPortfolioImage(contentType: string) {
  return ["image/jpeg", "image/png"].includes(contentType);
}

export function resolvePortfolioMedia(url?: string | null) {
  if (!url) return "/media/ai-systems-hero.png";
  if (isVolatileExternalMedia(url)) return "/media/ai-systems-hero.png";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
    return url;
  }
  return "/media/ai-systems-hero.png";
}

export function resolveOptimizedPortfolioMedia(url?: string | null) {
  const resolved = resolvePortfolioMedia(url);
  if (!resolved.startsWith("/api/media/")) return resolved;
  return `${resolved}${resolved.includes("?") ? "&" : "?"}variant=optimized`;
}

export function isRenderableProfileImage(url?: string | null) {
  return typeof url === "string" && !isVolatileExternalMedia(url);
}
