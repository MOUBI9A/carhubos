-- What a client must pay is the open bill. Until now every bill also got a "payment" of the whole
-- price, made before any money came, that waited for a check. When a client paid in two parts, that
-- one was still there, and confirming it counted the money twice.
-- Those payments are the ones made in the same moment as their bill. They stay in the books as void.
UPDATE "Payment" p SET "status" = 'VOID', "updatedAt" = now()
FROM "Invoice" i
WHERE p."invoiceId" = i."id" AND p."status" = 'PENDING' AND p."type" = 'INCOME'
  AND p."amount" = i."amount" AND abs(extract(epoch FROM (p."createdAt" - i."createdAt"))) < 5;

-- Nobody owes money for a rental that did not happen.
UPDATE "Invoice" i SET "status" = 'CANCELLED', "updatedAt" = now()
FROM "Booking" b
WHERE b."id" = i."bookingId" AND b."status" = 'CANCELLED' AND i."status" = 'DUE'
  AND NOT EXISTS (SELECT 1 FROM "Payment" p WHERE p."invoiceId" = i."id" AND p."status" IN ('PENDING', 'VERIFIED'));
