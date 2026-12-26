// Google sign-in returns to this page with an active Clerk session.
async function startGoogle() {
    const clerk = await loadClerk();
    if (!clerk) return;
    if (clerk.user) {
        localStorage.setItem('signInWith', 'google');
        try {
            await api('GET', '/auth/me');
            window.location.href = 'index.html';
            return;
        } catch (err) {
            showMessage(err.message, true);
            localStorage.removeItem('signInWith');
            await clerk.signOut({ redirectUrl: window.location.href });
        }
    }
    document.getElementById('googleSignIn').hidden = false;
    clerk.mountSignIn(document.getElementById('clerk-signin'), {
        forceRedirectUrl: '/login.html',
        signUpForceRedirectUrl: '/login.html',
        appearance: { variables: { colorPrimary: '#4f46e5' } },
    });
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const { token } = await api('POST', '/auth/login', {
            email: document.getElementById('email').value,
            password: document.getElementById('password').value,
        });
        localStorage.clear();
        localStorage.setItem('token', token);
        window.location.href = 'index.html';
    } catch (err) {
        showMessage(err.message, true);
    }
});

if (new URLSearchParams(window.location.search).has('registered')) showMessage('Account created. You can log in now.');
startGoogle();
