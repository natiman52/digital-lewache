import path from "node:path";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";

export async function runMigrations() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }

  const connection = await mysql.createConnection(url);

  try {
    await migrate(drizzle(connection), {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
  } finally {
    await connection.end();
  }
}
