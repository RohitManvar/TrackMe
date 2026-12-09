import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import * as schema from "./schema";

const DEFAULT_DEV_DB_URL =
  "postgres://smartspend:smartspend_dev_password@localhost:5432/smartspend";

const globalForDb = globalThis as unknown as {
  __smartspendPool?: Pool;
  __smartspendSchemaReady?: Promise<void>;
};

export class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

export function getDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return configured;

  const isCloudHost = Boolean(
    process.env.VERCEL ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.RENDER ||
      process.env.FLY_APP_NAME
  );
  if (process.env.NODE_ENV === "production" && isCloudHost) {
    throw new DatabaseConfigurationError(
      "DATABASE_URL is not configured in your hosting environment variables. Add a PostgreSQL connection string and redeploy."
    );
  }
  return DEFAULT_DEV_DB_URL;
}

function buildPoolConfig(connectionString: string): PoolConfig {
  try {
    const parsed = new URL(connectionString);
    const host = (parsed.hostname || "localhost").toLowerCase();
    const isLocalHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "postgres";

    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    const sslParam = parsed.searchParams.get("ssl")?.toLowerCase();

    let ssl: PoolConfig["ssl"] = false;
    if (sslMode === "disable" || sslParam === "false" || sslParam === "0") {
      ssl = false;
    } else if (sslMode === "verify-full") {
      ssl = { rejectUnauthorized: true };
    } else if (!isLocalHost || Boolean(sslMode) || sslParam === "true" || sslParam === "1") {
      ssl = { rejectUnauthorized: false };
    }

    return {
      host: parsed.hostname || "localhost",
      port: parsed.port ? Number(parsed.port) : 5432,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      database: parsed.pathname.replace(/^\//, "")
        ? decodeURIComponent(parsed.pathname.replace(/^\//, ""))
        : undefined,
      ssl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    };
  } catch {
    return {
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    };
  }
}

export function getPool(): Pool {
  if (!globalForDb.__smartspendPool) {
    const url = getDatabaseUrl();
    globalForDb.__smartspendPool = new Pool(buildPoolConfig(url));
  }
  return globalForDb.__smartspendPool;
}

export const db = drizzle(getPool(), { schema });

async function hasCoreTables(client: PoolClient): Promise<boolean> {
  const check = await client.query<{ count: string }>(`
    SELECT count(*)::text AS count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('users', 'sessions', 'budget_configs', 'expenses', 'alert_logs', 'push_subscriptions', 'wishlist_items')
  `);
  return Number(check.rows[0]?.count || 0) >= 7;
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (!globalForDb.__smartspendSchemaReady) {
    globalForDb.__smartspendSchemaReady = (async () => {
      let client: PoolClient | null = null;
      try {
        const pool = getPool();
        client = await pool.connect();

        if (await hasCoreTables(client)) {
          return;
        }

        // Enable pgcrypto if supported (needed only on PostgreSQL < 13 for gen_random_uuid)
        await client.query("CREATE EXTENSION IF NOT EXISTS pgcrypto").catch(() => null);

        try {
          await client.query(`
            CREATE TABLE IF NOT EXISTS users (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              email text NOT NULL UNIQUE,
              name text NOT NULL,
              password_hash text NOT NULL,
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now()
            );

            CREATE TABLE IF NOT EXISTS sessions (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              token_hash text NOT NULL UNIQUE,
              expires_at timestamptz NOT NULL,
              user_agent text NOT NULL DEFAULT '',
              created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);

            CREATE TABLE IF NOT EXISTS budget_configs (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
              daily_limit numeric(12,2) NOT NULL DEFAULT 200.00,
              weekly_limit numeric(12,2) NOT NULL DEFAULT 1400.00,
              monthly_limit numeric(12,2) NOT NULL DEFAULT 6000.00,
              rollover_enabled boolean NOT NULL DEFAULT false,
              timezone text NOT NULL DEFAULT 'Asia/Kolkata',
              category_budgets jsonb NOT NULL DEFAULT '{}'::jsonb,
              alert_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
              updated_at timestamptz NOT NULL DEFAULT now()
            );

            CREATE TABLE IF NOT EXISTS expenses (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              client_id text,
              amount numeric(12,2) NOT NULL,
              category text NOT NULL,
              description text NOT NULL DEFAULT '',
              payment_method text NOT NULL DEFAULT 'UPI',
              occurred_at timestamptz NOT NULL,
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              deleted_at timestamptz
            );
            CREATE INDEX IF NOT EXISTS expenses_user_occurred_idx ON expenses(user_id, occurred_at);
            CREATE UNIQUE INDEX IF NOT EXISTS expenses_user_client_id_uidx ON expenses(user_id, client_id);

            CREATE TABLE IF NOT EXISTS alert_logs (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              rule_key text NOT NULL,
              period_key text NOT NULL,
              scope text NOT NULL,
              severity text NOT NULL,
              title text NOT NULL,
              message text NOT NULL,
              threshold_amount numeric(12,2) NOT NULL,
              spent_amount numeric(12,2) NOT NULL,
              channel_in_app boolean NOT NULL DEFAULT true,
              channel_push boolean NOT NULL DEFAULT false,
              triggered_at timestamptz NOT NULL DEFAULT now(),
              dismissed_at timestamptz
            );
            CREATE UNIQUE INDEX IF NOT EXISTS alert_logs_user_rule_period_uidx ON alert_logs(user_id, rule_key, period_key);
            CREATE INDEX IF NOT EXISTS alert_logs_user_triggered_idx ON alert_logs(user_id, triggered_at);

            CREATE TABLE IF NOT EXISTS push_subscriptions (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              endpoint text NOT NULL UNIQUE,
              p256dh text NOT NULL,
              auth text NOT NULL,
              user_agent text NOT NULL DEFAULT '',
              created_at timestamptz NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_id);

            CREATE TABLE IF NOT EXISTS wishlist_items (
              id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
              user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              client_id text,
              name text NOT NULL,
              estimated_price numeric(12,2) NOT NULL,
              category text NOT NULL,
              priority text NOT NULL DEFAULT 'Medium',
              target_date text,
              product_url text NOT NULL DEFAULT '',
              image_url text NOT NULL DEFAULT '',
              notes text NOT NULL DEFAULT '',
              reminder_date text,
              reminder_preset text NOT NULL DEFAULT 'none',
              status text NOT NULL DEFAULT 'Planned',
              savings_target numeric(12,2) NOT NULL,
              saved_amount numeric(12,2) NOT NULL DEFAULT 0.00,
              planned_daily_saving numeric(12,2) NOT NULL DEFAULT 50.00,
              purchased_amount numeric(12,2),
              purchased_at timestamptz,
              purchased_expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL,
              created_at timestamptz NOT NULL DEFAULT now(),
              updated_at timestamptz NOT NULL DEFAULT now(),
              deleted_at timestamptz
            );
            CREATE INDEX IF NOT EXISTS wishlist_items_user_status_idx ON wishlist_items(user_id, status);
            CREATE UNIQUE INDEX IF NOT EXISTS wishlist_items_user_client_uidx ON wishlist_items(user_id, client_id);
          `);
        } catch (ddlErr: unknown) {
          // Concurrent cold-start DDL race on Postgres (23505/42P07): verify if tables now exist
          const code = (ddlErr as { code?: string })?.code;
          if (code === "23505" || code === "42P07") {
            await new Promise((r) => setTimeout(r, 150));
            if (await hasCoreTables(client)) {
              return;
            }
          }
          throw ddlErr;
        }
      } catch (err) {
        globalForDb.__smartspendSchemaReady = undefined;
        throw err;
      } finally {
        client?.release();
      }
    })();
  }
  return globalForDb.__smartspendSchemaReady;
}
