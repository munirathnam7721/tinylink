// db-init.js (sqlite3)
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('tinylink.db', (err) => {
  if (err) {
    console.error('Failed to open DB', err);
    process.exit(1);
  }
});

const schema = `
CREATE TABLE IF NOT EXISTS links (
  code TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  clicks INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  last_clicked TEXT
);
`;

db.serialize(() => {
  db.run(schema, (err) => {
    if (err) {
      console.error('Failed to create table', err);
      process.exit(1);
    } else {
      console.log('DB initialized (tinylink.db).');
    }
  });
});

db.close();
