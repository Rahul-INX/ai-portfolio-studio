export function mediaCacheControl(isPublic: boolean) {
  return isPublic ? "private, max-age=0, must-revalidate" : "private, no-store";
}

export function mediaCdnCacheControl(isPublicOptimizedImage: boolean) {
  return isPublicOptimizedImage ? "max-age=60, must-revalidate" : null;
}

export function mediaEtag(id: string, size: number, variant: string) {
  return `W/"${encodeURIComponent(id)}-${size}-${encodeURIComponent(variant)}"`;
}

export function mediaNotModified(request: Request, etag: string) {
  const header = request.headers.get("if-none-match");
  if (!header) return false;
  const weak = (value: string) => value.startsWith("W/") ? value.slice(2) : value;
  return header.split(",").some((value) => value.trim() === "*" || weak(value.trim()) === weak(etag));
}
