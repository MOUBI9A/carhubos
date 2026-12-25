-- A person with a client account can ask any agency for a car, also for the first time.
ALTER TABLE "WebRequest" ADD COLUMN "userId" TEXT;
ALTER TABLE "WebRequest" ADD CONSTRAINT "WebRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "WebRequest_userId_createdAt_idx" ON "WebRequest"("userId", "createdAt");
