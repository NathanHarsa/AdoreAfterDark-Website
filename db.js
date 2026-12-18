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

// ----- Upgrades for databases made by older versions -----
// details: the longer write-up on the product page
// gallery: extra photo paths, one per line, shown after the main image
const productColumns = db.prepare("PRAGMA table_info(products)").all().map((c) => c.name);
const addedGallery = !productColumns.includes("gallery");
if (!productColumns.includes("details")) {
    db.exec("ALTER TABLE products ADD COLUMN details TEXT NOT NULL DEFAULT ''");
}
if (addedGallery) {
    db.exec("ALTER TABLE products ADD COLUMN gallery TEXT NOT NULL DEFAULT ''");
}
// sold_out_sizes: sizes that are gone, e.g. "S,2XL" (the rest can still be ordered)
if (!productColumns.includes("sold_out_sizes")) {
    db.exec("ALTER TABLE products ADD COLUMN sold_out_sizes TEXT NOT NULL DEFAULT ''");
}

// Upcoming shows, managed on the Admin page
db.exec(`
    CREATE TABLE IF NOT EXISTS shows (
        show_id    INTEGER PRIMARY KEY,
        show_date  TEXT NOT NULL,              -- YYYY-MM-DD
        venue      TEXT NOT NULL,
        city       TEXT NOT NULL,
        ticket_url TEXT NOT NULL DEFAULT '',
        notes      TEXT NOT NULL DEFAULT ''
    );
`);

// Launch merch. Details are starter text - edit them on the Admin page.
const LAUNCH_ITEMS = [
    {
        name: "Logo Tee",
        description: "Black tee with the Adore After Dark logo across the chest.",
        details: "Our classic black tee with the full Adore After Dark logo on the front and a large back print.\n\n" +
            "- Front: full-color logo across the chest\n- Back: small logo at the neck and a large logo across the back\n- Regular fit\n\n" +
            "Wash cold inside out and hang dry to keep the print sharp.",
        price_cents: 2500,
        image_path: "/img/products/tee.png",
        gallery: "/img/products/tee-back.png\n/img/products/tee-detail.png",
        sizes: "S,M,L,XL,2XL"
    },
    {
        name: "Logo Hoodie",
        description: "Heavyweight black pullover hoodie with the Adore After Dark logo.",
        details: "A heavyweight black pullover for cold nights and loud shows.\n\n" +
            "- Front: Adore After Dark logo on the chest\n- Back: large logo across the shoulders\n- Front pouch pocket and drawstring hood\n\n" +
            "Wash cold inside out and hang dry to keep the print sharp.",
        price_cents: 5000,
        image_path: "/img/products/hoodie.png",
        gallery: "/img/products/hoodie-back.png\n/img/products/hoodie-detail.png",
        sizes: "S,M,L,XL,2XL"
    },
    {
        name: "Logo Beanie",
        description: "Black cuffed beanie with the Adore After Dark logo. One size fits most.",
        details: "A ribbed black cuffed beanie with the Adore After Dark logo on the cuff.\n\n" +
            "- Logo on the front of the cuff\n- Red tag on the back\n- One size fits most",
        price_cents: 2000,
        image_path: "/img/products/beanie.png",
        gallery: "/img/products/beanie-back.png\n/img/products/beanie-detail.png",
        sizes: ""
    }
];

// First run: stock the store with the launch items
const productCount = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
if (productCount === 0) {
    const insert = db.prepare(`
        INSERT INTO products (name, description, details, price_cents, image_path, gallery, sizes)
        VALUES (@name, @description, @details, @price_cents, @image_path, @gallery, @sizes)
    `);
    db.transaction(() => LAUNCH_ITEMS.forEach((item) => insert.run(item)))();
} else if (addedGallery) {
    // Older database: give the launch items their new photos and write-ups
    const update = db.prepare(
        "UPDATE products SET details = @details, gallery = @gallery WHERE image_path = @image_path AND details = ''"
    );
    db.transaction(() => LAUNCH_ITEMS.forEach((item) => update.run(item)))();
}

module.exports = db;
