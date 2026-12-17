CREATE TABLE "CopilotDecision" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "auditCycleId" TEXT NOT NULL,
    "auditItemId" TEXT NOT NULL,
    "result" "AuditResult" NOT NULL,
    "notes" TEXT NOT NULL,
    "evidenceRefs" JSONB NOT NULL,
    "policyRefs" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CopilotDecision_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CopilotDecision_actorId_idempotencyKey_key" ON "CopilotDecision"("actorId", "idempotencyKey");
CREATE INDEX "CopilotDecision_auditCycleId_auditItemId_idx" ON "CopilotDecision"("auditCycleId", "auditItemId");
