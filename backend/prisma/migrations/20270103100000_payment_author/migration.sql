-- Who wrote a payment down: with an agent, the person who took the money.
ALTER TABLE "Payment" ADD COLUMN "createdById" TEXT;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
