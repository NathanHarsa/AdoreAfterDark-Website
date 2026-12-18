// Gives an existing account admin access (so it can edit products and see orders).
// Usage: npm run make-admin -- you@example.com
const db = require("../db");

const email = String(process.argv[2] || "").trim().toLowerCase();
if (!email) {
    console.log("Usage: npm run make-admin -- you@example.com");
    process.exit(1);
}

const info = db.prepare("UPDATE users SET is_admin = 1 WHERE email = ?").run(email);
if (info.changes === 0) {
    console.log("No account found for " + email + ". Sign up on the site first, then run this again.");
    process.exit(1);
}
console.log(email + " is now an admin.");
