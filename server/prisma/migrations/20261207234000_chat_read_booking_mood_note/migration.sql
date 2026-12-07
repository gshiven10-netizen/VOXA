-- AlterTable: DirectMessage supports booking chat and persistent readAt receipts
ALTER TABLE "DirectMessage" ALTER COLUMN "connectionId" DROP NOT NULL;
ALTER TABLE "DirectMessage" ADD COLUMN "bookingId" TEXT;
ALTER TABLE "DirectMessage" ADD COLUMN "readAt" TIMESTAMP(3);

-- AlterTable: MoodCheckIn optional 1-line private note
ALTER TABLE "MoodCheckIn" ADD COLUMN "note" TEXT;

-- CreateIndex
CREATE INDEX "DirectMessage_connectionId_readAt_idx" ON "DirectMessage"("connectionId", "readAt");
CREATE INDEX "DirectMessage_bookingId_createdAt_idx" ON "DirectMessage"("bookingId", "createdAt");

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
