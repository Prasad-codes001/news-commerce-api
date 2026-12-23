CREATE SEQUENCE order_number_seq START WITH 1;
CREATE SEQUENCE invoice_number_seq START WITH 1;

CREATE TABLE users (
  id uuid PRIMARY KEY,
  full_name varchar(120) NOT NULL CHECK (length(trim(full_name)) > 0),
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  state_code char(2) NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  role varchar(16) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tax_rates (
  id uuid PRIMARY KEY,
  name varchar(80) NOT NULL,
  rate_percent numeric(5, 2) NOT NULL UNIQUE CHECK (rate_percent >= 0 AND rate_percent <= 100),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id uuid PRIMARY KEY,
  name varchar(180) NOT NULL,
  slug varchar(200) NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  product_type varchar(32) NOT NULL CHECK (product_type IN ('digital_subscription', 'digital_issue')),
  price numeric(12, 2) NOT NULL CHECK (price >= 0),
  tax_rate_id uuid NOT NULL REFERENCES tax_rates(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX products_active_name_idx ON products (active, name);

CREATE TABLE carts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX carts_one_active_per_user_idx ON carts (user_id) WHERE status = 'active';

CREATE TABLE cart_items (
  id uuid PRIMARY KEY,
  cart_id uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_id, product_id)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY,
  order_number varchar(40) NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status varchar(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'processing', 'completed', 'cancelled', 'partially_refunded', 'refunded')),
  billing_state_code char(2) NOT NULL CHECK (billing_state_code ~ '^[A-Z]{2}$'),
  seller_state_code char(2) NOT NULL CHECK (seller_state_code ~ '^[A-Z]{2}$'),
  subtotal numeric(12, 2) NOT NULL CHECK (subtotal >= 0),
  cgst_amount numeric(12, 2) NOT NULL CHECK (cgst_amount >= 0),
  sgst_amount numeric(12, 2) NOT NULL CHECK (sgst_amount >= 0),
  igst_amount numeric(12, 2) NOT NULL CHECK (igst_amount >= 0),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name varchar(180) NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  tax_rate_percent numeric(5, 2) NOT NULL CHECK (tax_rate_percent >= 0 AND tax_rate_percent <= 100),
  taxable_amount numeric(12, 2) NOT NULL CHECK (taxable_amount >= 0),
  cgst_amount numeric(12, 2) NOT NULL CHECK (cgst_amount >= 0),
  sgst_amount numeric(12, 2) NOT NULL CHECK (sgst_amount >= 0),
  igst_amount numeric(12, 2) NOT NULL CHECK (igst_amount >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX order_items_order_idx ON order_items (order_id);

CREATE TABLE payments (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  provider varchar(24) NOT NULL DEFAULT 'simulated' CHECK (provider IN ('simulated', 'manual')),
  status varchar(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'succeeded', 'failed', 'partially_refunded', 'refunded')),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  refunded_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  provider_reference varchar(120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (refunded_amount <= amount)
);

CREATE TABLE invoices (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  invoice_number varchar(40) NOT NULL UNIQUE,
  seller_name varchar(180) NOT NULL,
  seller_gstin varchar(15),
  buyer_name varchar(120) NOT NULL,
  buyer_email varchar(254) NOT NULL,
  place_of_supply_state char(2) NOT NULL CHECK (place_of_supply_state ~ '^[A-Z]{2}$'),
  taxable_amount numeric(12, 2) NOT NULL CHECK (taxable_amount >= 0),
  cgst_amount numeric(12, 2) NOT NULL CHECK (cgst_amount >= 0),
  sgst_amount numeric(12, 2) NOT NULL CHECK (sgst_amount >= 0),
  igst_amount numeric(12, 2) NOT NULL CHECK (igst_amount >= 0),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  reason varchar(500) NOT NULL CHECK (length(trim(reason)) > 0),
  status varchar(16) NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'approved', 'rejected', 'processed')),
  resolution_note varchar(500),
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  external_reference varchar(120),
  requested_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  processed_at timestamptz,
  CHECK ((status <> 'processed') OR external_reference IS NOT NULL)
);

CREATE INDEX refunds_order_status_idx ON refunds (order_id, status);
CREATE UNIQUE INDEX refunds_external_reference_unique_idx
  ON refunds (external_reference) WHERE external_reference IS NOT NULL;

CREATE TABLE order_status_history (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status varchar(24),
  to_status varchar(24) NOT NULL,
  changed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  note varchar(500),
  created_at timestamptz NOT NULL DEFAULT now()
);
