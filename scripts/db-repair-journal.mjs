#!/usr/bin/env node
/**
 * Aplica migrations do journal que ainda não estão no banco e registra as que
 * já foram aplicadas por outro caminho.
 *
 * O drizzle-kit migrate compara o `when` do journal com o maior `created_at`.
 * Se esse máximo ficou para trás, ele tenta recriar tabelas antigas
 * (`audit_events already exists`) e nunca chega nas migrations novas.
 */
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { getDirectDatabaseUrlFromEnv, postgresSslOption } from "./db-url.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, "../src/db/migrations");
const journalPath = join(migrationsDir, "meta/_journal.json");

/** Objeto que prova que a migration já entrou no banco, mesmo com outro hash. */
export const APPLIED_PROBES = {
  "0000_baseline": "select to_regclass('public.users') is not null as ok",
  "0001_normal_shriek":
    "select to_regclass('public.audit_events') is not null as ok",
  "0002_skinny_cammi": "select to_regclass('public.pedidos') is not null as ok",
  "0003_label_print_jobs":
    "select to_regclass('public.label_print_jobs') is not null as ok",
  "0004_numerous_captain_britain": `select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'measurements' and column_name = 'archived_at'
    ) as ok`,
  "0005_measurement_concluded_at": `select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'measurements' and column_name = 'concluded_at'
    ) as ok`,
  "0006_servicos": "select to_regclass('public.servicos') is not null as ok",
  "0007_tipo_envidracamento_comissao": `select exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'tipo_envidracamento' and column_name = 'valor_peca'
    ) as ok`,
  "0008_comissao_dia":
    "select to_regclass('public.dias_instalador') is not null as ok",
};

const BENIGN_DUPLICATE_CODES = new Set([
  "42P07", // tabela, índice ou relação já existe
  "42710", // tipo ou constraint já existe
  "42701", // coluna já existe
]);

export function migrationAction({ registered, alreadyPresent }) {
  if (registered) return "skip";
  if (alreadyPresent) return "register";
  return "apply";
}

export function isBenignDuplicate(error) {
  return Boolean(error && BENIGN_DUPLICATE_CODES.has(error.code));
}

function hashForSql(sql) {
  return crypto.createHash("sha256").update(sql).digest("hex");
}

function readJournal() {
  return JSON.parse(readFileSync(journalPath, "utf8")).entries;
}

function readSql(tag) {
  return readFileSync(join(migrationsDir, `${tag}.sql`), "utf8");
}

function splitStatements(raw) {
  const parts = raw.includes("--> statement-breakpoint")
    ? raw.split("--> statement-breakpoint")
    : raw.split(";");
  return parts
    .map((part) => part.replace(/^--[^\n]*\n/gm, "").trim())
    .filter(Boolean);
}

async function probeApplied(client, tag) {
  const probe = APPLIED_PROBES[tag];
  if (!probe) return false;
  const { rows } = await client.query(probe);
  return rows[0]?.ok === true;
}

async function ensureMigrationsTable(client) {
  await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
  await client.query(`
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);
}

async function registerHash(client, hash, createdAt) {
  await client.query(
    `INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
     SELECT $1, $2
     WHERE NOT EXISTS (
       SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = $1
     )`,
    [hash, createdAt],
  );
}

async function applySql(client, tag, sql) {
  for (const statement of splitStatements(sql)) {
    try {
      await client.query(statement);
    } catch (error) {
      if (!isBenignDuplicate(error)) throw error;
      console.log(`    ignora ${tag}: ${error.code} (já existe)`);
    }
  }
}

export async function repairDrizzleJournal(connectionString) {
  const client = new pg.Client({
    connectionString,
    ssl: postgresSslOption(connectionString),
  });
  await client.connect();

  try {
    await ensureMigrationsTable(client);
    const { rows } = await client.query(
      "SELECT hash FROM drizzle.__drizzle_migrations",
    );
    const appliedHashes = new Set(rows.map((row) => row.hash));

    for (const entry of readJournal()) {
      const sql = readSql(entry.tag);
      const hash = hashForSql(sql);
      const registered = appliedHashes.has(hash);
      const alreadyPresent = registered ? true : await probeApplied(client, entry.tag);
      const action = migrationAction({ registered, alreadyPresent });

      if (action === "skip") {
        console.log(`OK  ${entry.tag}`);
        continue;
      }

      if (action === "apply") {
        console.log(`APL ${entry.tag}`);
        await applySql(client, entry.tag, sql);
      } else {
        console.log(`REG ${entry.tag} — schema já existe, registrando hash`);
      }

      await registerHash(client, hash, entry.when);
      appliedHashes.add(hash);
    }
  } finally {
    await client.end();
  }
}

const isDirectRun = Boolean(
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href,
);

if (isDirectRun) {
  const url = getDirectDatabaseUrlFromEnv();
  await repairDrizzleJournal(url);
  console.log("Journal reparado.");
}
