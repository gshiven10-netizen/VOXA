-- AlterTable
ALTER TABLE "CallSession" ADD COLUMN     "revealConsentMember" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "revealConsentHost" BOOLEAN NOT NULL DEFAULT false;
