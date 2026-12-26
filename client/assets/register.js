document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        await api('POST', '/auth/register', {
            username: document.getElementById('username').value,
            email: document.getElementById('email').value,
            password: document.getElementById('password').value,
        });
        window.location.href = 'login.html?registered';
    } catch (err) {
        showMessage(err.message, true);
    }
});
