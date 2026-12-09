import { connection } from "next/server";
import { getPool, ensureDatabaseSchema } from "@/db";
import { jsonOk, jsonError } from "@/lib/server/api-helpers";

export async function GET() {
  await connection();
  try {
    await ensureDatabaseSchema();
    const res = await getPool().query("SELECT 1 AS ok");
    return jsonOk({ ok: res.rows[0]?.ok === 1, database: "postgresql" });
  } catch (err) {
    console.error("[Health Check Error]", err);
    return jsonError("Database unavailable", 503);
  }
}
