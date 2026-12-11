import { createOptimizedImageVariant } from "@/lib/google-drive";
import { prisma } from "@/lib/prisma";

const where = {
  optimizedImageExternalId: null,
  trashedAt: null,
  contentType: { in: ["image/jpeg", "image/png"] },
  folder: { in: ["profile", "projects", "case-studies", "experiments", "blogs", "dashboards", "achievements"] },
};

async function main() {
  const eligible = await prisma.mediaAsset.count({ where });
  console.log(`${eligible} active JPEG/PNG assets need an optimized image.`);

  if (process.argv.includes("--apply")) {
    let afterId: string | undefined;
    let created = 0;
    let failures = 0;
    while (true) {
      const assets = await prisma.mediaAsset.findMany({ where: { ...where, ...(afterId ? { id: { gt: afterId } } : {}) }, select: { id: true }, orderBy: { id: "asc" }, take: 10 });
      if (!assets.length) break;
      for (const asset of assets) {
        try { if (await createOptimizedImageVariant(asset.id)) created++; }
        catch { failures++; console.error(`Image optimization failed for media asset ${asset.id}.`); }
      }
      afterId = assets[assets.length - 1].id;
    }
    const remaining = await prisma.mediaAsset.count({ where });
    console.log(`Created ${created}; ${failures} failed; ${remaining} remain (including animated files).`);
  } else {
    console.log("Dry run only. Pass --apply to create private Drive derivatives.");
  }
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
