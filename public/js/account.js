// Account page: email, order history, sign out
const ordersBox = document.querySelector("#orders");

const STATUS_LABELS = {
    pending_payment: "Awaiting payment",
    paid: "Paid",
    shipped: "Shipped",
    cancelled: "Cancelled"
};

function orderCard(order) {
    const date = new Date(order.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    const items = el("ul");
    for (const item of order.items) {
        items.append(el("li", {
            textContent: item.quantity + " × " + item.name + (item.size ? " (" + item.size + ")" : "") +
                " — " + formatPrice(item.unit_price_cents * item.quantity)
        }));
    }
    return el("div", { className: "order" },
        el("div", { className: "order-head" },
            el("strong", { textContent: "Order #" + order.id + " · " + date }),
            el("span", { className: "status " + order.status, textContent: STATUS_LABELS[order.status] || order.status })),
        items,
        el("p", { className: "flush", textContent: "Total: " + formatPrice(order.total_cents) }));
}

async function loadAccount() {
    const user = await getMe();
    if (!user) {
        location.replace("/sign-in?next=/account");
        return;
    }
    document.querySelector("#account-email").textContent = user.email;

    const placed = new URLSearchParams(location.search).get("order");
    if (placed && /^\d+$/.test(placed)) {
        showAlert(document.querySelector("#account-alert"),
            "Thanks! Order #" + placed + " is in. We'll email you at " + user.email + " to finish payment and shipping.", true);
    }

    try {
        const orders = await api("GET", "/api/orders");
        if (orders.length === 0) {
            ordersBox.replaceChildren(el("p", { className: "muted", textContent: "No orders yet. " },
                el("a", { href: "/", textContent: "Go get some merch." })));
        } else {
            ordersBox.replaceChildren(...orders.map(orderCard));
        }
    } catch (error) {
        ordersBox.replaceChildren(el("p", { className: "alert", textContent: error.message }));
    }
}

document.querySelector("#sign-out").addEventListener("click", async () => {
    await api("POST", "/api/logout").catch(() => {});
    location.href = "/";
});

loadAccount();
