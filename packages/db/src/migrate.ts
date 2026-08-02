import { openDb, resolveDbPath } from "./index.js";

const dbPath = resolveDbPath();
openDb(dbPath);
console.log(`Migrated/opened SQLite at ${dbPath}`);
