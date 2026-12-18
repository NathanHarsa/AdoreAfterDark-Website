// Admin page: manage products and orders.
// The server checks admin rights on every request; hiding this page is just for looks.
const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const STATUSES = { pending_payment: "Awaiting payment", paid: "Paid", shipped: "Shipped", cancelled: "Cancelled" };

const form = document.querySelector("#product-form");
const productAlert = document.querySelector("#product-alert");
const sizeBox = document.querySelector("#p-sizes");
let editingId = null;

const soldOutBox = document.querySelector("#p-soldout");
for (const size of SIZES) {
    sizeBox.append(el("label", {}, el("input", { type: "checkbox", value: size }), size));
    soldOutBox.append(el("label", {}, el("input", { type: "checkbox", value: size }), size));
}

function resetForm() {
    editingId = null;
    form.reset();
    document.querySelector("#p-stock").checked = true;
    document.querySelector("#form-title").textContent = "Add a product";
    document.querySelector("#save-btn").textContent = "Add product";
    document.querySelector("#cancel-edit").hidden = true;
    showAlert(productAlert, "");
}

function startEdit(product) {
    editingId = product.id;
    document.querySelector("#p-name").value = product.name;
    document.querySelector("#p-price").value = (product.price_cents / 100).toFixed(2);
    document.querySelector("#p-desc").value = product.description;
    document.querySelector("#p-image").value = product.image_path;
    document.querySelector("#p-details").value = product.details;
    document.querySelector("#p-gallery").value = product.gallery.join("\n");
    document.querySelector("#p-stock").checked = product.in_stock;
    for (const box of sizeBox.querySelectorAll("input")) {
        box.checked = product.sizes.includes(box.value);
    }
    for (const box of soldOutBox.querySelectorAll("input")) {
        box.checked = product.sold_out_sizes.includes(box.value);
    }
    document.querySelector("#form-title").textContent = "Edit " + product.name;
    document.querySelector("#save-btn").textContent = "Save changes";
    document.querySelector("#cancel-edit").hidden = false;
    showAlert(productAlert, "");
    form.scrollIntoView({ behavior: "smooth" });
}

async function loadProducts() {
    const products = await api("GET", "/api/products");
    const rows = products.map((p) => {
        const edit = el("button", { type: "button", className: "btn ghost small", textContent: "Edit" });
        const remove = el("button", { type: "button", className: "btn ghost small", textContent: "Delete" });
        edit.addEventListener("click", () => startEdit(p));
        remove.addEventListener("click", async () => {
            if (!confirm("Delete " + p.name + "? Past orders keep their details.")) return;
            try {
                await api("DELETE", "/api/admin/products/" + p.id);
                loadProducts();
            } catch (error) {
                alert(error.message);
            }
        });
        return el("tr", {},
            el("td", {}, el("img", { src: p.image_path, alt: "" })),
            el("td", {}, el("a", { href: "/product?id=" + p.id, textContent: p.name })),
            el("td", { textContent: formatPrice(p.price_cents) }),
            el("td", {}, ...(p.sizes.length ? p.sizes.map((s, i) => el("span", {
                className: p.sold_out_sizes.includes(s) ? "struck" : "",
                textContent: s + (i < p.sizes.length - 1 ? ", " : "")
            })) : ["One size"])),
            el("td", { textContent: p.in_stock ? "In stock" : "Sold out" }),
            el("td", {}, el("div", { className: "actions" }, edit, remove)));
    });
    document.querySelector("#product-rows").replaceChildren(...rows);
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const price = Number(document.querySelector("#p-price").value);
    const body = {
        name: document.querySelector("#p-name").value,
        description: document.querySelector("#p-desc").value,
        price_cents: Math.round(price * 100),
        details: document.querySelector("#p-details").value,
        image_path: document.querySelector("#p-image").value,
        gallery: document.querySelector("#p-gallery").value.split("\n").map((line) => line.trim()).filter(Boolean),
        sizes: [...sizeBox.querySelectorAll("input:checked")].map((b) => b.value),
        sold_out_sizes: [...soldOutBox.querySelectorAll("input:checked")].map((b) => b.value),
        in_stock: document.querySelector("#p-stock").checked
    };
    try {
        if (editingId) {
            await api("PUT", "/api/admin/products/" + editingId, body);
        } else {
            await api("POST", "/api/admin/products", body);
        }
        resetForm();
        showAlert(productAlert, "Saved.", true);
        loadProducts();
    } catch (error) {
        showAlert(productAlert, error.message);
    }
});

document.querySelector("#cancel-edit").addEventListener("click", resetForm);

async function loadOrders() {
    const orders = await api("GET", "/api/admin/orders");
    document.querySelector("#no-orders").hidden = orders.length > 0;
    const rows = orders.map((o) => {
        const select = el("select", { ariaLabel: "Status for order " + o.id });
        for (const [value, label] of Object.entries(STATUSES)) {
            select.append(el("option", { value, textContent: label, selected: value === o.status }));
        }
        select.addEventListener("change", async () => {
            try {
                await api("PUT", "/api/admin/orders/" + o.id, { status: select.value });
                toast("Order #" + o.id + " updated");
            } catch (error) {
                alert(error.message);
                select.value = o.status;
            }
        });
        const items = o.items.map((i) => i.quantity + "× " + i.name + (i.size ? " (" + i.size + ")" : "")).join(", ");
        return el("tr", {},
            el("td", { textContent: o.id }),
            el("td", { textContent: new Date(o.created_at).toLocaleString() }),
            el("td", { textContent: o.email }),
            el("td", { textContent: items }),
            el("td", { textContent: formatPrice(o.total_cents) }),
            el("td", {}, select));
    });
    document.querySelector("#order-rows").replaceChildren(...rows);
}

// ----- Shows -----
const showForm = document.querySelector("#show-form");
const showFormAlert = document.querySelector("#show-alert");
let editingShowId = null;

function resetShowForm() {
    editingShowId = null;
    showForm.reset();
    document.querySelector("#show-form-title").textContent = "Add a show";
    document.querySelector("#show-save").textContent = "Add show";
    document.querySelector("#show-cancel").hidden = true;
    showFormAlert.hidden = true;
}

function startShowEdit(show) {
    editingShowId = show.id;
    document.querySelector("#s-date").value = show.date;
    document.querySelector("#s-city").value = show.city;
    document.querySelector("#s-venue").value = show.venue;
    document.querySelector("#s-tickets").value = show.ticket_url;
    document.querySelector("#s-notes").value = show.notes;
    document.querySelector("#show-form-title").textContent = "Edit show";
    document.querySelector("#show-save").textContent = "Save changes";
    document.querySelector("#show-cancel").hidden = false;
    showForm.scrollIntoView({ behavior: "smooth" });
}

async function loadShows() {
    const shows = await api("GET", "/api/admin/shows");
    const todayText = new Date().toLocaleDateString("en-CA");
    document.querySelector("#no-shows").hidden = shows.length > 0;
    document.querySelector("#show-rows").replaceChildren(...shows.map((s) => {
        const edit = el("button", { type: "button", className: "btn ghost small", textContent: "Edit" });
        const remove = el("button", { type: "button", className: "btn ghost small", textContent: "Delete" });
        edit.addEventListener("click", () => startShowEdit(s));
        remove.addEventListener("click", async () => {
            if (!confirm("Delete the " + s.date + " show at " + s.venue + "?")) return;
            try {
                await api("DELETE", "/api/admin/shows/" + s.id);
                loadShows();
            } catch (error) {
                alert(error.message);
            }
        });
        return el("tr", { className: s.date < todayText ? "past" : "" },
            el("td", { textContent: s.date + (s.date < todayText ? " (past)" : "") }),
            el("td", { textContent: s.venue }),
            el("td", { textContent: s.city }),
            el("td", { textContent: s.ticket_url ? "Yes" : "" }),
            el("td", {}, el("div", { className: "actions" }, edit, remove)));
    }));
}

showForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = {
        date: document.querySelector("#s-date").value,
        city: document.querySelector("#s-city").value,
        venue: document.querySelector("#s-venue").value,
        ticket_url: document.querySelector("#s-tickets").value,
        notes: document.querySelector("#s-notes").value
    };
    try {
        if (editingShowId) {
            await api("PUT", "/api/admin/shows/" + editingShowId, body);
        } else {
            await api("POST", "/api/admin/shows", body);
        }
        resetShowForm();
        showAlert(showFormAlert, "Saved.", true);
        loadShows();
    } catch (error) {
        showAlert(showFormAlert, error.message);
    }
});

document.querySelector("#show-cancel").addEventListener("click", resetShowForm);

async function start() {
    const user = await getMe();
    if (!user) {
        location.replace("/sign-in?next=/admin");
        return;
    }
    if (!user.is_admin) {
        showAlert(document.querySelector("#admin-denied"), "This account isn't an admin.");
        return;
    }
    document.querySelector("#admin-root").hidden = false;
    loadProducts();
    loadShows();
    loadOrders();
}

start();
