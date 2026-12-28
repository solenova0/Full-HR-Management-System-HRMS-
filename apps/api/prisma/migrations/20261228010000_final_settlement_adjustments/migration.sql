-- AlterTable
ALTER TABLE "payroll_adjustments" ADD COLUMN "offboardingId" UUID;

-- CreateIndex
CREATE INDEX "payroll_adjustments_tenantId_offboardingId_idx" ON "payroll_adjustments"("tenantId", "offboardingId");

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "fk_payroll_adjustments_offboardingId" FOREIGN KEY ("tenantId", "offboardingId") REFERENCES "offboarding_instances"("tenantId", "id") ON DELETE SET NULL ("offboardingId");
