# Google Authentication and Login

This application uses NextAuth.js v4, Google OAuth, the NextAuth Prisma
adapter, and PostgreSQL. Google authenticates the person; the app stores their
user and Google account records in PostgreSQL. Signing in does not grant
application access until an administrator activates the account.

## Related code and database files

| File | Responsibility |
| --- | --- |
| [`src/app/login/page.tsx`](../src/app/login/page.tsx) | Login page and Google sign-in button. |
| [`src/app/api/auth/[...nextauth]/route.ts`](../src/app/api/auth/%5B...nextauth%5D/route.ts) | Exposes NextAuth's GET and POST handlers for OAuth and session endpoints. |
| [`src/lib/auth-options.ts`](../src/lib/auth-options.ts) | Configures Google, the Prisma adapter, and the session callback. |
| [`src/types/next-auth.d.ts`](../src/types/next-auth.d.ts) | Adds the database user ID to the TypeScript session type. |
| [`src/lib/prisma.ts`](../src/lib/prisma.ts) | Connects Prisma to PostgreSQL using `DATABASE_URL`. |
| [`src/app/dashboard/layout.tsx`](../src/app/dashboard/layout.tsx) | Redirects signed-out visitors and shows the pending-approval screen for inactive users. |
| [`src/components/PendingApproval.tsx`](../src/components/PendingApproval.tsx) | Displays the inactive-account message and sign-out action. |
| [`src/app/api/installments/route.ts`](../src/app/api/installments/route.ts) | Example protected API that requires a signed-in, active user. Other installment and category APIs apply the same check. |
| [`prisma/schema.prisma`](../prisma/schema.prisma) | Defines the PostgreSQL auth and application models and their table/column mappings. |
| [`prisma/migrations/20260904144545_init/migration.sql`](../prisma/migrations/20260904144545_init/migration.sql) | Creates the initial auth tables and their keys/relations. |

## Google OAuth setup

1. In Google Cloud Console, select or create a project and configure the OAuth
   consent screen. While the app is in testing mode, add each person who needs
   to sign in as a test user.
2. Create an OAuth client ID with application type **Web application**.
3. Configure the app's origins under **Authorized JavaScript origins**:
   - Local: `http://localhost:3000`
   - Production: `https://your-domain.example`
4. Configure the callback under **Authorized redirect URIs**:
   - Local: `http://localhost:3000/api/auth/callback/google`
   - Production: `https://your-domain.example/api/auth/callback/google`
5. Set the following variables in the root `.env` for local development. Set
   the equivalent values in the hosting provider for deployment:

   ```env
   DATABASE_URL="your-postgresql-connection-string"
   NEXTAUTH_URL="http://localhost:3000"
   NEXTAUTH_SECRET="a-long-random-secret"
   GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
   GOOGLE_CLIENT_SECRET="your-client-secret"
   ```

Use the deployed app's canonical HTTPS URL for production `NEXTAUTH_URL`; it
must match the Google origin and callback host. Keep secrets out of source
control, and use a strong, unique `NEXTAUTH_SECRET` for each environment.
`DATABASE_URL` must point to the PostgreSQL database where migrations have
been applied. See the [README local setup](../README.md#local-setup-instructions-vs-code)
for the project database setup and migration commands.

## Authentication configuration

`src/lib/auth-options.ts` supplies the Prisma adapter and Google provider to
NextAuth. The client ID and secret are read from the environment, and the
session callback exposes the database user's ID:

```ts
adapter: PrismaAdapter(prisma),
providers: [
  GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  }),
],
callbacks: {
  async session({ session, user }) {
    session.user.id = user.id
    return session
  },
},
```

The matching `Session.user.id` type declaration is in
[`src/types/next-auth.d.ts`](../src/types/next-auth.d.ts). The catch-all route
creates the NextAuth handler with these options and exports it for both GET and
POST requests. The login page starts the flow with
`signIn('google', { callbackUrl: '/dashboard' })`.

## Sign-in and approval flow

1. A visitor opens `/login` and clicks **Sign in with Google**.
2. NextAuth redirects to Google. Google sends the browser back to
   `/api/auth/callback/google` after successful authentication and consent.
3. The Prisma adapter finds or creates the `User` and links the Google
   identity in `Account`. It also persists sessions in PostgreSQL.
4. NextAuth returns the browser to `/dashboard`. The dashboard layout calls
   `getServerSession(authOptions)`: a missing session is redirected to
   `/login`; a signed-in user's `isActive` value is loaded from PostgreSQL.
5. If `isActive` is `false`, the dashboard renders `PendingApproval`. If it is
   `true`, the dashboard renders its children. Protected API routes also read
   `isActive` from PostgreSQL and return HTTP 401 when the user is not active.
6. Once an administrator activates the account, the user can refresh the
   dashboard to continue.

The `InactiveAccount` message in the login page is conditional UI only. The
current `auth-options.ts` does not return that error; in the implemented flow,
an authenticated but inactive user is shown the pending screen on the
dashboard.

## PostgreSQL models used by authentication

The Prisma models map to lowercase PostgreSQL table names:

| Prisma model | PostgreSQL table | Purpose |
| --- | --- | --- |
| `User` | `"user"` | Application identity and activation state. The email is unique; `is_active` defaults to `false`; `role` defaults to `USER`. |
| `Account` | `"account"` | Links a user to a provider identity. Google records use `provider = 'google'` and `provider_account_id` is Google's provider account identifier. |
| `Session` | `"session"` | Stores a session token, its user ID, and expiration. |
| `VerificationToken` | `"verification_token"` | Stores verification tokens supported by the adapter. |

The auth tables use UUID user/account/session IDs. `account.user_id` and
`session.user_id` reference `"user".id` and cascade-delete when the user is
deleted. A user's `accounts` and `sessions` relations are declared in the
Prisma schema.

Important user columns include:

- `email_verified` (`User.emailVerified`) records email verification metadata;
  it is **not** the application's approval flag.
- `is_active` (`User.isActive`) controls dashboard and protected API access.
- `role` is stored on the user, but the current access checks use `isActive`,
  not `role`.

The same PostgreSQL database also holds application data such as
`installment_plan`, `installment_schedule_entry`, `installment_payment`, and
`item_category`. Their schemas are in `prisma/schema.prisma`; they are not
Google or NextAuth tables.

## Activating or revoking a user

The user must first complete Google sign-in so their row exists. Connect to the
same PostgreSQL database configured by `DATABASE_URL`, confirm the email, and
activate that row:

```sql
UPDATE "user"
SET is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP
WHERE email = 'user@example.com'
RETURNING id, email, is_active;
```

Confirm that the returned row is the intended account and `is_active` is
`true`. To revoke access, set `is_active = FALSE` for that email. Do not use
`email_verified` to activate or deactivate a user.

## Troubleshooting

- **Google reports `redirect_uri_mismatch`:** Check that the authorized
  callback exactly matches the current app host and ends with
  `/api/auth/callback/google`.
- **Google reports an invalid client:** Verify the client ID and secret belong
  to the same web OAuth client and are set in the running environment.
- **The app cannot connect to PostgreSQL:** Verify `DATABASE_URL`, network
  access, and that Prisma migrations have been applied to that database.
- **The user sees “Access pending approval”:** Google sign-in completed, but
  the matching `"user"` row has `is_active = false`. Activate the correct row
  using the SQL above.
- **Activation seems to have no effect:** Check that you changed the database
  used by the running app and that the email matches the Google account. Then
  refresh `/dashboard`.
