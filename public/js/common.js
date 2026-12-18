// Shared helpers used on every page.
// Note: all text from the server is put on the page with textContent (never innerHTML),
// so a product name or email can't inject HTML/scripts.

// ----- API -----
async function api(method, url, body) {
    const options = { method, headers: {} };
    if (method !== "GET") {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body || {});
    }
    const response = await fetch(url, options);
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const error = new Error((data && data.error) || "Something went wrong (" + response.status + ").");
        error.status = response.status;
        throw error;
    }
    return data;
}

let mePromise = null;
function getMe() {
    if (!mePromise) {
        mePromise = api("GET", "/api/me").then((d) => d.user).catch(() => null);
    }
    return mePromise;
}

function formatPrice(cents) {
    return "$" + (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

// Small helper for building elements: el("p", { className: "x" }, "text", childEl)
function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const child of children) {
        if (child !== null && child !== undefined) {
            node.append(child);
        }
    }
    return node;
}

// Only allow redirects to pages on this site (stops "?next=https://evil.com")
function safeNext(fallback) {
    const next = new URLSearchParams(location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

// ----- Cart (kept in this browser; the server re-checks everything at checkout) -----
const Cart = {
    KEY: "aad_cart",
    read() {
        try {
            const lines = JSON.parse(localStorage.getItem(this.KEY));
            return Array.isArray(lines) ? lines.filter((l) => l && Number.isInteger(l.id) && typeof l.size === "string" && Number.isInteger(l.quantity) && l.quantity > 0) : [];
        } catch (error) {
            return [];
        }
    },
    write(lines) {
        localStorage.setItem(this.KEY, JSON.stringify(lines));
        updateCartCount();
    },
    add(id, size) {
        const lines = this.read();
        const line = lines.find((l) => l.id === id && l.size === size);
        if (line) {
            line.quantity = Math.min(10, line.quantity + 1);
        } else {
            lines.push({ id, size, quantity: 1 });
        }
        this.write(lines);
    },
    setQuantity(id, size, quantity) {
        let lines = this.read();
        if (quantity <= 0) {
            lines = lines.filter((l) => !(l.id === id && l.size === size));
        } else {
            const line = lines.find((l) => l.id === id && l.size === size);
            if (line) line.quantity = Math.min(10, quantity);
        }
        this.write(lines);
    },
    clear() {
        this.write([]);
    },
    count() {
        return this.read().reduce((sum, l) => sum + l.quantity, 0);
    }
};

// ----- Size picker + add to cart (shop cards and product page) -----

// Radio buttons styled as pills. Nothing is picked at first so people choose on purpose.
function sizePicker(product) {
    if (product.sizes.length === 0) {
        return el("p", { className: "one-size", textContent: "One size" });
    }
    const picker = el("fieldset", { className: "sizes" }, el("legend", { textContent: "Size" }));
    for (const size of product.sizes) {
        const id = "size-" + product.id + "-" + size;
        picker.append(
            el("input", { type: "radio", name: "size-" + product.id, value: size, id, disabled: !product.in_stock }),
            el("label", { htmlFor: id, textContent: size })
        );
    }
    return picker;
}

function addToCart(product, picker) {
    let size = "";
    if (product.sizes.length > 0) {
        const picked = picker.querySelector("input:checked");
        if (!picked) {
            toast("Pick a size first");
            picker.querySelector("input").focus();
            return;
        }
        size = picked.value;
    }
    Cart.add(product.id, size);
    toast(product.name + (size ? " (" + size + ")" : "") + " added", "View cart", "/cart");
}

// ----- Header -----
function updateCartCount() {
    const badge = document.querySelector(".cart-count");
    if (!badge) return;
    const count = Cart.count();
    badge.textContent = count;
    badge.hidden = count === 0;
}

async function updateAccountLink() {
    const link = document.querySelector("#nav-account");
    if (!link) return;
    const user = await getMe();
    if (user) {
        link.textContent = "Account";
        link.href = "/account";
    }
    if (user && user.is_admin) {
        const admin = el("a", { href: "/admin", textContent: "Admin" });
        link.before(admin);
    }
}

let toastTimer = null;
function toast(message, linkText, linkHref) {
    let box = document.querySelector(".toast");
    if (!box) {
        box = el("div", { className: "toast", role: "status" });
        document.body.append(box);
    }
    box.replaceChildren(message);
    if (linkText) {
        box.append(el("a", { href: linkHref, textContent: linkText }));
    }
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove("show"), 2800);
}

function showAlert(box, message, ok) {
    box.textContent = message;
    box.classList.toggle("ok", Boolean(ok));
    box.hidden = !message;
}

// Keep the cart badge in sync across tabs
window.addEventListener("storage", (event) => {
    if (event.key === Cart.KEY) updateCartCount();
});

updateCartCount();
updateAccountLink();
const year = document.querySelector("#year");
if (year) year.textContent = new Date().getFullYear();
