import path from "node:path";
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const DATA_DIR = path.resolve(process.cwd(), ".smartspend-pgdata");
const PORT = Number(process.env.POSTGRES_PORT || 5432);
const USER = process.env.POSTGRES_USER || "smartspend";
const PASSWORD = process.env.POSTGRES_PASSWORD || "smartspend_dev_password";
const DB_NAME = process.env.POSTGRES_DB || "smartspend";

async function main() {
  const alreadyInitialized = fs.existsSync(path.join(DATA_DIR, "PG_VERSION"));
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (msg) => {
      if (String(msg).trim()) process.stdout.write(`[postgres] ${msg}`);
    },
    onError: (err) => {
      process.stderr.write(`[postgres:err] ${err}\n`);
    },
  });

  if (!alreadyInitialized) {
    console.log(`Initializing persistent PostgreSQL cluster in ${DATA_DIR}...`);
    await pg.initialise();
  }

  await pg.start();

  try {
    await pg.createDatabase(DB_NAME);
    console.log(`Created database "${DB_NAME}".`);
  } catch (err) {
    // Database already exists on persistent restart
    const msg = String(err?.message || err);
    if (!msg.includes("already exists")) {
      console.log(`Database "${DB_NAME}" check: ${msg}`);
    }
  }

  console.log(`SmartSpend PostgreSQL ready at postgres://${USER}:***@localhost:${PORT}/${DB_NAME}`);

  const shutdown = async () => {
    console.log("\nShutting down local PostgreSQL...");
    await pg.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start local PostgreSQL:", err);
  process.exit(1);
});
