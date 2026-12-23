# Gujarati News Commerce Backend

An Express and PostgreSQL REST API foundation for digital Gujarati news products. It uses raw SQL through `pg` (no ORM), JWT authentication, bcrypt password hashing, Zod request validation, and Node's built-in test runner with Supertest.

## Scope and status

- Implements customer registration/login, products, carts, checkout, order states, simulated payments, GST breakdown/invoices, and refunds.
- The catalog currently supports digital subscriptions and digital issues; physical delivery and shipping addresses are not implemented.
- Payments are simulated. No payment gateway is contacted, and a refund is only marked processed after an administrator records an external transfer reference.
- This is a learning/internship backend, not a tax or legal determination. Seller GSTIN, exact product tax classification, invoice wording, and financial-year numbering must be checked with the registered business/accountant before production. `SELLER_GSTIN` is optional locally and invoices will omit it until configured.
- No frontend pages are included. WCAG 2.1 AA is therefore not claimed; apply and test that requirement when a frontend is built.

## Requirements

- Node.js 20.6 or newer (a current LTS release is recommended; `--env-file` is used by the npm scripts)
- PostgreSQL 13 or newer
- npm

## Local setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create a PostgreSQL login and database. Connect as a PostgreSQL administrator and run (set the password interactively with `\password`):

   ```sql
   CREATE ROLE guj_news_app LOGIN;
   \password guj_news_app
   CREATE DATABASE guj_news OWNER guj_news_app;
   ```

   If these already exist, do not recreate them.

3. Copy `.env.example` to `.env` and fill in the local database password. Generate a private random `JWT_SECRET` of at least 32 characters. Keep `.env` private; it is ignored by Git. `SELLER_STATE_CODE` defaults to `GJ`; configure the registered seller name and GSTIN before issuing real tax invoices.

4. Apply the versioned SQL migrations and insert/update sample tax rates and products:

   ```powershell
   npm run db:migrate
   npm run db:seed
   ```

   The migration runner records applied filenames in `schema_migrations`; it does not drop or reset tables. The seed is repeatable.

5. Start the API and check its health:

   ```powershell
   npm start
   ```

   In another PowerShell window:

   ```powershell
   Invoke-RestMethod http://localhost:3000/health
   Invoke-RestMethod http://localhost:3000/health/ready
   ```

   `/health` checks the process; `/health/ready` also checks PostgreSQL. Use `Ctrl+C` to stop the server.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL connection |
| `JWT_SECRET` | Private signing secret; required, minimum 32 characters |
| `PORT` | HTTP port; defaults to `3000` |
| `SELLER_NAME` | Name printed on invoices |
| `SELLER_STATE_CODE` | Seller state abbreviation used for intra/inter-state GST split; defaults to `GJ` |
| `SELLER_GSTIN` | Registered GSTIN; optional for local development, required before real tax invoices |

## Database and migrations

The initial migration is `src/db/migrations/001_initial_schema.sql`. Tables are:

- `users`, `tax_rates`, `products`
- `carts`, `cart_items`
- `orders`, `order_items`, `order_status_history`
- `payments`, `invoices`, `refunds`
- `schema_migrations` (migration runner metadata)

Money is stored as `numeric`; catalog prices are treated as pre-GST taxable amounts. Monetary arithmetic in application workflows is done in integer paise and formatted to two decimals. Order item rows snapshot product name, unit price, quantity, and GST rate so later product changes do not rewrite history. PostgreSQL sequences allocate unique order and invoice numbers; gaps after rolled-back transactions are expected, while invoices and their orders are committed together.

The seed currently creates sample 5% and 18% rates and two digital products. Change product-to-rate assignments only after verifying the applicable GST classification.

## API

Successful API module responses use a `data` property (product lists also include `pagination`; health routes return a simple status object). Errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": []
  }
}
```

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /health` | Public | Process health |
| `GET /health/ready` | Public | Database readiness |
| `POST /api/auth/register` | Public | Register `{ "fullName", "email", "password", "stateCode" }` |
| `POST /api/auth/login` | Public | Login; returns bearer JWT |
| `GET /api/products?page=1&limit=20` | Public | Active products, max 50 per page |
| `GET /api/products/:id` | Public | Product details |
| `GET /api/cart` | Customer | Get/create the active cart |
| `POST /api/cart/items` | Customer | Add `{ "productId", "quantity" }` |
| `PATCH /api/cart/items/:itemId` | Customer | Set `{ "quantity" }` |
| `DELETE /api/cart/items/:itemId` | Customer | Remove a cart item |
| `POST /api/orders/checkout` | Customer | Convert the active cart into an order and invoice |
| `GET /api/orders?page=1&limit=20` | Customer | List the signed-in user’s orders |
| `GET /api/orders/:id` | Owner | Get order and item snapshots |
| `POST /api/orders/:id/cancel` | Owner | Cancel an unpaid pending order |
| `PATCH /api/orders/:id/status` | Admin | Advance an order to `confirmed`, `processing`, or `completed` |
| `GET /api/payments/:orderId` | Owner | Get payment status |
| `POST /api/payments/:orderId/simulate` | Owner | Simulate payment and confirm a pending order |
| `GET /api/invoices/:orderId` | Owner | Get invoice and line-level tax details |
| `GET /api/refunds` | Customer | List the signed-in user’s refunds |
| `POST /api/refunds/orders/:orderId` | Owner | Request `{ "amount": "1.00", "reason": "..." }` |
| `POST /api/refunds/:id/review` | Admin | Approve/reject `{ "decision": "approved", "note": "..." }` |
| `POST /api/refunds/:id/record-payment` | Admin | Record a completed external transfer using `{ "externalReference": "..." }` |

For protected routes, send `Authorization: Bearer <token>`. Amounts in refund requests are decimal strings with at most two fractional digits. Client-supplied cart prices are ignored; the server reads active product prices and tax rates from PostgreSQL.

### Order and refund workflows

Valid order transitions:

```text
pending -> confirmed -> processing -> completed
pending -> cancelled (before payment)
```

Payment simulation changes `pending` to `confirmed`. Only admins can move orders into processing/completed. Refunds use `requested -> approved|rejected -> processed`; processing requires an admin-entered external transfer reference and updates payment/order refund totals atomically. Requested and approved refunds reserve refundable balance to prevent concurrent over-refunds.

GST uses each product’s configured rate. When buyer and seller state codes match, tax is split into CGST and SGST; otherwise the total is IGST. The invoice is persisted in the checkout transaction. The business must verify rates, state/address evidence, GSTIN, invoice-numbering period, and statutory invoice/credit-note rules before production use.

## Admin access

Registration intentionally creates customer accounts only. Promote a trusted local account manually after registering it:

```sql
UPDATE users SET role = 'admin' WHERE email = 'your-local-admin@example.com';
```

Log in again after changing the role so the new JWT contains the admin role. Do not expose this database operation as a public API.

## Tests

Run:

```powershell
npm test
```

The Node.js test runner creates/uses an isolated `guj_news_test` schema in the configured database, applies migrations and seeds there, and removes only the test users/orders it creates. It does not drop schemas, truncate tables, or reset the development database. The schema remains so repeated test runs are safe.

The suite covers GST calculations, order transitions, validation/authentication, products/cart, concurrent invoice numbering via independent checkouts, checkout, simulated payment, refund limits, and manual refund recording.

For the internship test-run screenshot, run `npm test` in PowerShell and capture the actual output showing the final pass/fail summary (Windows `Win+Shift+S`). Do not include `.env` or credentials in the capture.

## ER diagram

The editable Mermaid source is [docs/er-diagram.mmd](docs/er-diagram.mmd), with a matching SVG image at [docs/er-diagram.svg](docs/er-diagram.svg).
