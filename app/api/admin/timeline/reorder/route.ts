import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authOptions, isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const orderSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = orderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid timeline order." }, { status: 400 });

  const { ids } = parsed.data;
  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.timelineEvent.findMany({ select: { id: true } });
    if (current.length !== ids.length || current.some(({ id }) => !ids.includes(id))) return false;

    for (const [index, id] of ids.entries()) {
      await tx.timelineEvent.update({ where: { id }, data: { sortOrder: ids.length - index } });
    }
    return true;
  });

  if (!updated) return NextResponse.json({ error: "The Journey entries changed. Refresh and try again." }, { status: 409 });

  revalidatePath("/timeline");
  revalidatePath("/admin/journey");
  return NextResponse.json({ items: ids.map((id, index) => ({ id, sortOrder: ids.length - index })) });
}
