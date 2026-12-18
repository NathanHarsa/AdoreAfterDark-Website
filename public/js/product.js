// Product page: photo gallery + full description
const productRoot = document.querySelector("#product-root");

function notFound() {
    productRoot.replaceChildren(el("div", { className: "empty" },
        el("p", { textContent: "That item isn't available." }),
        el("a", { className: "btn", href: "/", textContent: "Back to the shop" })));
}

// Turns the details text into paragraphs, with "- " lines as a bullet list
function detailsBlock(text) {
    const box = el("div", { className: "details" });
    for (const chunk of text.split(/\n\s*\n/)) {
        const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length === 0) continue;
        if (lines.every((l) => l.startsWith("- "))) {
            box.append(el("ul", {}, ...lines.map((l) => el("li", { textContent: l.slice(2) }))));
        } else {
            box.append(el("p", { textContent: lines.join(" ") }));
        }
    }
    return box;
}

// Swipeable gallery: scroll-snapping track, arrows, and thumbnails
function gallery(product) {
    const images = [product.image_path, ...product.gallery];
    const track = el("div", { className: "gallery-track", tabIndex: 0, ariaLabel: product.name + " photos" });
    images.forEach((src, i) => {
        track.append(el("img", {
            src, width: 800, height: 800,
            alt: product.name + " photo " + (i + 1) + " of " + images.length,
            loading: i === 0 ? "eager" : "lazy"
        }));
    });

    const main = el("div", { className: "gallery-main" }, track);
    if (!product.in_stock) main.append(el("span", { className: "badge", textContent: "Sold out" }));

    const goTo = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
    const current = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));

    if (images.length < 2) {
        return el("div", { className: "gallery" }, main);
    }

    const prev = el("button", { type: "button", className: "gallery-arrow prev", ariaLabel: "Previous photo", textContent: "‹" });
    const next = el("button", { type: "button", className: "gallery-arrow next", ariaLabel: "Next photo", textContent: "›" });
    prev.addEventListener("click", () => goTo((current() - 1 + images.length) % images.length));
    next.addEventListener("click", () => goTo((current() + 1) % images.length));
    main.append(prev, next);

    track.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft") prev.click();
        if (event.key === "ArrowRight") next.click();
    });

    const thumbs = el("div", { className: "thumbs" });
    images.forEach((src, i) => {
        const thumb = el("button", { type: "button", ariaLabel: "Show photo " + (i + 1) },
            el("img", { src, alt: "", width: 80, height: 80, loading: "lazy" }));
        thumb.addEventListener("click", () => goTo(i));
        thumbs.append(thumb);
    });

    const markActive = () => {
        const i = current();
        [...thumbs.children].forEach((t, n) => t.classList.toggle("active", n === i));
    };
    track.addEventListener("scroll", () => requestAnimationFrame(markActive), { passive: true });
    markActive();

    return el("div", { className: "gallery" }, main, thumbs);
}

function render(product) {
    document.title = product.name + " | Adore After Dark";

    const picker = sizePicker(product);
    const button = el("button", {
        type: "button",
        className: "btn block",
        textContent: product.in_stock ? "Add to cart" : "Sold out",
        disabled: !product.in_stock
    });
    button.addEventListener("click", () => addToCart(product, picker));

    const info = el("div", { className: "product-info" },
        el("h1", { textContent: product.name }),
        el("p", { className: "product-price", textContent: formatPrice(product.price_cents) }),
        el("p", { className: "lede", textContent: product.description }),
        picker,
        button,
        product.details ? detailsBlock(product.details) : null
    );

    productRoot.replaceChildren(el("div", { className: product.in_stock ? "product-layout" : "product-layout sold-out" }, gallery(product), info));
}

async function loadProduct() {
    const id = new URLSearchParams(location.search).get("id");
    if (!id || !/^\d+$/.test(id)) return notFound();
    try {
        render(await api("GET", "/api/products/" + id));
    } catch (error) {
        if (error.status === 404) return notFound();
        productRoot.replaceChildren(el("p", { className: "alert", textContent: "Couldn't load this item. Please refresh the page." }));
    }
}

loadProduct();
