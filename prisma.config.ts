import "dotenv/config";
import { defineConfig } from "prisma/config";

const env = (
  globalThis as typeof globalThis & {
    process?: { env: Record<string, string | undefined> };
  }
).process?.env ?? {};

const isProduction = env.NODE_ENV === "production";

/**
 * Builds a Prisma SQL Server URL from the legacy DB_* variables. Returns null
 * when they are not complete, so callers can fall back to DATABASE_URL.
 */
function buildLocalDatabaseUrl(): string | null {
  const server = env.DB_SERVER?.trim();
  const instance = env.DB_INSTANCE?.trim();
  const database = env.DB_DATABASE?.trim();
  const user = env.DB_USER?.trim();
  const password = env.DB_PASSWORD;

  if (!server || !database || !user || password === undefined) {
    return null;
  }

  // SQL Server uses JDBC-style connection strings
  // (sqlserver://host\instance;database=...;user=...;password=...).
  // Values containing separators must be wrapped in curly braces.
  const escapeValue = (value: string) =>
    /[:\\=;/[\]{}]/.test(value) ? `{${value}}` : value;

  const host =
    instance && instance.toUpperCase() !== "MSSQLSERVER"
      ? `${server}\\${instance}`
      : server;

  const parts = [
    `sqlserver://${host}`,
    `database=${escapeValue(database)}`,
    `user=${escapeValue(user)}`,
    `password=${escapeValue(password)}`,
  ];

  if (env.DB_ENCRYPT !== undefined) {
    parts.push(`encrypt=${env.DB_ENCRYPT === "true"}`);
  }

  if (env.DB_TRUST_SERVER_CERTIFICATE !== undefined) {
    parts.push(
      `trustServerCertificate=${env.DB_TRUST_SERVER_CERTIFICATE !== "false"}`,
    );
  }

  return parts.join(";");
}

/**
 * One .env file drives both the app and the Prisma CLI:
 * - on the server DATABASE_URL is present and takes priority in production;
 * - locally the legacy DB_* variables are used.
 */
function buildDatabaseUrl(): string {
  const directUrl = env.DATABASE_URL?.trim();

  if (isProduction && directUrl) {
    return directUrl;
  }

  const localUrl = buildLocalDatabaseUrl();

  if (localUrl) {
    return localUrl;
  }

  if (directUrl) {
    return directUrl;
  }

  throw new Error(
    "Configure DB_SERVER, DB_DATABASE, DB_USER and DB_PASSWORD for local development, or DATABASE_URL in production.",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",

  datasource: {
    url: buildDatabaseUrl(),
  },
});
