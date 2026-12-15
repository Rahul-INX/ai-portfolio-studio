CREATE TABLE "PortfolioAssistantConversation" (
  "id" TEXT NOT NULL,
  "sessionHash" TEXT NOT NULL,
  "pagePath" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "lastActivity" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "turnCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "PortfolioAssistantConversation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PortfolioAssistantConversation_expiresAt_createdAt_idx" ON "PortfolioAssistantConversation"("expiresAt", "createdAt");
CREATE UNIQUE INDEX "PortfolioAssistantConversation_sessionHash_key" ON "PortfolioAssistantConversation"("sessionHash");
CREATE INDEX "PortfolioAssistantConversation_createdAt_id_idx" ON "PortfolioAssistantConversation"("createdAt", "id");
CREATE TABLE "PortfolioAssistantTurn" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "citations" JSONB,
  "provider" TEXT,
  "status" TEXT NOT NULL DEFAULT 'COMPLETE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PortfolioAssistantTurn_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PortfolioAssistantTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "PortfolioAssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PortfolioAssistantTurn_conversationId_sequence_key" ON "PortfolioAssistantTurn"("conversationId", "sequence");
CREATE INDEX "PortfolioAssistantTurn_conversationId_createdAt_idx" ON "PortfolioAssistantTurn"("conversationId", "createdAt");
UPDATE "JobFitInquiry" SET "expiresAt" = "createdAt" + INTERVAL '18 months';
ALTER TABLE "JobFitInquiry" ADD COLUMN "fileSizeBand" TEXT;
CREATE INDEX "JobFitInquiry_expiresAt_createdAt_id_idx" ON "JobFitInquiry"("expiresAt", "createdAt", "id");
