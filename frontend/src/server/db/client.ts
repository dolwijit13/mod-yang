import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

interface GlobalDbCache {
  __modYangSql?: postgres.Sql;
  __modYangDb?: Db;
  __modYangDbUrl?: string;
}

const globalForDb = globalThis as unknown as GlobalDbCache;

function isLocalDatabaseUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function createSqlClient(connectionString: string): postgres.Sql {
  const isLocal = isLocalDatabaseUrl(connectionString);
  const hasExplicitSslMode = /[?&]sslmode=/i.test(connectionString);

  return postgres(connectionString, {
    // Required for Supabase Supavisor Transaction Pooler (:6543)
    prepare: false,
    // Prevent Supavisor (<2.10) transaction-mode hangs on pipelined extended queries (do not set 0: breaks transactions)
    max_pipeline: 1,
    // Client-side backstop (seconds) so a stalled pooler socket rejects and reconnects instead of wedging warm instances
    query_timeout: 15,
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idle_timeout: 20,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    onnotice: () => {},
    ssl: isLocal ? false : hasExplicitSslMode ? undefined : "require",
    // Keep timestamp without time zone (OID 1114) and date (OID 1082) as raw strings
    // so Drizzle parses timestamp without tz as UTC (+0000), matching Rails ActiveRecord.
    types: {
      timestamp: {
        to: 1114,
        from: [1114],
        serialize: (value: unknown) =>
          value instanceof Date ? value.toISOString() : String(value),
        parse: (value: string) => value,
      },
      date: {
        to: 1082,
        from: [1082],
        serialize: (value: unknown) => String(value),
        parse: (value: string) => value,
      },
    },
  });
}

export function getDb(): Db {
  const url = getDatabaseUrl();
  if (globalForDb.__modYangDb && globalForDb.__modYangDbUrl === url) {
    return globalForDb.__modYangDb;
  }

  const sqlClient = createSqlClient(url);
  const db = drizzle(sqlClient, { schema });

  globalForDb.__modYangSql = sqlClient;
  globalForDb.__modYangDb = db;
  globalForDb.__modYangDbUrl = url;

  return db;
}

export function getSqlClient(): postgres.Sql {
  getDb();
  return globalForDb.__modYangSql!;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__modYangSql) {
    await globalForDb.__modYangSql.end({ timeout: 5 });
    globalForDb.__modYangSql = undefined;
    globalForDb.__modYangDb = undefined;
    globalForDb.__modYangDbUrl = undefined;
  }
}
