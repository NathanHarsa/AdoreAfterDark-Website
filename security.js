// Passwords, sessions, and request protection.
const crypto = require("crypto");
const { promisify } = require("util");
const db = require("./db");

const scrypt = promisify(crypto.scrypt);

// ----- Passwords -----
// Passwords are hashed with scrypt (a slow, memory-hard algorithm built into Node)
// using a random salt per user. The plain password is never stored or logged.
// Stored format: scrypt$N$r$p$<salt base64>$<hash base64>
const SCRYPT = { N: 16384, r: 8, p: 1 };
const KEY_LENGTH = 64;

async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = await scrypt(password, salt, KEY_LENGTH, SCRYPT);
    return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$");
}

async function verifyPassword(password, stored) {
    const parts = String(stored).split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") {
        return false;
    }
    try {
        const options = { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]) };
        const salt = Buffer.from(parts[4], "base64");
        const expected = Buffer.from(parts[5], "base64");
        const actual = await scrypt(password, salt, expected.length, options);
        // Constant-time compare so response timing doesn't leak anything
        return crypto.timingSafeEqual(actual, expected);
    } catch (error) {
        return false;
    }
}

// Used when a login names an email that doesn't exist, so that case takes
// as long as a wrong password (attackers can't probe which emails have accounts).
let dummyHash = null;
async function burnPasswordCheck(password) {
    if (!dummyHash) {
        dummyHash = await hashPassword("not-a-real-password");
    }
    await verifyPassword(password, dummyHash);
}

// ----- Sessions -----
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const COOKIE_NAME = "aad_session";

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function cookieOptions() {
    return {
        httpOnly: true,                                  // page JavaScript can't read it (stops XSS theft)
        sameSite: "lax",                                 // not sent on cross-site POSTs (stops CSRF)
        secure: process.env.NODE_ENV === "production",   // HTTPS only once deployed
        path: "/"
    };
}

function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
        .run(hashToken(token), userId, Date.now() + SESSION_MS);
    res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: SESSION_MS });
}

function endSession(req, res) {
    const token = req.cookies[COOKIE_NAME];
    if (typeof token === "string") {
        db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    }
    res.clearCookie(COOKIE_NAME, cookieOptions());
}

// Middleware: sets req.user to { id, email, is_admin } or null
function loadUser(req, res, next) {
    req.user = null;
    const token = req.cookies[COOKIE_NAME];
    if (typeof token === "string" && token.length < 200) {
        const row = db.prepare(`
            SELECT u.user_id AS id, u.email, u.is_admin, s.expires_at
            FROM sessions s JOIN users u ON u.user_id = s.user_id
            WHERE s.token_hash = ?
        `).get(hashToken(token));

        if (row && row.expires_at > Date.now()) {
            req.user = { id: row.id, email: row.email, is_admin: row.is_admin === 1 };
        } else if (row) {
            db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
        }
    }
    next();
}

function requireUser(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: "Please sign in first." });
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: "Please sign in first." });
    }
    if (!req.user.is_admin) {
        return res.status(403).json({ error: "Admins only." });
    }
    next();
}

// Clear out expired sessions once an hour
setInterval(function () {
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
}, 60 * 60 * 1000).unref();

// ----- Request protection -----

// Extra CSRF guard: any API request that changes data must be JSON and,
// if the browser says where it came from, must come from this same site.
function sameSiteJsonOnly(req, res, next) {
    if (req.method === "GET" || req.method === "HEAD") {
        return next();
    }
    if (!req.is("application/json")) {
        return res.status(415).json({ error: "Requests must be sent as JSON." });
    }
    const origin = req.get("origin");
    if (origin) {
        let originHost;
        try {
            originHost = new URL(origin).host;
        } catch (error) {
            originHost = null;
        }
        if (originHost !== req.get("host")) {
            return res.status(403).json({ error: "Cross-site request blocked." });
        }
    }
    next();
}

// Simple in-memory rate limit (per IP) for sign-in / sign-up, to slow down
// password guessing. Resets when the server restarts.
function rateLimit({ windowMs, max }) {
    const hits = new Map();
    setInterval(function () {
        const now = Date.now();
        for (const [key, entry] of hits) {
            if (entry.resetAt < now) {
                hits.delete(key);
            }
        }
    }, windowMs).unref();

    return function (req, res, next) {
        const now = Date.now();
        let entry = hits.get(req.ip);
        if (!entry || entry.resetAt < now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(req.ip, entry);
        }
        entry.count++;
        if (entry.count > max) {
            res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
            return res.status(429).json({ error: "Too many attempts. Please wait a few minutes and try again." });
        }
        next();
    };
}

// Security headers on every response
function securityHeaders(req, res, next) {
    res.set({
        "Content-Security-Policy":
            "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
            "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Cross-Origin-Opener-Policy": "same-origin"
    });
    if (process.env.NODE_ENV === "production") {
        res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
}

module.exports = {
    hashPassword,
    verifyPassword,
    burnPasswordCheck,
    startSession,
    endSession,
    loadUser,
    requireUser,
    requireAdmin,
    sameSiteJsonOnly,
    rateLimit,
    securityHeaders
};
