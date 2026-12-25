-- The contract names who drives: the driving licence and the address of the client, and the second driver.
ALTER TABLE "Customer" ADD COLUMN "licenceNumber" TEXT, ADD COLUMN "address" TEXT;
ALTER TABLE "Booking" ADD COLUMN "secondDriver" TEXT, ADD COLUMN "secondLicence" TEXT;
