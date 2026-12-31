-- AlterTable
ALTER TABLE "users" ADD COLUMN "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "mfaSecret" TEXT,
ADD COLUMN "mfaPendingSecret" TEXT,
ADD COLUMN "mfaPendingExpiresAt" TIMESTAMP(3),
ADD COLUMN "mfaBackupCodes" TEXT,
ADD COLUMN "mfaLastUsedStep" INTEGER,
ADD COLUMN "mfaEnabledAt" TIMESTAMP(3);
