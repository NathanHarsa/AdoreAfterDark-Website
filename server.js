const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const db = require("./db");
const security = require("./security");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable("x-powered-by");
// Behind a host like Render/Railway/Fly, set TRUST_PROXY=1 so req.ip is the real visitor
if (process.env.TRUST_PROXY) {
    app.set("trust proxy", 1);
}

app.use(security.securityHeaders);
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());
app.use(security.loadUser);
app.use("/api", security.sameSiteJsonOnly);
// Lets /cart, /account, etc. work without ".html"
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));

// ----- Input checks -----

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const ORDER_STATUSES = ["pending_payment", "paid", "shipped", "cancelled"];
// Product images must be a file inside /img/products/ (no outside URLs or "javascript:")
const IMAGE_PATH_PATTERN = /^\/img\/products\/[A-Za-z0-9_-]+\.(png|jpe?g|webp|gif|svg)$/;

function readCredentials(body) {
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
        return { error: "Please enter a valid email address." };
    }
    if (password.length < 8) {
        return { error: "Password must be at least 8 characters." };
    }
    if (password.length > 200) {
        return { error: "Password must be 200 characters or fewer." };
    }
    return { email, password };
}

function parseId(text) {
    return /^[1-9][0-9]{0,9}$/.test(String(text)) ? Number(text) : null;
}

function sizesFromText(text) {
    return text ? text.split(",") : [];
}

// Product as the pages see it
function publicProduct(row) {
    const sizes = sizesFromText(row.sizes);
    const soldOut = sizesFromText(row.sold_out_sizes).filter((s) => sizes.includes(s));
    return {
        id: row.product_id,
        name: row.name,
        description: row.description,
        price_cents: row.price_cents,
        image_path: row.image_path,
        gallery: row.gallery ? row.gallery.split("\n") : [],
        details: row.details,
        sizes,
        sold_out_sizes: soldOut,
        // Sold out if marked so, or if every size is gone
        in_stock: row.in_stock === 1 && !(sizes.length > 0 && sizes.every((s) => soldOut.includes(s)))
    };
}

// Checks the admin's product form. Returns { product } or { error }.
function readProduct(body) {
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const description = typeof body?.description === "string" ? body.description.trim() : "";
    const imagePath = typeof body?.image_path === "string" ? body.image_path.trim() : "";
    const details = typeof body?.details === "string" ? body.details.trim().replace(/\r\n/g, "\n") : "";
    const gallery = Array.isArray(body?.gallery) ? body.gallery.map((g) => String(g).trim()).filter(Boolean) : null;
    const price = body?.price_cents;
    const sizes = body?.sizes;
    const soldOutSizes = Array.isArray(body?.sold_out_sizes) ? body.sold_out_sizes : [];

    if (name.length < 1 || name.length > 80) {
        return { error: "Name must be 1 to 80 characters." };
    }
    if (description.length > 500) {
        return { error: "Description must be 500 characters or fewer." };
    }
    if (!Number.isInteger(price) || price < 0 || price > 100000) {
        return { error: "Price must be between $0 and $1,000." };
    }
    if (details.length > 3000) {
        return { error: "Full description must be 3,000 characters or fewer." };
    }
    if (!IMAGE_PATH_PATTERN.test(imagePath)) {
        return { error: "Image must be a file in /img/products/, like /img/products/tee.png." };
    }
    if (gallery === null || gallery.length > 10 || !gallery.every((g) => IMAGE_PATH_PATTERN.test(g))) {
        return { error: "Extra photos must be up to 10 files in /img/products/, one per line." };
    }
    if (!Array.isArray(sizes) || !sizes.every((s) => ALLOWED_SIZES.includes(s))) {
        return { error: "Sizes must be chosen from: " + ALLOWED_SIZES.join(", ") + "." };
    }
    // Keep sizes in the normal XS -> 3XL order, no duplicates
    const orderedSizes = ALLOWED_SIZES.filter((s) => sizes.includes(s));
    const orderedSoldOut = orderedSizes.filter((s) => soldOutSizes.includes(s));

    return {
        product: {
            name,
            description,
            details,
            price_cents: price,
            image_path: imagePath,
            gallery: gallery.join("\n"),
            sizes: orderedSizes.join(","),
            sold_out_sizes: orderedSoldOut.join(","),
            in_stock: body?.in_stock === false ? 0 : 1
        }
    };
}

// ----- Account -----

const authLimiter = security.rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

app.get("/api/me", function (req, res) {
    res.json({ user: req.user });
});

app.post("/api/signup", authLimiter, async function (req, res, next) {
    try {
        const credentials = readCredentials(req.body);
        if (credentials.error) {
            return res.status(400).json({ error: credentials.error });
        }

        const existing = db.prepare("SELECT user_id FROM users WHERE email = ?").get(credentials.email);
        if (existing) {
            return res.status(409).json({ error: "An account with that email already exists. Try signing in." });
        }

        const passwordHash = await security.hashPassword(credentials.password);
        const info = db.prepare("INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)")
            .run(credentials.email, passwordHash, new Date().toISOString());

        security.startSession(res, info.lastInsertRowid);
        res.status(201).json({ user: { id: info.lastInsertRowid, email: credentials.email, is_admin: false } });
    } catch (error) {
        next(error);
    }
});

app.post("/api/login", authLimiter, async function (req, res, next) {
    try {
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";
        if (!email || !password || password.length > 200) {
            return res.status(400).json({ error: "Please enter your email and password." });
        }

        const user = db.prepare("SELECT user_id, email, password_hash, is_admin FROM users WHERE email = ?").get(email);
        let ok = false;
        if (user) {
            ok = await security.verifyPassword(password, user.password_hash);
        } else {
            await security.burnPasswordCheck(password);
        }

        // Same message either way, so nobody can tell which emails have accounts
        if (!ok) {
            return res.status(401).json({ error: "Wrong email or password." });
        }

        // Fresh session on every login
        security.endSession(req, res);
        security.startSession(res, user.user_id);
        res.json({ user: { id: user.user_id, email: user.email, is_admin: user.is_admin === 1 } });
    } catch (error) {
        next(error);
    }
});

app.post("/api/logout", function (req, res) {
    security.endSession(req, res);
    res.json({ ok: true });
});

// ----- Shop -----

app.get("/api/products", function (req, res) {
    const rows = db.prepare("SELECT * FROM products ORDER BY product_id").all();
    res.json(rows.map(publicProduct));
});

app.get("/api/products/:id", function (req, res) {
    const id = parseId(req.params.id);
    const row = id === null ? undefined : db.prepare("SELECT * FROM products WHERE product_id = ?").get(id);
    if (!row) {
        return res.status(404).json({ error: "That item doesn't exist." });
    }
    res.json(publicProduct(row));
});

// ----- Orders -----
// The cart lives in the visitor's browser, but the server never trusts it:
// every product, size, and price is looked up again here before saving.

const MAX_LINES = 30;
const MAX_QTY = 10;

app.post("/api/orders", security.requireUser, function (req, res) {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "Your cart is empty." });
    }
    if (items.length > MAX_LINES) {
        return res.status(400).json({ error: "That's a lot of merch! Please contact us for bulk orders." });
    }

    const findProduct = db.prepare("SELECT * FROM products WHERE product_id = ?");
    const lines = [];
    let total = 0;

    for (const item of items) {
        const id = parseId(item?.id);
        const quantity = item?.quantity;
        const size = typeof item?.size === "string" ? item.size : "";
        const product = id === null ? undefined : findProduct.get(id);

        if (!product) {
            return res.status(400).json({ error: "One of the items in your cart is no longer available." });
        }
        if (product.in_stock !== 1) {
            return res.status(400).json({ error: product.name + " is sold out. Please remove it from your cart." });
        }
        const sizes = sizesFromText(product.sizes);
        if (sizes.length > 0 ? !sizes.includes(size) : size !== "") {
            return res.status(400).json({ error: "Please pick a valid size for " + product.name + "." });
        }
        if (sizesFromText(product.sold_out_sizes).includes(size)) {
            return res.status(400).json({ error: product.name + " in " + size + " is sold out. Please remove it from your cart." });
        }
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
            return res.status(400).json({ error: "Quantity must be between 1 and " + MAX_QTY + "." });
        }

        lines.push({ product, size, quantity });
        total += product.price_cents * quantity;
    }

    const saveOrder = db.transaction(function () {
        const info = db.prepare("INSERT INTO orders (user_id, total_cents, created_at) VALUES (?, ?, ?)")
            .run(req.user.id, total, new Date().toISOString());
        const insertLine = db.prepare(`
            INSERT INTO order_items (order_id, product_id, product_name, size, quantity, unit_price_cents)
            VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const line of lines) {
            insertLine.run(info.lastInsertRowid, line.product.product_id, line.product.name,
                line.size, line.quantity, line.product.price_cents);
        }
        return info.lastInsertRowid;
    });

    const orderId = saveOrder();
    res.status(201).json({ order_id: orderId, total_cents: total });
});

// Loads orders (and their items) matching a WHERE clause written in this file, never from user input
function loadOrders(whereSql, params) {
    const orders = db.prepare(`
        SELECT o.order_id AS id, o.status, o.total_cents, o.created_at, u.email
        FROM orders o JOIN users u ON u.user_id = o.user_id
        ${whereSql}
        ORDER BY o.order_id DESC
        LIMIT 200
    `).all(...params);

    const itemsFor = db.prepare(`
        SELECT product_name AS name, size, quantity, unit_price_cents
        FROM order_items WHERE order_id = ?
    `);
    for (const order of orders) {
        order.items = itemsFor.all(order.id);
    }
    return orders;
}

app.get("/api/orders", security.requireUser, function (req, res) {
    res.json(loadOrders("WHERE o.user_id = ?", [req.user.id]));
});

// ----- Admin -----

app.get("/api/admin/orders", security.requireAdmin, function (req, res) {
    res.json(loadOrders("", []));
});

app.put("/api/admin/orders/:id", security.requireAdmin, function (req, res) {
    const id = parseId(req.params.id);
    const status = req.body?.status;
    if (id === null || !ORDER_STATUSES.includes(status)) {
        return res.status(400).json({ error: "Unknown order or status." });
    }
    const info = db.prepare("UPDATE orders SET status = ? WHERE order_id = ?").run(status, id);
    if (info.changes === 0) {
        return res.status(404).json({ error: "Order not found." });
    }
    res.json({ ok: true });
});

app.post("/api/admin/products", security.requireAdmin, function (req, res) {
    const result = readProduct(req.body);
    if (result.error) {
        return res.status(400).json({ error: result.error });
    }
    const p = result.product;
    const info = db.prepare(`
        INSERT INTO products (name, description, details, price_cents, image_path, gallery, sizes, sold_out_sizes, in_stock)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(p.name, p.description, p.details, p.price_cents, p.image_path, p.gallery, p.sizes, p.sold_out_sizes, p.in_stock);
    const row = db.prepare("SELECT * FROM products WHERE product_id = ?").get(info.lastInsertRowid);
    res.status(201).json(publicProduct(row));
});

app.put("/api/admin/products/:id", security.requireAdmin, function (req, res) {
    const id = parseId(req.params.id);
    const result = readProduct(req.body);
    if (id === null) {
        return res.status(404).json({ error: "Product not found." });
    }
    if (result.error) {
        return res.status(400).json({ error: result.error });
    }
    const p = result.product;
    const info = db.prepare(`
        UPDATE products SET name = ?, description = ?, details = ?, price_cents = ?, image_path = ?,
            gallery = ?, sizes = ?, sold_out_sizes = ?, in_stock = ?
        WHERE product_id = ?
    `).run(p.name, p.description, p.details, p.price_cents, p.image_path, p.gallery, p.sizes, p.sold_out_sizes, p.in_stock, id);
    if (info.changes === 0) {
        return res.status(404).json({ error: "Product not found." });
    }
    const row = db.prepare("SELECT * FROM products WHERE product_id = ?").get(id);
    res.json(publicProduct(row));
});

app.delete("/api/admin/products/:id", security.requireAdmin, function (req, res) {
    const id = parseId(req.params.id);
    const info = id === null ? { changes: 0 } : db.prepare("DELETE FROM products WHERE product_id = ?").run(id);
    if (info.changes === 0) {
        return res.status(404).json({ error: "Product not found." });
    }
    res.json({ ok: true });
});

// ----- Shows -----

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function publicShow(row) {
    return {
        id: row.show_id,
        date: row.show_date,
        venue: row.venue,
        city: row.city,
        ticket_url: row.ticket_url,
        notes: row.notes
    };
}

// Checks the admin's show form. Returns { show } or { error }.
function readShow(body) {
    const date = typeof body?.date === "string" ? body.date.trim() : "";
    const venue = typeof body?.venue === "string" ? body.venue.trim() : "";
    const city = typeof body?.city === "string" ? body.city.trim() : "";
    const ticketUrl = typeof body?.ticket_url === "string" ? body.ticket_url.trim() : "";
    const notes = typeof body?.notes === "string" ? body.notes.trim() : "";

    const parsed = new Date(date + "T00:00:00Z");
    if (!DATE_PATTERN.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        return { error: "Please pick a valid date." };
    }
    if (venue.length < 1 || venue.length > 100) {
        return { error: "Venue must be 1 to 100 characters." };
    }
    if (city.length < 1 || city.length > 100) {
        return { error: "City must be 1 to 100 characters." };
    }
    if (notes.length > 200) {
        return { error: "Notes must be 200 characters or fewer." };
    }
    // Ticket links must be normal web links (blocks "javascript:" and other tricks)
    if (ticketUrl) {
        let url;
        try {
            url = new URL(ticketUrl);
        } catch (error) {
            url = null;
        }
        if (!url || (url.protocol !== "https:" && url.protocol !== "http:") || ticketUrl.length > 500) {
            return { error: "Ticket link must be a full web address starting with https://" };
        }
    }
    return { show: { date, venue, city, ticket_url: ticketUrl, notes } };
}

// Today's date where the server is, as YYYY-MM-DD
function today() {
    return new Date().toLocaleDateString("en-CA");
}

// Public: only shows from today on, soonest first
app.get("/api/shows", function (req, res) {
    const rows = db.prepare("SELECT * FROM shows WHERE show_date >= ? ORDER BY show_date, show_id").all(today());
    res.json(rows.map(publicShow));
});

// Admin: every show, newest first
app.get("/api/admin/shows", security.requireAdmin, function (req, res) {
    const rows = db.prepare("SELECT * FROM shows ORDER BY show_date DESC, show_id DESC LIMIT 500").all();
    res.json(rows.map(publicShow));
});

app.post("/api/admin/shows", security.requireAdmin, function (req, res) {
    const result = readShow(req.body);
    if (result.error) {
        return res.status(400).json({ error: result.error });
    }
    const s = result.show;
    const info = db.prepare("INSERT INTO shows (show_date, venue, city, ticket_url, notes) VALUES (?, ?, ?, ?, ?)")
        .run(s.date, s.venue, s.city, s.ticket_url, s.notes);
    res.status(201).json(publicShow(db.prepare("SELECT * FROM shows WHERE show_id = ?").get(info.lastInsertRowid)));
});

app.put("/api/admin/shows/:id", security.requireAdmin, function (req, res) {
    const id = parseId(req.params.id);
    const result = readShow(req.body);
    if (id === null) {
        return res.status(404).json({ error: "Show not found." });
    }
    if (result.error) {
        return res.status(400).json({ error: result.error });
    }
    const s = result.show;
    const info = db.prepare("UPDATE shows SET show_date = ?, venue = ?, city = ?, ticket_url = ?, notes = ? WHERE show_id = ?")
        .run(s.date, s.venue, s.city, s.ticket_url, s.notes, id);
    if (info.changes === 0) {
        return res.status(404).json({ error: "Show not found." });
    }
    res.json(publicShow(db.prepare("SELECT * FROM shows WHERE show_id = ?").get(id)));
});

app.delete("/api/admin/shows/:id", security.requireAdmin, function (req, res) {
    const id = parseId(req.params.id);
    const info = id === null ? { changes: 0 } : db.prepare("DELETE FROM shows WHERE show_id = ?").run(id);
    if (info.changes === 0) {
        return res.status(404).json({ error: "Show not found." });
    }
    res.json({ ok: true });
});

// ----- Errors -----

app.use("/api", function (req, res) {
    res.status(404).json({ error: "Not found." });
});

app.use(function (req, res) {
    res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
});

// Never send stack traces or database errors to the browser
app.use(function (err, req, res, next) {
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({ error: "Request is too large." });
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong on our end. Please try again." });
});

app.listen(PORT, function () {
    console.log("Adore After Dark store running at http://localhost:" + PORT);
});
