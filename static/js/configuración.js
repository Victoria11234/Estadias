const menuButtons = document.querySelectorAll('.config-menu-item');
const panels = document.querySelectorAll('.config-panel');
const messageBox = document.getElementById('config-message');

const profileForm = document.getElementById('profile-form');
const profileNameInput = document.getElementById('profile-name');
const profileEmailInput = document.getElementById('profile-email');

const photoForm = document.getElementById('photo-form');
const photoInput = document.getElementById('profile-photo-input');
const photoPreview = document.getElementById('profile-photo-preview');
const sidebarPhoto = document.getElementById('sidebar-user-photo');

const passwordForm = document.getElementById('password-form');
const currentPasswordInput = document.getElementById('current-password');
const newPasswordInput = document.getElementById('new-password');
const confirmPasswordInput = document.getElementById('confirm-password');

let stagedPhotoDataUrl = '';

function showMessage(text, type = '') {
	if (!messageBox) return;
	messageBox.textContent = text;
	messageBox.classList.remove('error', 'success');
	if (type) {
		messageBox.classList.add(type);
	}
}

function setActivePanel(targetId) {
	menuButtons.forEach((btn) => {
		btn.classList.toggle('active', btn.dataset.target === targetId);
	});

	panels.forEach((panel) => {
		panel.classList.toggle('active', panel.id === targetId);
	});
}

function readFileAsDataUrl(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result || ''));
		reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada'));
		reader.readAsDataURL(file);
	});
}

async function loadUser() {
	try {
		const response = await fetch('/api/auth/me', { cache: 'no-store' });
		const payload = await response.json();

		if (!response.ok || !payload.ok) {
			throw new Error(payload.message || 'No se pudo cargar el usuario');
		}

		const user = payload.user || {};
		profileNameInput.value = user.name || '';
		profileEmailInput.value = user.email || '';

		const photo = user.photo || '/static/user.png';
		photoPreview.src = photo;
		if (sidebarPhoto) {
			sidebarPhoto.src = photo;
		}
	} catch (error) {
		showMessage(error.message, 'error');
	}
}

menuButtons.forEach((button) => {
	button.addEventListener('click', () => {
		setActivePanel(button.dataset.target);
		showMessage('');
	});
});

if (photoInput) {
	photoInput.addEventListener('change', async () => {
		const file = photoInput.files && photoInput.files[0];
		if (!file) {
			stagedPhotoDataUrl = '';
			return;
		}

		if (file.size > 1_500_000) {
			photoInput.value = '';
			stagedPhotoDataUrl = '';
			showMessage('La imagen no debe superar 1.5 MB', 'error');
			return;
		}

		try {
			stagedPhotoDataUrl = await readFileAsDataUrl(file);
			photoPreview.src = stagedPhotoDataUrl;
			showMessage('Imagen lista para actualizar', 'success');
		} catch (error) {
			showMessage(error.message, 'error');
		}
	});
}

if (profileForm) {
	profileForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		const name = (profileNameInput.value || '').trim();
		if (!name) {
			showMessage('El nombre no puede estar vacío', 'error');
			return;
		}

		try {
			const response = await fetch('/api/auth/profile', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name }),
			});
			const payload = await response.json();
			if (!response.ok || !payload.ok) {
				throw new Error(payload.message || 'No se pudo actualizar el nombre');
			}

			showMessage('Nombre de usuario actualizado', 'success');
			await loadUser();
		} catch (error) {
			showMessage(error.message, 'error');
		}
	});
}

if (photoForm) {
	photoForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (!stagedPhotoDataUrl) {
			showMessage('Selecciona una imagen antes de actualizar', 'error');
			return;
		}

		try {
			const response = await fetch('/api/auth/profile', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: (profileNameInput.value || '').trim(),
					photoDataUrl: stagedPhotoDataUrl,
				}),
			});
			const payload = await response.json();
			if (!response.ok || !payload.ok) {
				throw new Error(payload.message || 'No se pudo actualizar la foto');
			}

			showMessage('Foto de perfil actualizada', 'success');
			photoInput.value = '';
			stagedPhotoDataUrl = '';
			await loadUser();
		} catch (error) {
			showMessage(error.message, 'error');
		}
	});
}

if (passwordForm) {
	passwordForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		const currentPassword = currentPasswordInput.value || '';
		const newPassword = newPasswordInput.value || '';
		const confirmPassword = confirmPasswordInput.value || '';

		if (newPassword.length < 8) {
			showMessage('La nueva contraseña debe tener al menos 8 caracteres', 'error');
			return;
		}

		if (newPassword !== confirmPassword) {
			showMessage('La confirmación de contraseña no coincide', 'error');
			return;
		}

		try {
			const response = await fetch('/api/auth/password', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ currentPassword, newPassword }),
			});
			const payload = await response.json();
			if (!response.ok || !payload.ok) {
				throw new Error(payload.message || 'No se pudo actualizar la contraseña');
			}

			passwordForm.reset();
			showMessage('Contraseña actualizada correctamente', 'success');
		} catch (error) {
			showMessage(error.message, 'error');
		}
	});
}

loadUser();
