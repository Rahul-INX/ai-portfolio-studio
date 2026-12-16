import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions, isAdminSession } from "@/lib/auth";
import { canReadDatabase } from "@/lib/database-availability";
import { deleteAdminInteraction, listAdminInteractions } from "@/lib/admin-interactions";

export const runtime = "nodejs";
export const maxDuration = 60;

const deleteRequestSchema = z.object({
  items: z.array(z.object({
    type: z.enum(["job-fit", "portfolio-chat"]),
    id: z.string().trim().min(1).max(128),
  }).strict()).min(1).max(50),
}).strict().superRefine(({ items }, context) => {
  const seen = new Set<string>();
  items.forEach((item, index) => {
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) context.addIssue({ code: "custom", path: ["items", index], message: "Duplicate interaction." });
    seen.add(key);
  });
});

const scoreBoundSchema = z.string().regex(/^(?:100|[1-9]?\d)$/).transform(Number).optional();

type SelectedInteraction = z.infer<typeof deleteRequestSchema>["items"][number];

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const fileType = params.get("fileType") ?? undefined;
  if (fileType && !["application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(fileType)) return NextResponse.json({ error: "Unsupported file type filter." }, { status: 400 });
  const scoreMin = scoreBoundSchema.safeParse(params.get("scoreMin") ?? undefined);
  const scoreMax = scoreBoundSchema.safeParse(params.get("scoreMax") ?? undefined);
  if (!scoreMin.success || !scoreMax.success) return NextResponse.json({ error: "Score bounds must be whole numbers from 0 to 100." }, { status: 400 });
  if (scoreMin.data !== undefined && scoreMax.data !== undefined && scoreMin.data > scoreMax.data) return NextResponse.json({ error: "Minimum score cannot exceed maximum score." }, { status: 400 });
  try {
    const result = await listAdminInteractions({ type: params.get("type") ?? undefined, status: params.get("status") ?? undefined, q: params.get("q") ?? undefined, from: params.get("from") ?? undefined, to: params.get("to") ?? undefined, fileType: params.get("fileType") ?? undefined, scoreMin: scoreMin.data, scoreMax: scoreMax.data, cursor: params.get("cursor") ?? undefined });
    return result ? NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } }) : NextResponse.json({ error: "Interaction storage is unavailable." }, { status: 503 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid interaction filters." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminSession(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!canReadDatabase()) return NextResponse.json({ error: "Interaction storage is unavailable." }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  const parsed = deleteRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Select between 1 and 50 unique interactions to delete." }, { status: 400 });

  const deleted: SelectedInteraction[] = [];
  const failed: Array<SelectedInteraction & { error: string }> = [];
  let nextIndex = 0;
  const removeNext = async () => {
    while (nextIndex < parsed.data.items.length) {
      const item = parsed.data.items[nextIndex++];
      const result = await deleteAdminInteraction(item.type, item.id);
      if (result === "deleted") deleted.push(item);
      else failed.push({
        ...item,
        error: result === "not-found"
            ? "Interaction was not found or is no longer available."
            : "Interaction storage is unavailable; this interaction was kept.",
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, parsed.data.items.length) }, removeNext));

  console.info("[admin-interactions] bulk delete", JSON.stringify({ actorId: session.user.id, deleted, failed: failed.map(({ type, id }) => ({ type, id })) }));
  return NextResponse.json({ deleted, failed }, { headers: { "Cache-Control": "private, no-store" } });
}
