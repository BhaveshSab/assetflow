-- Optional policy-scoping jurisdiction for an audit cycle. Null means unknown;
-- copilot policy retrieval fails closed when this metadata is absent.
ALTER TABLE "AuditCycle" ADD COLUMN "jurisdiction" TEXT;
