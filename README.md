# Velvet Cinema Customer and Admin Websites

The customer website and operations dashboard use one Express API and database. React builds two entry points. The customer interface uses `/` and admin uses `/admin`. Orders and catalog updates stream over server-sent events. The database can be SQLite for a self-contained demo or PostgreSQL in a Supabase project.

## Start the combined demo

Use Node.js 24 or later. Run these commands in the extracted project folder.

```bash
npm ci
cp .env.example .env
npm run build
npm start
```

Open `http://localhost:3000/` for ordering and `http://localhost:3000/admin` for the dashboard. Choose **Enter demo dashboard**. The demo inserts sample venues, the existing 15-item menu and 30 portions per item on a fresh database. Use sample customer details such as Demo Guest and 9999999999.

For a direct seat link, use `http://localhost:3000/?cinema=velvet-mumbai&screen=2&seat=F12`. In the dashboard, **QR Code Management** can make cinema, auditorium or seat links. Choose **Cash on Delivery** or **Demo UPI**. To test a declined payment and retry, use the checkbox in Demo UPI checkout. Demo orders progress when the admin acts. Demo UPI transfers no money. The published demo does not dispatch food.

Use `npm run dev` alongside the Express server for frontend development. Vite proxies `/api` and uploads to port 3000. Open `/admin.html` on the Vite server when developing the admin entry point.

## Deploy with Supabase and Razorpay

1. Create a Supabase project and a server-side PostgreSQL connection. Set `DATABASE_URL` to the direct or session-pooler connection string. Use verified TLS according to the provider instructions. Use a role that owns the app's tables and can apply migrations. Never add the URL to a frontend build or public configuration. The SQLite demo is a separate database. Keep that file if you need its data.
2. Set `DEMO_MODE=false`, `ADMIN_DEMO_ACCESS=false`, and `ENABLE_SOURCE_DOWNLOAD=false`. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `ADMIN_EMAIL` for the first approved manager. Create and confirm that email as a Supabase Auth user. Set `ADMIN_RECOVERY_URL` to the HTTPS admin URL and allow it in Supabase Auth redirect configuration. Supabase email/password sign-in and password recovery need the project's configured email service.
3. Run `npm ci`, `npm run build`, and `npm start` behind HTTPS. Preserve streaming on `/api/catalog/events`, `/api/orders/:id/events`, and `/api/admin/order-events`. Use persistent storage for the directory containing `DATABASE_PATH`, which holds uploaded images even when PostgreSQL stores the business records. On SQLite it also contains the database. Keep server and upload data outside the build directory.
4. Add the cinemas, screens, seat maps, menu prices, images and opening inventory in the dashboard. Set `SEED_SAMPLE_MENU=true` only if you want a one-time starting catalog of demonstration items in a fresh database. Set taxes in basis points and service fees in paise. Verify pricing before opening ordering.
5. Set Razorpay key ID, key secret and webhook secret and configure automatic payment capture. Set the Razorpay webhook to `/api/payments/webhook` for `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`. First test with Razorpay sandbox credentials in a separate staging environment. Customer UPI displays as unavailable until configured. Managers can submit and recheck full refunds for verified cancelled UPI payments. If a provider request times out, reconcile it in Razorpay with the order ID and refund receipt before retrying outside the app.
6. Generate production QR codes with the public customer HTTPS URL in the dashboard. Confirm venue, screen and seat on a phone before printing.

Both frontend bundles can be hosted separately using the generated `dist/index.html` and `dist/admin.html`. Serve the corresponding HTML and assets at each site's URL and reverse-proxy `/api` and `/uploads` to the shared server on each origin. On the admin host, use the customer site's URL in the QR form. Keep admin cookies same-origin and use that admin host's recovery URL. Deploy one application instance to start. The PostgreSQL adapter uses a single dedicated session for synchronous transaction callbacks and is intended for modest venue traffic.

## Access and data

The service stores guest order capabilities as hashes. The customer must present the corresponding unguessable token and order ID. The API verifies totals, availability and seats before inserting an order. PostgreSQL migrations enable row-level security and remove direct browser-role access. Guest access and per-cinema staff authorization are enforced by the API. Supabase/Auth passwords stay with the identity provider. Admin sessions use expiry, revocation and HTTP-only cookies.

To grant another admin access, create and confirm their Supabase Auth user, then add their matching lower-case email to `admin_profiles` through a trusted SQL connection. Use `manager` or `staff`. A `cinema_id` restricts orders and venue access to that cinema. Only a manager with no cinema restriction can edit the shared company-wide catalog or inventory. Stock is shared by the storefront, and the dashboard and customer interface read the same menu rows.

An order reserves its portions transactionally. Rejection, cancellation before preparation, and unpaid UPI reservation expiry return the portions. Prepared portions stay consumed if an order is cancelled. Transactions record stock movements separately from order history. Payments and food fulfillment have independent statuses. Stored order item names, variants, prices and categories remain snapshots.

The backend runs migrations on startup. Migrations 001–003 provide the shared schema, checkout uniqueness and admin operations tables. Migration 004 enables PostgreSQL row-level security and revokes browser table grants. The order and catalog interfaces use the shared API instead of direct database queries from the browser.

## Integration checks

Run the API checks against an isolated demo database on port 3100 with `ADMIN_DEMO_ACCESS=true`. Leave the server running in one terminal.

```bash
PORT=3100 DATABASE_PATH=./data/integration.sqlite DEMO_MODE=true ADMIN_DEMO_ACCESS=true npm start
```

In a second terminal, run the built-in check.

```bash
VELVET_TEST_SQLITE_PATH=./data/integration.sqlite node scripts/integration.mjs
```

It covers unauthorized access, parallel stock contention, duplicate checkout, rejected-order release, retained preparation stock, restocking and expiry of an unpaid reservation using a fixture. Omit `VELVET_TEST_SQLITE_PATH` when running it against an isolated PostgreSQL database. Use `VELVET_TEST_ORIGIN` for a different port.

For a browser check, open the admin site and customer site in two tabs. Create and open a seat F12 QR, place a two-item cash order, confirm the notification and stock reservation, and follow the order through Accepted, Preparing, Ready, Out for Delivery and Delivered. Mark cash as collected. Set one item to zero and then restock it while the customer menu is open. Each site should reflect the changes without a manual refresh. To verify an external payment environment, use Razorpay sandbox capture, failure and refund transactions with a configured sandbox webhook and check the corresponding records on both sites.
