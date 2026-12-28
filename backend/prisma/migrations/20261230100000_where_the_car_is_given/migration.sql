-- Where and at what hour the car is given and taken back, and a word for the team.
-- All new columns are empty for the rentals that exist: nothing changes for them.
ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "givePlace" TEXT,
  ADD COLUMN IF NOT EXISTS "giveTime" TEXT,
  ADD COLUMN IF NOT EXISTS "backPlace" TEXT,
  ADD COLUMN IF NOT EXISTS "backTime" TEXT,
  ADD COLUMN IF NOT EXISTS "note" TEXT;

-- What a visitor of the website asked for.
ALTER TABLE "WebRequest"
  ADD COLUMN IF NOT EXISTS "place" TEXT,
  ADD COLUMN IF NOT EXISTS "time" TEXT;
