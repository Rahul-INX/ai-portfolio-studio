import { canReadDatabase, markDatabaseUnavailable } from "@/lib/database-availability";
import { encryptJobFitData, decryptJobFitData, jobFitSessionHash, type EncryptedJobFitData } from "@/lib/job-fit-data-crypto";
import { interactionExpiryFrom } from "@/lib/interaction-retention";
import { prisma } from "@/lib/prisma";

function encryptTurn(value: string) {
  return `enc:v1:${JSON.stringify(encryptJobFitData(value))}`;
}

export function decryptPortfolioAssistantTurn(value: string) {
  if (!value.startsWith("enc:v1:")) throw new Error("Stored portfolio assistant turn has an unsupported format.");
  return decryptJobFitData(JSON.parse(value.slice(7)) as EncryptedJobFitData);
}

export async function savePortfolioAssistantTurn(input: {
  sessionId: string;
  pagePath: string;
  question: string;
  answer: string;
  provider: string;
  status?: "COMPLETE" | "FAILED";
}) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return { persisted: false };
  try {
    const now = new Date();
    const sessionHash = jobFitSessionHash(input.sessionId);
    const question = encryptTurn(input.question);
    const answer = input.answer ? encryptTurn(input.answer) : null;
    const citations = [...input.answer.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((match) => ({ title: match[1], url: match[2] }));
    const status = input.status ?? "COMPLETE";
    const assistantTurnId = await prisma.$transaction(async (tx) => {
      const conversation = await tx.portfolioAssistantConversation.upsert({
        where: { sessionHash },
        create: { sessionHash, pagePath: input.pagePath, status, expiresAt: interactionExpiryFrom(now), turnCount: 0 },
        update: { pagePath: input.pagePath, lastActivity: now, status },
        select: { id: true }
      });
      const turnCount = answer ? 2 : 1;
      const reserved = await tx.portfolioAssistantConversation.update({
        where: { id: conversation.id }, data: { turnCount: { increment: turnCount } }, select: { turnCount: true }
      });
      await tx.portfolioAssistantTurn.create({ data: { conversationId: conversation.id, sequence: reserved.turnCount - turnCount + 1, role: "user", content: question, status: "COMPLETE" } });
      if (!answer) return null;
      const assistantTurn = await tx.portfolioAssistantTurn.create({ data: { conversationId: conversation.id, sequence: reserved.turnCount, role: "assistant", content: answer, citations, provider: input.provider, status } });
      return assistantTurn.id;
    });
    return { persisted: true, assistantTurnId };
  } catch (error) {
    markDatabaseUnavailable(error);
    return { persisted: false };
  }
}

export async function markPortfolioAssistantTurnInterrupted(turnId: string) {
  if (!canReadDatabase() || !process.env.JOB_FIT_DATA_ENCRYPTION_KEY) return;
  try {
    const turn = await prisma.portfolioAssistantTurn.findFirst({ where: { id: turnId, role: "assistant", status: "COMPLETE", conversation: { expiresAt: { gt: new Date() } } }, select: { id: true, sequence: true, conversationId: true } });
    if (!turn) return;
    await prisma.$transaction(async (tx) => {
      const updated = await tx.portfolioAssistantTurn.updateMany({ where: { id: turn.id, status: "COMPLETE" }, data: { status: "INTERRUPTED" } });
      if (updated.count) await tx.portfolioAssistantConversation.updateMany({ where: { id: turn.conversationId, turnCount: turn.sequence }, data: { status: "INTERRUPTED" } });
    });
  } catch (error) {
    markDatabaseUnavailable(error);
  }
}
