const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('../src/config/env');

async function migrate() {
  const connection = await mysql.createConnection({
    uri: process.env.DATABASE_URL,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  });
  await connection.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(255) NOT NULL,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id)
    ) ENGINE=InnoDB
  `);
  const [appliedRows] = await connection.query('SELECT id FROM schema_migrations');
  const applied = new Set(appliedRows.map((row) => row.id));
  const dir = path.join(__dirname, '../../database/migrations');
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await connection.query(sql);
    await connection.query('INSERT INTO schema_migrations (id) VALUES (?)', [file]);
    process.stdout.write(`applied ${file}\n`);
  }
  await connection.end();
}

if (require.main === module) {
  migrate().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}

module.exports = { migrate };
