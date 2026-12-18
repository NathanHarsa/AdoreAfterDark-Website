// Sign in + sign up pages
const formAlert = document.querySelector("#form-alert");

// Keep ?next= when switching between sign in and sign up
const switchLink = document.querySelector("#switch-link");
if (switchLink && location.search) {
    switchLink.href += "?next=" + encodeURIComponent(safeNext("/account"));
}

// Already signed in? Skip the form.
getMe().then((user) => {
    if (user) location.replace(safeNext("/account"));
});

function hookUpForm(form, url, check) {
    if (!form) return;
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        showAlert(formAlert, "");

        const email = form.querySelector("#email").value.trim();
        const password = form.querySelector("#password").value;
        const problem = check ? check(email, password) : (!email || !password ? "Please enter your email and password." : "");
        if (problem) {
            showAlert(formAlert, problem);
            return;
        }

        const button = form.querySelector("button[type=submit]");
        button.disabled = true;
        try {
            await api("POST", url, { email, password });
            location.href = safeNext("/account");
        } catch (error) {
            showAlert(formAlert, error.message);
            button.disabled = false;
        }
    });
}

hookUpForm(document.querySelector("#sign-in-form"), "/api/login");

hookUpForm(document.querySelector("#sign-up-form"), "/api/signup", (email, password) => {
    const problems = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("Please enter a valid email address.");
    if (password.length < 8) problems.push("Password must be at least 8 characters.");
    if (password !== document.querySelector("#confirm-password").value) problems.push("Passwords don't match.");
    return problems.join("\n");
});
