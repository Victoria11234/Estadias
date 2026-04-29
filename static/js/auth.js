const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const messageBox = document.getElementById('auth-message');

function setMessage(message, isSuccess = false) {
    if (!messageBox) return;
    messageBox.textContent = message || '';
    messageBox.classList.toggle('ok', Boolean(isSuccess));
}

async function sendJson(url, payload) {
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });

    const rawBody = await response.text();
    let result;
    try {
        result = rawBody ? JSON.parse(rawBody) : { ok: false, message: 'Respuesta vacia del servidor' };
    } catch (_) {
        result = { ok: false, message: rawBody || 'Respuesta no valida del servidor' };
    }
    return { response, result };
}

if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        setMessage('');

        const email = document.getElementById('login-email')?.value.trim();
        const password = document.getElementById('login-password')?.value || '';

        if (!email || !password) {
            setMessage('Correo y contrasena son obligatorios');
            return;
        }

        const { response, result } = await sendJson('/api/auth/login', { email, password });
        if (!response.ok || !result.ok) {
            setMessage(result.message || 'No fue posible iniciar sesion');
            return;
        }

        setMessage('Acceso concedido, redirigiendo...', true);
        window.location.href = '/';
    });
}

if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        setMessage('');

        const name = document.getElementById('register-name')?.value.trim();
        const email = document.getElementById('register-email')?.value.trim();
        const password = document.getElementById('register-password')?.value || '';

        if (!name || !email || !password) {
            setMessage('Nombre, correo y contrasena son obligatorios');
            return;
        }

        const { response, result } = await sendJson('/api/auth/register', { name, email, password });
        if (!response.ok || !result.ok) {
            setMessage(result.message || 'No fue posible crear la cuenta');
            return;
        }

        setMessage('Cuenta creada, redirigiendo...', true);
        window.location.href = '/';
    });
}
