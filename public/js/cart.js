// Cart page
const cartRoot = document.querySelector("#cart-root");
let productsById = new Map();

function emptyCart() {
    cartRoot.replaceChildren(el("div", { className: "empty" },
        el("p", { textContent: "Your cart is empty." }),
        el("a", { className: "btn", href: "/", textContent: "Shop merch" })));
}

function qtyControl(line) {
    const minus = el("button", { type: "button", textContent: "−", ariaLabel: "One less" });
    const plus = el("button", { type: "button", textContent: "+", ariaLabel: "One more", disabled: line.quantity >= 10 });
    minus.addEventListener("click", () => { Cart.setQuantity(line.id, line.size, line.quantity - 1); render(); });
    plus.addEventListener("click", () => { Cart.setQuantity(line.id, line.size, line.quantity + 1); render(); });
    return el("div", { className: "qty" }, minus, el("span", { textContent: line.quantity }), plus);
}

async function render() {
    // Drop anything that's been removed from the store since it was added
    const lines = Cart.read().filter((l) => productsById.has(l.id));
    if (lines.length === 0) {
        Cart.clear();
        return emptyCart();
    }

    let total = 0;
    let hasSoldOut = false;
    const list = el("div", { className: "cart-lines" });

    for (const line of lines) {
        const product = productsById.get(line.id);
        total += product.price_cents * line.quantity;
        const soldOut = !product.in_stock || product.sold_out_sizes.includes(line.size);
        if (soldOut) hasSoldOut = true;

        const remove = el("button", { type: "button", className: "link-btn", textContent: "Remove" });
        remove.addEventListener("click", () => { Cart.setQuantity(line.id, line.size, 0); render(); });

        const meta = [line.size ? "Size " + line.size : "One size", formatPrice(product.price_cents) + " each"];
        if (soldOut) meta.push("Sold out, please remove");

        list.append(el("div", { className: soldOut ? "cart-line sold-out" : "cart-line" },
            el("a", { href: "/product?id=" + product.id },
                el("img", { src: product.image_path, alt: product.name, width: 88, height: 88 })),
            el("div", {},
                el("h3", {}, el("a", { href: "/product?id=" + product.id, textContent: product.name })),
                el("p", { className: "meta", textContent: meta.join(" · ") })),
            el("div", { className: "line-right" },
                el("strong", { textContent: formatPrice(product.price_cents * line.quantity) }),
                qtyControl(line),
                remove)
        ));
    }

    const alertBox = el("p", { className: "alert", role: "alert", hidden: true });
    const checkout = el("button", { type: "button", className: "btn block", textContent: "Check out", disabled: hasSoldOut });
    checkout.addEventListener("click", () => placeOrder(checkout, alertBox));

    const summary = el("aside", { className: "summary" },
        el("h2", { textContent: "Summary" }),
        alertBox,
        el("div", { className: "row" }, el("span", { textContent: "Subtotal" }), el("span", { textContent: formatPrice(total) })),
        el("div", { className: "row muted" }, el("span", { textContent: "Shipping" }), el("span", { textContent: "TBD" })),
        el("div", { className: "row total" }, el("span", { textContent: "Total" }), el("span", { textContent: formatPrice(total) })),
        checkout,
        el("p", { textContent: "Online payment is coming soon. Placing an order reserves your merch and we'll reach out by email to finish payment and shipping." })
    );

    cartRoot.replaceChildren(el("div", { className: "cart-layout" }, list, summary));
}

async function placeOrder(button, alertBox) {
    const user = await getMe();
    if (!user) {
        location.href = "/sign-in?next=/cart";
        return;
    }

    button.disabled = true;
    try {
        const items = Cart.read().map((l) => ({ id: l.id, size: l.size, quantity: l.quantity }));
        const result = await api("POST", "/api/orders", { items });
        Cart.clear();
        location.href = "/account?order=" + result.order_id;
    } catch (error) {
        if (error.status === 401) {
            location.href = "/sign-in?next=/cart";
            return;
        }
        showAlert(alertBox, error.message);
        button.disabled = false;
    }
}

async function loadCart() {
    try {
        const products = await api("GET", "/api/products");
        productsById = new Map(products.map((p) => [p.id, p]));
        render();
    } catch (error) {
        cartRoot.replaceChildren(el("p", { className: "alert", textContent: "Couldn't load your cart. Please refresh the page." }));
    }
}

loadCart();
