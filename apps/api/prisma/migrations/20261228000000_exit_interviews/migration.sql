-- CreateTable
CREATE TABLE "exit_interviews" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "offboardingId" UUID NOT NULL,
    "conductedByUserId" UUID NOT NULL,
    "interviewDate" DATE NOT NULL,
    "responses" JSONB NOT NULL DEFAULT '{}',
    "overallFeedback" TEXT,
    "rehireEligible" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exit_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exit_interviews_offboardingId_key" ON "exit_interviews"("offboardingId");
CREATE INDEX "exit_interviews_tenantId_idx" ON "exit_interviews"("tenantId");

-- AddForeignKey
ALTER TABLE "exit_interviews" ADD CONSTRAINT "fk_exit_interviews_tenant" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE;
ALTER TABLE "exit_interviews" ADD CONSTRAINT "fk_exit_interviews_offboardingId" FOREIGN KEY ("tenantId", "offboardingId") REFERENCES "offboarding_instances"("tenantId", "id") ON DELETE CASCADE;
ALTER TABLE "exit_interviews" ADD CONSTRAINT "fk_exit_interviews_conductedByUserId" FOREIGN KEY ("conductedByUserId") REFERENCES "users"("id") ON DELETE NO ACTION;

-- Row-level security
ALTER TABLE "exit_interviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exit_interviews" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_exit_interviews" ON "exit_interviews" USING ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Runtime role privileges
GRANT SELECT, INSERT, UPDATE, DELETE ON "exit_interviews" TO hrms_app;
