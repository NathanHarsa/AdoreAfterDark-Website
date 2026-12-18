// Home page: product grid. Each card links to its product page.
const grid = document.querySelector("#product-grid");
const shopStatus = document.querySelector("#shop-status");

function productCard(product) {
    const href = "/product?id=" + product.id;

    const imageLink = el("a", { className: "card-img", href, ariaLabel: product.name },
        el("img", { src: product.image_path, alt: product.name, loading: "lazy", width: 800, height: 800 }),
        product.in_stock ? null : el("span", { className: "badge", textContent: "Sold out" }));

    const picker = sizePicker(product);
    const button = el("button", {
        type: "button",
        className: "btn block",
        textContent: product.in_stock ? "Add to cart" : "Sold out",
        disabled: !product.in_stock
    });
    button.addEventListener("click", () => addToCart(product, picker));

    const body = el("div", { className: "card-body" },
        el("div", { className: "card-title" },
            el("h3", {}, el("a", { href, textContent: product.name })),
            el("span", { className: "price", textContent: formatPrice(product.price_cents) })),
        el("p", { className: "desc", textContent: product.description }),
        picker,
        button
    );

    return el("article", { className: product.in_stock ? "card" : "card sold-out" }, imageLink, body);
}

async function loadProducts() {
    try {
        const products = await api("GET", "/api/products");
        if (products.length === 0) {
            shopStatus.textContent = "New merch coming soon.";
            return;
        }
        grid.replaceChildren(...products.map(productCard));
        shopStatus.hidden = true;
    } catch (error) {
        shopStatus.textContent = "Couldn't load the merch. Please refresh the page.";
    }
}

loadProducts();
