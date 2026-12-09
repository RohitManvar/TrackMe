import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

async function runBackup() {
  const databaseUrl =
    process.env.DATABASE_URL ||
    "postgres://smartspend:smartspend_dev_password@localhost:5432/smartspend";
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    const [usersRes, configsRes, expensesRes, alertsRes, wishlistRes] = await Promise.all([
      pool.query("SELECT id, email, name, created_at, updated_at FROM users"),
      pool.query("SELECT * FROM budget_configs"),
      pool.query("SELECT * FROM expenses"),
      pool.query("SELECT * FROM alert_logs"),
      pool.query("SELECT * FROM wishlist_items"),
    ]);

    const backupDir = path.resolve(process.cwd(), "backups");
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const outPath = path.join(backupDir, `smartspend-backup-${stamp}.json`);

    const payload = {
      exportedAt: new Date().toISOString(),
      schemaVersion: 2,
      counts: {
        users: usersRes.rowCount,
        budgetConfigs: configsRes.rowCount,
        expenses: expensesRes.rowCount,
        alertLogs: alertsRes.rowCount,
        wishlistItems: wishlistRes.rowCount,
      },
      data: {
        users: usersRes.rows,
        budgetConfigs: configsRes.rows,
        expenses: expensesRes.rows,
        alertLogs: alertsRes.rows,
        wishlistItems: wishlistRes.rows,
      },
    };

    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
    console.log(`Database backup written to ${outPath}`);
  } finally {
    await pool.end();
  }
}

runBackup().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
