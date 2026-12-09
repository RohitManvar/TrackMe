import "dotenv/config";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";

const DEFAULT_DB_URL =
  "postgres://smartspend:smartspend_dev_password@localhost:5432/smartspend";

function isTcpPortOpen(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });
}

async function maybeStartLocalPostgres() {
  const dbUrl = process.env.DATABASE_URL?.trim() || DEFAULT_DB_URL;
  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const port = Number(parsed.port || 5432);
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (!isLocal) return null;

  const alreadyUp = await isTcpPortOpen("127.0.0.1", port);
  if (alreadyUp) {
    console.log(`[SmartSpend] Using existing PostgreSQL on ${host}:${port}.`);
    return null;
  }

  let EmbeddedPostgres;
  try {
    ({ default: EmbeddedPostgres } = await import("embedded-postgres"));
  } catch {
    console.warn(
      `[SmartSpend] PostgreSQL is not reachable on ${host}:${port} and embedded-postgres is not installed.`
    );
    return null;
  }

  const user = decodeURIComponent(parsed.username || "smartspend");
  const password = decodeURIComponent(parsed.password || "smartspend_dev_password");
  const dbName = parsed.pathname.replace(/^\//, "") || "smartspend";
  const dataDir = path.resolve(process.cwd(), ".smartspend-pgdata");
  const initialized = fs.existsSync(path.join(dataDir, "PG_VERSION"));

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: (err) => {
      console.error("[postgres]", err);
    },
  });

  if (!initialized) {
    console.log(`[SmartSpend] Initializing local PostgreSQL cluster in ${dataDir}...`);
    await pg.initialise();
  }

  console.log(`[SmartSpend] Starting local PostgreSQL on port ${port}...`);
  await pg.start();
  try {
    await pg.createDatabase(dbName);
  } catch (err) {
    if (!String(err?.message || err).includes("already exists")) {
      console.warn(`[SmartSpend] createDatabase check:`, err?.message || err);
    }
  }
  console.log(`[SmartSpend] PostgreSQL ready (${dbName}).`);
  return pg;
}

async function main() {
  const pg = await maybeStartLocalPostgres();
  const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const args = [nextBin, "dev", ...process.argv.slice(2)];

  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: process.env,
  });

  let stopping = false;
  const cleanup = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    if (pg) {
      await pg.stop().catch(() => null);
    }
    process.exit(code);
  };

  process.on("SIGINT", () => {
    child.kill("SIGINT");
  });
  process.on("SIGTERM", () => {
    child.kill("SIGTERM");
  });

  child.on("exit", (code) => {
    void cleanup(code ?? 0);
  });
}

main().catch((err) => {
  console.error("[SmartSpend] Failed to start dev environment:", err);
  process.exit(1);
});
