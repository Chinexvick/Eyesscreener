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
const TABLES = '(users|orders|listings|api_cache|rate_limits)';
const QUALIFY = new RegExp(`\\b(FROM|JOIN|INTO|UPDATE|ON|REFERENCES|TABLE IF NOT EXISTS)(\\s+)${TABLES}\\b(?!\\.)`, 'g');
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
