// Database access. Production: Neon Postgres (DATABASE_URL). Tests: any object with query(text, params).
import { neon } from '@neondatabase/serverless';

let override = null;
let neonSql = null;

export function setTestDb(db) { override = db; schemaReady = null; }

function getSql() {
  if (!neonSql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw Object.assign(new Error('Database is not configured'), { status: 503, code: 'no_database' });
    neonSql = neon(url);
  }
  return neonSql;
}

export async function query(text, params = []) {
  await ensureSchema();
  return rawQuery(text, params);
}

// Everything lives in its own schema so it can share a database with other apps
// without touching their tables (several already have users / orders / rate_limits).
const SCHEMA = 'dexeyes';
const TABLES = '(users|orders|listings|api_cache|rate_limits|payment_flags|admin_audit|admin_accounts|boosts|images|settings|profiles|claims|votes|vote_state)';
const QUALIFY = new RegExp(`\\b(FROM|JOIN|INTO|UPDATE|ON|REFERENCES|TABLE IF NOT EXISTS|ALTER TABLE)(\\s+)${TABLES}\\b(?!\\.)`, 'g');
export const inSchema = (text) => text.replace(QUALIFY, `$1$2${SCHEMA}.$3`);

async function rawQuery(text, params = []) {
  text = inSchema(text);
  if (override) {
    const r = await override.query(text, params);
    return r.rows;
  }
  return getSql().query(text, params);
}

export async function one(text, params) {
  const rows = await query(text, params);
  return rows[0] || null;
}

export const hasDatabase = () => Boolean(override || process.env.DATABASE_URL || process.env.POSTGRES_URL);

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     email text NOT NULL,
     name text NOT NULL,
     pass_hash text NOT NULL,
     is_admin boolean NOT NULL DEFAULT false,
     pro_until timestamptz,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email))`,
  `CREATE TABLE IF NOT EXISTS orders (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind text NOT NULL,
     plan text,
     usd numeric(12,2) NOT NULL,
     currency text NOT NULL,
     quote_rate numeric(24,8) NOT NULL,
     expected_amount numeric(38,18) NOT NULL,
     pay_to text NOT NULL,
     payer text NOT NULL,
     tx_hash text,
     status text NOT NULL DEFAULT 'awaiting_payment',
     paid_amount numeric(38,18),
     paid_usd numeric(12,2),
     confirmations integer NOT NULL DEFAULT 0,
     detail text,
     meta jsonb NOT NULL DEFAULT '{}'::jsonb,
     attempts integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now(),
     expires_at timestamptz NOT NULL,
     submitted_at timestamptz,
     last_check_at timestamptz,
     verified_at timestamptz
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS orders_tx_uq ON orders (lower(tx_hash)) WHERE tx_hash IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status)`,
  `CREATE TABLE IF NOT EXISTS images (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     mime text NOT NULL,
     data text NOT NULL,
     bytes int NOT NULL,
     owner text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS settings (
     key text PRIMARY KEY,
     value text NOT NULL,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS boosts (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     chain text NOT NULL,
     address text NOT NULL,
     name text NOT NULL,
     symbol text NOT NULL,
     logo_url text,
     website text,
     twitter text,
     telegram text,
     usd numeric NOT NULL DEFAULT 0,
     user_id uuid REFERENCES users(id) ON DELETE SET NULL,
     order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
     starts_at timestamptz NOT NULL DEFAULT now(),
     ends_at timestamptz NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS boosts_active_idx ON boosts (ends_at DESC)`,
  `CREATE TABLE IF NOT EXISTS listings (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     chain text NOT NULL,
     address text NOT NULL,
     name text NOT NULL,
     symbol text NOT NULL,
     logo_url text,
     website text,
     twitter text,
     telegram text,
     description text,
     official boolean NOT NULL DEFAULT false,
     status text NOT NULL DEFAULT 'live',
     user_id uuid REFERENCES users(id) ON DELETE SET NULL,
     order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS listings_addr_uq ON listings (chain, lower(address))`,
  `ALTER TABLE listings ADD COLUMN IF NOT EXISTS announced_at timestamptz`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS banned boolean NOT NULL DEFAULT false`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS pro_plan text`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS payment_flags (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     kind text NOT NULL,
     order_id uuid REFERENCES orders(id) ON DELETE CASCADE,
     other_order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
     user_id uuid REFERENCES users(id) ON DELETE SET NULL,
     tx_hash text,
     wallet text,
     detail text,
     resolved boolean NOT NULL DEFAULT false,
     resolved_by text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS payment_flags_open_idx ON payment_flags (resolved, created_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS payment_flags_dedupe_uq ON payment_flags (kind, order_id, coalesce(lower(tx_hash), ''))`,
  `CREATE TABLE IF NOT EXISTS admin_accounts (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     email text NOT NULL,
     pass_hash text NOT NULL,
     last_login_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS admin_accounts_email_uq ON admin_accounts (lower(email))`,
  `CREATE TABLE IF NOT EXISTS admin_audit (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     admin_email text NOT NULL,
     action text NOT NULL,
     target text,
     detail text,
     ip text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  // address is stored in lower case here, so each token has exactly one row
  `CREATE TABLE IF NOT EXISTS profiles (
     chain text NOT NULL,
     address text NOT NULL,
     logo_url text,
     banner_url text,
     website text,
     twitter text,
     telegram text,
     discord text,
     description text,
     updated_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (chain, address)
   )`,
  `CREATE TABLE IF NOT EXISTS claims (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     chain text NOT NULL,
     address text NOT NULL,
     name text NOT NULL,
     symbol text NOT NULL,
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
     payer text,
     verified boolean NOT NULL DEFAULT false,
     approved boolean NOT NULL DEFAULT false,
     status text NOT NULL DEFAULT 'new',
     draft jsonb,
     note text,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS claims_user_token_uq ON claims (chain, lower(address), user_id)`,
  `CREATE TABLE IF NOT EXISTS votes (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     chain text NOT NULL,
     address text NOT NULL,
     user_id uuid REFERENCES users(id) ON DELETE SET NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS votes_token_idx ON votes (chain, lower(address), created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS vote_state (
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     chain text NOT NULL,
     address text NOT NULL,
     last_at timestamptz NOT NULL,
     PRIMARY KEY (user_id, chain, address)
   )`,
  `CREATE TABLE IF NOT EXISTS api_cache (
     key text PRIMARY KEY,
     value jsonb NOT NULL,
     expires_at timestamptz NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
     key text NOT NULL,
     bucket bigint NOT NULL,
     count integer NOT NULL DEFAULT 0,
     PRIMARY KEY (key, bucket)
   )`,
];

let schemaReady = null;
export function ensureSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      // Check first: a restricted role may use the schema but is not allowed to run CREATE SCHEMA.
      const have = await rawQuery(`SELECT 1 FROM information_schema.schemata WHERE schema_name = '${SCHEMA}'`);
      if (!have.length) await rawQuery(`CREATE SCHEMA ${SCHEMA}`);
      for (const stmt of DDL) await rawQuery(stmt);
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}
