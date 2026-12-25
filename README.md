# Next.js Installment Payment System (Neon PostgreSQL + Vercel + Google Auth)

A full-stack Web Application built with **Next.js 14**, **Prisma ORM**, **Neon PostgreSQL**, **NextAuth Google OAuth**, and **Tailwind CSS**.

## Features

1. **Google OAuth with Security Guardrail:**
   - When a user logs in with Google for the first time, a database record is automatically created in Neon PostgreSQL with `is_active = false`.
   - The user sees an access-pending screen and cannot access the dashboard or protected API routes until an admin sets `is_active = true` in PostgreSQL. See the [Google authentication and login guide](docs/google-auth-login.md) for OAuth setup and the complete flow.

2. **Database-Backed Installment Categories:**
   - Starts with **Phone**, **Computer**, **Vehicle**, **Motorcycle**, **Bike**, and **Other**.
   - Add, rename, delete, and drag to reorder categories from the dashboard. Category order is saved in PostgreSQL. Renaming updates saved plans; deleting a category used by plans requires confirmation and leaves their saved category text intact.
   - Create and update installment plans with item, payment, invoice, and payer details. Select any saved plan to load its form values and view both payment schedules.
   - Schedules and payments are saved in PostgreSQL. Record scheduled payments in full or pay off the outstanding principal at once (waiving future interest); paid and settled rows are crossed out in both schedules. Plan edits are locked after the first payment to preserve payment history.

3. **Dual Table Calculation Engine (Matching Excel Model):**
   - **Internal Accounting Table:** Full schedule displaying Principal Paid, 3% Monthly Interest Profit, Total Cost, and Ending Balance.
   - **Customer Payment Table:** Simplified view of month, payment date, starting balance, total payment, and payment status.

4. **Multi-Format Export:**
   - One-click export to **Excel (.XLSX)** containing both tabs.
   - One-click export to **PDF Customer Receipt** formatted for direct printing or quotation.

---

## Local Setup Instructions (VS Code)

### 1. Extract & Open Project

Extract `installment-management-system.zip` and open the folder in **VS Code**.

### 2. Install Dependencies

```bash
npm install
```

### 3. Setup Environment Variables

Create a file named `.env` in the root folder and paste your credentials (see `.env.example`):

```env
DATABASE_URL="postgresql://neondb_owner:YOUR_NEON_PASSWORD@ep-xxx.neon.tech/neondb?sslmode=require"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your_nextauth_secret_key"
GOOGLE_CLIENT_ID="your_google_client_id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your_google_client_secret"
```

### 4. Apply Prisma Migrations

```bash
npx prisma migrate dev
```

The migration seeds the default item categories. To restore any missing defaults
later, run `npx prisma db seed`.

### 5. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Activating a User in Neon PostgreSQL

When a new user attempts to log in with Google, they will see an **"Account Pending Activation"** alert.

To activate the user:

1. Open your **Neon Console** (or connect via Navicat / DBeaver / psql).
2. Run the SQL command:

```sql
UPDATE "user" SET is_active = true WHERE email = 'user_email@gmail.com';
```

3. The user can now log in immediately.

---

## Deployment to Vercel

1. Push your repository to **GitHub**.
2. Go to [Vercel](https://vercel.com) and click **Add New Project**.
3. Import your GitHub repository.
4. In **Environment Variables**, add:
   - `DATABASE_URL` (From Neon)
   - `NEXTAUTH_URL` (`https://your-app-name.vercel.app`, including `https://`)
   - `NEXTAUTH_SECRET`
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
5. Click **Deploy**.

The Vercel build runs `prisma migrate deploy` before building the app. The
migration creates the database tables and default categories; it does not add
sample users or installment plans. The build does not rerun the seed command,
so categories deleted in the dashboard stay deleted. Confirm that Vercel's
`DATABASE_URL` is set for the Production environment and points to the same
Neon database you are inspecting, then redeploy. The app creates a user row
when someone signs in with Google and creates installment rows when plans are
saved, so an otherwise empty database is expected until those actions happen.

`NEXTAUTH_URL` is required during the production build because NextAuth parses it
while importing the client session provider. An empty value causes `TypeError:
Invalid URL` at `src/components/Providers.tsx`. In Vercel, set it for the
Production environment and redeploy after saving the variables.
