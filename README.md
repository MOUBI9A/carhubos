# CarHub

CarHub is one place to run a car rental agency in Morocco: bookings, cars, clients, money, contracts and a website.
It works in French, Arabic and English, on a computer and on a phone.

Live: [carhub.codes](https://carhub.codes) · Free cars of all agencies: [carhub.codes/cars](https://carhub.codes/cars)

![The first page of an agency](frontend/public/img/tour/en/dashboard.webp)

## Who uses it

| Person | What they do |
| --- | --- |
| **Owner** | Sees everything, sets prices, invites the team, follows the money |
| **Manager** | Runs the day: bookings, cars, tasks, repairs, payments |
| **Agent** | Welcomes clients, gives the car, takes it back |
| **Client** | Asks for a car, signs the contract, decides who sees their documents |
| **CarHub admin** | Follows all agencies, plans, payments and errors |

## What it does

- **Calendar** of every car, day by day. Two bookings can never take the same car on the same day.
- **Contracts** signed on the screen or from a link, and **invoices** with VAT, ready for the accountant.
- **Website for each agency** at `name.carhub.codes`, or on its own domain, made automatically from its cars.
- **Marketplace** with the free cars of all agencies. A visitor can ask for a car without an account.
- **Client reviews**: only a person who really rented can write one.
- **Cars**: papers that expire, checks with photos, accidents, repairs, fines, kilometres.
- **Prices** by season, by length and with extra costs.
- **Client documents** stay with the client. An agency sees them only after the client says yes.
- **Safety**: code at login, one data space per agency, limits on requests, a history of important actions, a daily backup.
- **Connect other tools** with keys and signed messages (webhooks).

<p>
  <img src="frontend/public/img/tour/en/bookings.webp" width="49%" alt="The calendar of the cars">
  <img src="frontend/public/img/tour/en/site-1.webp" width="49%" alt="The website of an agency">
</p>

## How it is built

| Part | Technology |
| --- | --- |
| Website and app (`frontend/`) | Next.js 16, React 19, TypeScript, Tailwind CSS 4, next-intl |
| Server (`backend/`) | NestJS 11, TypeScript, Prisma 5 |
| Data | PostgreSQL, files in Supabase Storage |
| Emails | Resend |
| Tests | Jest, Vitest, Playwright |
| Hosting | Vercel, set in `vercel.json` |

The browser talks only to the server, at `/api`. The server checks who is asking and which agency they belong to before it reads any data.

## Run it on your computer

You need Node.js 22 and Docker.

```bash
# 1. The database
export DB_PASSWORD=choose-one
docker compose up -d db

# 2. The server, on http://localhost:5406
cd backend
cp .env.example .env        # user carhub_admin, the same password, and your own JWT_SECRET
npm ci
npx prisma migrate deploy
npm run start:dev

# 3. The website, on http://localhost:3002
cd ../frontend
npm ci
NEXT_PUBLIC_API_URL=http://localhost:5406/api npx next dev -p 3002
```

`backend/.env.example` explains every setting. Without the keys of a service (emails, files, payments), CarHub still starts and only that part stays off.

## Test it

```bash
cd backend  && npx tsc --noEmit && NODE_OPTIONS=--experimental-vm-modules npx jest
cd frontend && npx tsc --noEmit && npx vitest run
```

## Find your way

- `backend/src/<part>/` one folder for each part: bookings, cars, contracts, bills, reviews…
- `backend/prisma/` the tables and every change made to them
- `frontend/src/app/(owner)` and `(agent)` the agency, `(renter)` the client, `(admin)` CarHub, `cars` and `agency` the public pages
- `frontend/messages/` and `frontend/src/i18n/` all the words, in three languages
- `docs/` older plans and notes. They describe how the project grew, not always how it works today.
