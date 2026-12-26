// Shared by every page: sign-in, requests to the server and small page helpers.

// Creates an element. Text is always added as text, never as HTML, so names cannot run code.
function el(tag, properties = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(properties)) {
        if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
        else element.setAttribute(name, value);
    }
    element.append(...children.filter((child) => child !== null));
    return element;
}

const icon = (name) => el('i', { class: `bi bi-${name}`, 'aria-hidden': 'true' });

function showMessage(text, isError = false) {
    document.querySelector('.app-message')?.remove();
    const message = el('div', { class: `app-message ${isError ? 'app-message-error' : ''}`, role: isError ? 'alert' : 'status' }, text);
    document.body.append(message);
    setTimeout(() => message.remove(), 5000);
}

let clerkLoading;

// Loads Google sign-in. Gives null when the server has it switched off or it cannot be reached.
function loadClerk() {
    clerkLoading ??= (async () => {
        const { clerkPublishableKey: key } = await (await fetch('/api/config')).json();
        if (!key) return null;
        const domain = atob(key.split('_')[2]).replace(/\$$/, '');
        await new Promise((resolve, reject) => {
            document.head.append(el('script', {
                src: `https://${domain}/npm/@clerk/clerk-js@5/dist/clerk.browser.js`,
                crossorigin: 'anonymous',
                'data-clerk-publishable-key': key,
                onload: resolve,
                onerror: () => reject(new Error('Google sign-in could not be loaded')),
            }));
        });
        await window.Clerk.load();
        return window.Clerk;
    })().catch((err) => {
        console.error(err);
        return null;
    });
    return clerkLoading;
}

// Google tokens last about a minute, so a fresh one is requested whenever it is needed.
async function currentToken() {
    if (localStorage.getItem('signInWith') === 'google') {
        const clerk = await loadClerk();
        return (await clerk?.session?.getToken()) ?? null;
    }
    return localStorage.getItem('token');
}

async function api(method, path, body) {
    const token = await currentToken();
    let res;
    try {
        res = await fetch(`/api${path}`, {
            method,
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
            body: body && JSON.stringify(body),
        });
    } catch {
        throw new Error('The server cannot be reached');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.message || 'Something went wrong'), { status: res.status });
    return data;
}

// Runs an action started by the user and shows what went wrong, if anything.
async function attempt(action) {
    try {
        await action();
    } catch (err) {
        if (err.status === 401) window.location.href = 'login.html';
        else showMessage(err.message, true);
    }
}

// Repeats a refresh. A lost connection is shown once, not every few seconds.
function repeat(action, milliseconds) {
    let failing = false;
    const run = async () => {
        try {
            await action();
            failing = false;
        } catch (err) {
            if (err.status === 401) window.location.href = 'login.html';
            else if (!failing) showMessage(err.message, true);
            failing = true;
        }
        setTimeout(run, milliseconds);
    };
    return run();
}

async function logOut() {
    if (localStorage.getItem('signInWith') === 'google') await (await loadClerk())?.signOut();
    localStorage.clear();
    window.location.href = 'login.html';
}

document.getElementById('navLogoutBtn')?.addEventListener('click', () => attempt(logOut));
