# Adore After Dark — Merch Store

The official merch store for Adore After Dark: shirts, hoodies, and beanies.

Built with Node.js, Express, and SQLite (`better-sqlite3`). No frameworks on the front end — plain HTML, CSS, and JavaScript.

## Run it locally

```bash
npm install
npm start
```

Then open http://localhost:3000. The database is created automatically in `data/store.db` the first time the server starts, stocked with the launch merch (tee, hoodie, beanie).

Use `npm run dev` instead to auto-restart the server when you edit a file.

## Make yourself an admin

1. Create an account on the site (Sign In → Create an account).
2. Run:

   ```bash
   npm run make-admin -- you@example.com
   ```

3. Refresh the site. An **Admin** link appears in the header, where you can add/edit products, change prices, mark items sold out, and update order statuses.

### Adding product photos

Drop the image into `public/img/products/` (for example `public/img/products/tour-tee.jpg`), then enter `/img/products/tour-tee.jpg` as the image path in the admin page. The images in there now are placeholder mockups.

## How ordering works right now

Payments aren't hooked up yet. The cart lives in the shopper's browser; when they check out (signed in), the server re-checks every product, size, and price against the database and saves the order as **Awaiting payment**. You'll see it on the Admin page with the customer's email.

When it's time to take payments, Stripe Checkout is the simplest fit: the server creates a checkout session from the saved order, and Stripe handles card details so they never touch this server.

## Security

- **Passwords** are hashed with scrypt and a random salt per user (Node's built-in `crypto`). Plain passwords are never stored or logged.
- **SQL injection**: every query uses prepared statements with `?` placeholders. User input is never pasted into SQL text.
- **Sessions**: random 256-bit tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). Only a SHA-256 hash of the token is stored in the database. Sessions last 7 days and are replaced on every login.
- **Admin routes** check the admin flag on the server for every request.
- **CSRF**: data-changing API calls must be JSON and come from the same site.
- **XSS**: pages only insert server data with `textContent`, and a strict Content-Security-Policy blocks inline and third-party scripts.
- **Brute force**: sign-in and sign-up are rate-limited per IP. Logins for unknown emails take the same time and return the same message as a wrong password.
- **Prices** are always taken from the database at checkout. Editing the cart in the browser can't change what an order costs.
- The database file (`data/`) is in `.gitignore` so customer accounts are never committed.

## Link previews

When a link to the site is shared (texts, Instagram DMs, Discord, Facebook, X), it shows a preview card with the logo (`public/img/share.png`). Links to a merch item show that item's photo, name and description instead. The tags are added by `pages.js` as each page is sent.

After the site is online, you can check a preview with Facebook's Sharing Debugger or by texting yourself a link.

## Deploying

Set these environment variables on your host:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` (turns on Secure cookies and HSTS) |
| `PORT` | Usually set by the host |
| `TRUST_PROXY` | `1` if the host puts a proxy in front of the app (Render, Railway, Fly, Heroku do) |
| `DATA_DIR` | A folder on a persistent disk, so the database survives redeploys |
| `SITE_URL` | The site's address, like `https://adoreafterdark.com`. Used for link previews when the site is shared. |

The site must be served over HTTPS in production.
