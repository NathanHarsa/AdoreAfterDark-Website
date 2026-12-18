// Serves the HTML pages with link-preview tags (Open Graph + Twitter cards) filled in,
// so a link shared in a text, Instagram DM, Discord, Facebook, etc. shows the logo,
// or the item's photo and name for a merch link.
const fs = require("fs");
const path = require("path");
const db = require("./db");

const PUBLIC_DIR = path.join(__dirname, "public");

// The site's public address, e.g. https://adoreafterdark.com (set this once it's online).
// Without it, the address the visitor used is filled in, which is fine for local testing.
const SITE_URL = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
if (SITE_URL && !/^https?:\/\/[^/\s?#]+$/.test(SITE_URL)) {
    throw new Error("SITE_URL must look like https://adoreafterdark.com (no path after the domain).");
}

// Only these files can ever be served by this code
const PAGES = new Set(fs.readdirSync(PUBLIC_DIR).filter((f) => f.endsWith(".html")));

const CACHE = process.env.NODE_ENV === "production";
const cache = new Map();

function load(file) {
    if (CACHE && cache.has(file)) {
        return cache.get(file);
    }
    const html = fs.readFileSync(path.join(PUBLIC_DIR, file), "utf8");
    if (CACHE) {
        cache.set(file, html);
    }
    return html;
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function baseUrl(req) {
    return SITE_URL || req.protocol + "://" + req.get("host");
}

// "/" -> index.html, "/cart" or "/cart.html" -> cart.html, anything else -> null
function fileFor(urlPath) {
    if (urlPath === "/") {
        return "index.html";
    }
    const name = urlPath.slice(1).replace(/\.html$/, "");
    if (!/^[a-z0-9-]+$/.test(name) || name === "404") {
        return null;
    }
    return PAGES.has(name + ".html") ? name + ".html" : null;
}

function render(req, file) {
    let html = load(file);
    const base = baseUrl(req);

    // Defaults come from the page's own <title> and description (already HTML-safe in the file)
    let title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "Adore After Dark";
    let description = (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "";
    let pagePath = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
    let image = { url: base + "/img/share.png", width: 1200, height: 630, alt: "Adore After Dark logo" };

    // Merch links preview that item's photo, name and description
    if (file === "product.html") {
        const idText = String(req.query.id);
        const id = /^[1-9][0-9]{0,9}$/.test(idText) ? Number(idText) : null;
        const product = id && db.prepare("SELECT name, description, image_path FROM products WHERE product_id = ?").get(id);
        if (product) {
            title = escapeHtml(product.name + " | Adore After Dark");
            description = escapeHtml(product.description);
            pagePath = "/product?id=" + id;
            image = { url: base + product.image_path, alt: escapeHtml(product.name) };
            html = html
                .replace(/<title>[^<]*<\/title>/, "<title>" + title + "</title>")
                .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + description + '">');
        }
    }

    const url = escapeHtml(base + pagePath);
    const imageUrl = escapeHtml(image.url);
    const tags = [
        '<link rel="canonical" href="' + url + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Adore After Dark">',
        '<meta property="og:title" content="' + title + '">',
        '<meta property="og:description" content="' + description + '">',
        '<meta property="og:url" content="' + url + '">',
        '<meta property="og:image" content="' + imageUrl + '">',
        image.width ? '<meta property="og:image:width" content="' + image.width + '">' : "",
        image.height ? '<meta property="og:image:height" content="' + image.height + '">' : "",
        '<meta property="og:image:alt" content="' + image.alt + '">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="' + title + '">',
        '<meta name="twitter:description" content="' + description + '">',
        '<meta name="twitter:image" content="' + imageUrl + '">'
    ].filter(Boolean).join("\n    ");

    return html.includes("<!--share-->")
        ? html.replace("<!--share-->", tags)
        : html.replace("</head>", "    " + tags + "\n</head>");
}

// Middleware: answers GET/HEAD for pages, lets everything else (CSS, JS, images) pass through
function pageHandler(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return next();
    }
    const file = fileFor(req.path);
    if (!file) {
        return next();
    }
    res.type("html").send(render(req, file));
}

function notFoundPage(req, res) {
    res.status(404).type("html").send(render(req, "404.html"));
}

module.exports = { pageHandler, notFoundPage };
