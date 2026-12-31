# Restaurant — single-restaurant marketplace

A mobile-friendly React restaurant ordering website with customer accounts, Google sign-in, passkey registration, admin-controlled menu uploads, bank-transfer checkout, order management and WhatsApp contact.

## Included
- Customer email/password sign-up and login; Google OAuth button.
- Passkey registration using the device authenticator (fingerprint, face unlock or screen lock where the browser/device supports WebAuthn).
- Admin-only menu create/edit/delete and image uploads.
- Bank-transfer instructions and delivery fee controlled by admin.
- Customer orders and admin order status controls.
- WhatsApp contact button.
- Supabase database, storage and Row Level Security policies.

## Requirements
- Node.js 20 or newer (for Vite and server).
- A Supabase project.
- Google Cloud OAuth credentials if enabling Google login.
- Android: use Termux or a computer to run Node.js. Acode can edit the files, but it does not run the backend by itself.

## 1. Install
Unzip the project, open its folder in a terminal:
```bash
npm install
cp .env.example .env
```
On Windows, duplicate `.env.example` and rename the copy `.env`.

## 2. Configure Supabase
1. Create a project at https://supabase.com.
2. Open Project Settings > API.
3. Copy Project URL and anon/public key into `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Put the same URL in `SUPABASE_URL`, and copy the service_role key into `SUPABASE_SERVICE_ROLE_KEY`. The service role key is server-only: never put it in frontend code, screenshots or GitHub.
5. Open SQL Editor and run all of `supabase/schema.sql`.
6. Create your first user through the website.
7. In Supabase Dashboard > Authentication > Users, copy that user's UUID.
8. In SQL Editor run:
```sql
update public.profiles
set role = 'admin'
where id = 'PASTE-YOUR-USER-UUID-HERE';
```
Do not make all users admins. Keep this admin account private.

## 3. Google sign-in
In Supabase Dashboard > Authentication > Providers > Google, enable Google and enter the OAuth Client ID and Secret from Google Cloud Console. Add your local and deployed site URLs to Supabase Authentication URL Configuration and the Google OAuth authorised redirect URI shown by Supabase.

## 4. Environment configuration
Fill `.env`:
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: browser configuration.
- `VITE_API_URL=http://localhost:4000`
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: server only.
- `RP_ID=localhost`
- `RP_ORIGIN=http://localhost:5173`

For production, set RP_ID to your exact domain (for example `restaurant.example.com`) and RP_ORIGIN to your exact HTTPS origin (for example `https://restaurant.example.com`). Passkeys require a secure context; localhost is allowed for development.

## 5. Run locally
Open two terminals:
```bash
npm run dev
```
```bash
npm run server
```
Open the Vite URL printed in the terminal (usually http://localhost:5173).

## 6. Admin setup
Sign in with the account whose role you changed to `admin`. Open Admin:
- Add product name, category, price, description and optional image.
- Open Settings & bank to enter the business WhatsApp number, bank name, account name, account number, instructions and delivery fee.
- Manage orders from My orders.

Customers can see bank details during checkout. Orders are created as `awaiting_confirmation`; the admin should verify the actual bank credit in their bank app before marking payment as received. This starter does not automatically verify bank transfers.

## Security notes / production checklist
- RLS is enabled in SQL and admin actions require the `admin` role.
- Never expose the Supabase service-role key.
- Deploy the API server separately from the static frontend and use HTTPS.
- Replace the in-memory passkey challenge Map with Redis or a persistent, expiring store before running multiple API instances or production traffic.
- This starter implements passkey registration, not passkey sign-in. Email/password and Google are the sign-in methods currently enabled. A complete passkey login flow needs authentication challenge, assertion verification and session issuance; do not treat a locally-created browser credential as authentication.
- Add rate limiting, audit logs, backups, spam protection, delivery-area validation and server-side order price recalculation before accepting real customer orders.
- The current checkout displays bank transfer details and records an order. Admin must independently verify payment before fulfilling it.
- Supabase public store_settings read policy exposes the configured bank details and WhatsApp contact, which is intentional for checkout. Never store private bank login credentials or PINs there.

## Project structure
```text
src/                  React frontend
src/lib/              Supabase and API clients
server/index.js       Passkey registration API
supabase/schema.sql   Database, RLS and storage policies
```
