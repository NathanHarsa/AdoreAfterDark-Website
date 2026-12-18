// Home page: product grid
const grid = document.querySelector("#product-grid");
const shopStatus = document.querySelector("#shop-status");

function productCard(product) {
    const image = el("img", { src: product.image_path, alt: product.name, loading: "lazy", width: 800, height: 800 });
    const imageBox = el("div", { className: "card-img" }, image,
        product.in_stock ? null : el("span", { className: "badge", textContent: "Sold Out" }));

    // Size picker: radio buttons, nothing picked yet so people choose on purpose
    let sizePicker;
    if (product.sizes.length > 0) {
        sizePicker = el("fieldset", { className: "sizes" }, el("legend", { textContent: "Size" }));
        for (const size of product.sizes) {
            const id = "size-" + product.id + "-" + size;
            sizePicker.append(
                el("input", { type: "radio", name: "size-" + product.id, value: size, id, disabled: !product.in_stock }),
                el("label", { htmlFor: id, textContent: size })
            );
        }
    } else {
        sizePicker = el("p", { className: "one-size", textContent: "One size" });
    }

    const button = el("button", {
        type: "button",
        className: "btn block",
        textContent: product.in_stock ? "Add to Cart" : "Sold Out",
        disabled: !product.in_stock
    });

    button.addEventListener("click", () => {
        let size = "";
        if (product.sizes.length > 0) {
            const picked = sizePicker.querySelector("input:checked");
            if (!picked) {
                toast("Pick a size first");
                sizePicker.querySelector("input").focus();
                return;
            }
            size = picked.value;
        }
        Cart.add(product.id, size);
        toast(product.name + (size ? " (" + size + ")" : "") + " added", "View cart", "/cart");
    });

    const body = el("div", { className: "card-body" },
        el("div", { className: "card-title" },
            el("h3", { textContent: product.name }),
            el("span", { className: "price", textContent: formatPrice(product.price_cents) })),
        el("p", { className: "desc", textContent: product.description }),
        sizePicker,
        button
    );

    return el("article", { className: "card" }, imageBox, body);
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
