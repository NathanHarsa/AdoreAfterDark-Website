// Database setup. Every query in this app uses prepared statements with "?"
// placeholders, so user input is never pasted into SQL text (no SQL injection).
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "store.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        user_id       INTEGER PRIMARY KEY,
        email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT    NOT NULL,
        is_admin      INTEGER NOT NULL DEFAULT 0,
        created_at    TEXT    NOT NULL
    );

    -- Only a SHA-256 hash of each session token is stored, so a leaked
    -- database can't be used to log in as anyone.
    CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT    PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
        product_id  INTEGER PRIMARY KEY,
        name        TEXT    NOT NULL,
        description TEXT    NOT NULL DEFAULT '',
        price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
        image_path  TEXT    NOT NULL,
        sizes       TEXT    NOT NULL DEFAULT '',   -- e.g. "S,M,L,XL,2XL" or "" for one size
        in_stock    INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
        order_id    INTEGER PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(user_id),
        status      TEXT    NOT NULL DEFAULT 'pending_payment',
        total_cents INTEGER NOT NULL,
        created_at  TEXT    NOT NULL
    );

    -- Name and price are copied in at checkout so old orders stay correct
    -- even if a product is later renamed, repriced, or deleted.
    CREATE TABLE IF NOT EXISTS order_items (
        order_id         INTEGER NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
        product_id       INTEGER REFERENCES products(product_id) ON DELETE SET NULL,
        product_name     TEXT    NOT NULL,
        size             TEXT    NOT NULL DEFAULT '',
        quantity         INTEGER NOT NULL CHECK (quantity > 0),
        unit_price_cents INTEGER NOT NULL
    );
`);

// First run: stock the store with the three launch items
const productCount = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
if (productCount === 0) {
    const insert = db.prepare(
        "INSERT INTO products (name, description, price_cents, image_path, sizes) VALUES (?, ?, ?, ?, ?)"
    );
    db.transaction(function () {
        insert.run("Logo Tee", "Black tee with the Adore After Dark logo across the chest.", 2500, "/img/products/tee.png", "S,M,L,XL,2XL");
        insert.run("Logo Hoodie", "Heavyweight black pullover hoodie with the Adore After Dark logo.", 5000, "/img/products/hoodie.png", "S,M,L,XL,2XL");
        insert.run("Logo Beanie", "Black cuffed beanie with the Adore After Dark logo. One size fits most.", 2000, "/img/products/beanie.png", "");
    })();
}

module.exports = db;
