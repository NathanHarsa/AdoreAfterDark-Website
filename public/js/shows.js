// Shows page: upcoming dates, or "coming soon" when there aren't any yet
const showsList = document.querySelector("#shows-list");
const showsSoon = document.querySelector("#shows-soon");

function showRow(show) {
    // Dates are stored as YYYY-MM-DD; build them at noon so time zones can't shift the day
    const date = new Date(show.date + "T12:00:00");
    const dateBox = el("div", { className: "show-date" },
        el("span", { className: "show-month", textContent: date.toLocaleDateString(undefined, { month: "short" }) }),
        el("span", { className: "show-day", textContent: date.getDate() }),
        el("span", { className: "show-weekday", textContent: date.toLocaleDateString(undefined, { weekday: "short" }) }));

    const info = el("div", { className: "show-info" },
        el("h3", { textContent: show.venue }),
        el("p", { className: "muted", textContent: show.city }),
        show.notes ? el("p", { className: "show-notes", textContent: show.notes }) : null);

    const tickets = show.ticket_url
        ? el("a", { className: "btn small", href: show.ticket_url, target: "_blank", rel: "noopener noreferrer", textContent: "Tickets" })
        : el("span", { className: "muted show-tba", textContent: "Tickets soon" });

    return el("article", { className: "show" }, dateBox, info, tickets);
}

async function loadShows() {
    try {
        const shows = await api("GET", "/api/shows");
        if (shows.length === 0) {
            showsSoon.hidden = false;
            return;
        }
        showsList.replaceChildren(...shows.map(showRow));
        showsList.hidden = false;
    } catch (error) {
        showsSoon.hidden = false;
    }
}

loadShows();
