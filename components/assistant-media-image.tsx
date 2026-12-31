"use client";

import Image from "next/image";
import { useState } from "react";

export function AssistantMediaImage({ src, caption }: { src: string; caption: string }) {
  const [failed, setFailed] = useState(false);
  return <span className="block max-w-full">
    {failed ? <span role="status" className="block rounded-md border hairline p-3">Image preview unavailable. <a href={src} className="text-[var(--accent)] underline">Open image</a></span> :
      <details><summary className="list-none cursor-zoom-in"><Image src={src} alt={caption} width={960} height={540} unoptimized onError={() => setFailed(true)} className="max-h-72 w-full object-contain" /></summary><Image src={src} alt="" aria-hidden width={1920} height={1080} unoptimized className="max-h-[80vh] w-full object-contain" /></details>}
    <span className="block px-3 py-2 text-xs leading-5 text-[var(--muted)]">{caption}</span>
  </span>;
}
