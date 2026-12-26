import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

const isProduction = process.env.NODE_ENV === "production";

export interface DatabaseSettings {
  server: string;
  instanceName: string;
  database: string;
  user: string;
  password: string;
  port?: number;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

/**
 * Local development keeps using the legacy DB_* variables.
 */
function localDatabaseSettings(): DatabaseSettings {
  return {
    server: required("DB_SERVER"),
    instanceName: required("DB_INSTANCE"),
    database: required("DB_DATABASE"),
    user: required("DB_USER"),
    password: required("DB_PASSWORD"),
    encrypt: process.env.DB_ENCRYPT === "true",
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== "false",
  };
}

/**
 * Splits a JDBC-style connection string on semicolons while ignoring the ones
 * wrapped in curly braces, e.g. `password={pa;ss}`.
 */
function splitConnectionParts(value: string): string[] {
  const parts: string[] = [];
  let current = "";
  let braceDepth = 0;

  for (const char of value) {
    if (char === "{") {
      braceDepth += 1;
    } else if (char === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (char === ";" && braceDepth === 0) {
      parts.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  if (current) {
    parts.push(current);
  }

  return parts;
}

function readParameter(
  parameters: Map<string, string>,
  ...names: string[]
): string | undefined {
  for (const name of names) {
    const value = parameters.get(name.toLowerCase());
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
}

function readBoolean(
  parameters: Map<string, string>,
  name: string,
  fallback: boolean,
): boolean {
  const value = readParameter(parameters, name);

  return value === undefined ? fallback : value.toLowerCase() === "true";
}

function hasCompleteLocalSettings(): boolean {
  return Boolean(
    process.env.DB_SERVER?.trim() &&
      process.env.DB_DATABASE?.trim() &&
      process.env.DB_USER?.trim() &&
      process.env.DB_PASSWORD,
  );
}

/**
 * The same .env file works everywhere:
 * - production deployments set DATABASE_URL, which takes priority;
 * - otherwise the legacy DB_* variables are used.
 */
function resolveDatabaseSettings(): DatabaseSettings {
  const directUrl = process.env.DATABASE_URL?.trim();

  if (isProduction && directUrl) {
    return databaseSettingsFromUrl(directUrl);
  }

  if (hasCompleteLocalSettings()) {
    return localDatabaseSettings();
  }

  if (directUrl) {
    return databaseSettingsFromUrl(directUrl);
  }

  throw new Error(
    "Configure DB_SERVER, DB_DATABASE, DB_USER and DB_PASSWORD for local development, or DATABASE_URL in production.",
  );
}

/**
 * Production deployments provide a single DATABASE_URL in the same .env file.
 * It uses the Prisma SQL Server format:
 * sqlserver://host\instance[:port];database=...;user=...;password=...;...
 */
function databaseSettingsFromUrl(url: string): DatabaseSettings {
  const withoutProtocol = url.replace(/^sqlserver:\/\//i, "");
  const [hostPart = "", ...parameterParts] =
    splitConnectionParts(withoutProtocol);

  if (!hostPart.trim()) {
    throw new Error("DATABASE_URL must include a SQL Server host.");
  }

  const parameters = new Map<string, string>();

  for (const part of parameterParts) {
    const separatorIndex = part.indexOf("=");

    if (separatorIndex === -1) continue;

    const key = part.slice(0, separatorIndex).trim().toLowerCase();
    let parameterValue = part.slice(separatorIndex + 1).trim();

    if (key && parameterValue.startsWith("{") && parameterValue.endsWith("}")) {
      parameterValue = parameterValue.slice(1, -1);
    }

    if (key) {
      parameters.set(key, parameterValue);
    }
  }

  const portIndex = hostPart.indexOf(":");
  const host = (
    portIndex === -1 ? hostPart : hostPart.slice(0, portIndex)
  ).trim();
  const portText = portIndex === -1 ? "" : hostPart.slice(portIndex + 1).trim();
  const port = portText ? Number(portText) : undefined;

  if (portText && (!Number.isInteger(port) || port! <= 0)) {
    throw new Error("DATABASE_URL includes an invalid port.");
  }

  const instanceIndex = host.indexOf("\\");
  const server = (
    instanceIndex === -1 ? host : host.slice(0, instanceIndex)
  ).trim();
  const instanceName =
    instanceIndex === -1 ? "" : host.slice(instanceIndex + 1).trim();

  const database = readParameter(parameters, "database", "initial catalog");
  const user = readParameter(parameters, "user", "username", "uid", "userid");
  const password = readParameter(parameters, "password", "pwd");

  if (!server || !database || !user || password === undefined) {
    throw new Error(
      "DATABASE_URL must include the server, database, user and password.",
    );
  }

  return {
    server,
    instanceName,
    database,
    user,
    password,
    port,
    encrypt: readBoolean(parameters, "encrypt", true),
    trustServerCertificate: readBoolean(
      parameters,
      "trustServerCertificate",
      false,
    ),
  };
}

function parsePort(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback;
}

function parseOrigins(...values: Array<string | undefined>): string[] {
  return [
    ...new Set(
      values
        .flatMap((value) => (value ?? "").split(","))
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  ];
}

const localDevOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
];

export const env = {
  port: parsePort(process.env.PORT, 3000),

  isProduction,

  corsOrigins: [
    ...new Set([
      ...parseOrigins(process.env.FRONTEND_URL, process.env.CORS_ORIGINS),
      ...(isProduction ? [] : localDevOrigins),
    ]),
  ],

  redis: {
    url: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
  },

  database: resolveDatabaseSettings(),
};
