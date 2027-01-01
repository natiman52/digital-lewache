export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.DATABASE_URL) return;

  const { runMigrations } = await import("./db/migrate.js");
  await runMigrations();

  const { seedCategories } = await import("./db/seed.js");
  await seedCategories();
}
