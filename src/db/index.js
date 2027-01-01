import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema.js";

function createDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = mysql.createPool(url);
  return drizzle(pool, { schema, mode: "default" });
}

const globalForDb = globalThis;

function getDatabase() {
  globalForDb.__drizzleDb ??= createDatabase();
  return globalForDb.__drizzleDb;
}

export const db = new Proxy(
  {},
  {
    get(_target, property) {
      const database = getDatabase();
      const value = database[property];
      return typeof value === "function" ? value.bind(database) : value;
    },
  },
);
