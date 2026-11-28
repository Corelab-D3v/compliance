import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db } from "./client.js";

// Pasta gerada pelo drizzle-kit; no Docker é copiada para apps/api/drizzle
export const MIGRATIONS_FOLDER = path.resolve(process.cwd(), "drizzle");

/**
 * Aplica as migrations pendentes. Roda no início do servidor, então o deploy não precisa do drizzle-kit.
 * shortcut: sem trava entre processos; com várias instâncias subindo juntas, rode as migrations num passo de deploy antes.
 */
export async function runMigrations(db: Db) {
	await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}
