const INVENTARIO_DRAFT_KEY = 'inventario_draft_v1';
const INVENTARIO_API_URL = '/api/modulos/inventario';

const inventarioForm = document.getElementById('inventario-form');
const clearBtn = document.getElementById('inventario-clear-btn');
const printBtn = document.getElementById('inventario-print-btn');
const autosaveStatus = document.getElementById('inventario-autosave-status');
const logBody = document.getElementById('inventario-log-body');
const totalLabel = document.getElementById('inventario-total');
const submitBtn = inventarioForm ? inventarioForm.querySelector('button[type="submit"]') : null;

let records = [];
let editingId = null;

function setAutosaveMessage(message) {
	if (autosaveStatus) {
		autosaveStatus.textContent = message;
	}
}

function formSnapshot() {
	const formData = new FormData(inventarioForm);
	return {
		codigoInventario: formData.get('codigoInventario') || '',
		descripcion: formData.get('descripcion') || '',
		categoria: formData.get('categoria') || '',
		cantidad: formData.get('cantidad') || '',
		area: formData.get('area') || '',
		responsable: formData.get('responsable') || '',
		fechaRegistro: formData.get('fechaRegistro') || '',
		estatus: formData.get('estatus') || '',
		observaciones: formData.get('observaciones') || ''
	};
}

function saveDraft() {
	localStorage.setItem(INVENTARIO_DRAFT_KEY, JSON.stringify(formSnapshot()));
	setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
	const raw = localStorage.getItem(INVENTARIO_DRAFT_KEY);
	if (!raw) {
		return;
	}

	try {
		const draft = JSON.parse(raw);
		['codigoInventario', 'descripcion', 'categoria', 'cantidad', 'area', 'responsable', 'fechaRegistro', 'estatus', 'observaciones'].forEach((name) => {
			const field = inventarioForm.elements[name];
			if (field && typeof draft[name] === 'string') {
				field.value = draft[name];
			}
		});
		setAutosaveMessage('Borrador restaurado automáticamente');
	} catch (error) {
		console.error('No se pudo restaurar el borrador de inventario', error);
	}
}

function setEditMode(record) {
	editingId = Number(record.id);
	['codigoInventario', 'descripcion', 'categoria', 'cantidad', 'area', 'responsable', 'fechaRegistro', 'estatus', 'observaciones'].forEach((name) => {
		const field = inventarioForm.elements[name];
		if (field) {
			field.value = record[name] || '';
		}
	});

	if (submitBtn) {
		submitBtn.textContent = 'Actualizar registro';
	}

	setAutosaveMessage('Editando registro existente');
	inventarioForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
	try {
		const response = await fetch(INVENTARIO_API_URL);
		const payload = await response.json();
		if (!response.ok || !payload.ok) {
			throw new Error(payload.message || 'No se pudieron cargar registros de inventario');
		}
		records = Array.isArray(payload.data) ? payload.data : [];
	} catch (error) {
		records = [];
		console.error('No se pudieron cargar registros de inventario', error);
	}
}

function escapeHtml(value) {
	return String(value)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#039;');
}

function renderRecords() {
	if (!logBody || !totalLabel) {
		return;
	}

	totalLabel.textContent = `Total: ${records.length}`;

	if (records.length === 0) {
		logBody.innerHTML = '<tr class="empty-log"><td colspan="9">Aún no hay registros guardados.</td></tr>';
		return;
	}

	logBody.innerHTML = records.map((record) => `
		<tr>
			<td>${escapeHtml(record.codigoInventario || '-')}</td>
			<td>${escapeHtml(record.descripcion || '-')}</td>
			<td>${escapeHtml(record.categoria || '-')}</td>
			<td>${escapeHtml(record.cantidad || '-')}</td>
			<td>${escapeHtml(record.area || '-')}</td>
			<td>${escapeHtml(record.responsable || '-')}</td>
			<td>${escapeHtml(record.fechaRegistro || '-')}</td>
			<td>${escapeHtml(record.estatus || '-')}</td>
			<td>
				<button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
				<button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
			</td>
		</tr>
	`).join('');
}

function clearFormAndDraft() {
	inventarioForm.reset();
	editingId = null;
	if (submitBtn) {
		submitBtn.textContent = 'Guardar registro';
	}
	localStorage.removeItem(INVENTARIO_DRAFT_KEY);
	setAutosaveMessage('Formulario limpio');
}

if (inventarioForm) {
	inventarioForm.addEventListener('input', saveDraft);
	inventarioForm.addEventListener('change', saveDraft);

	inventarioForm.addEventListener('submit', async (event) => {
		event.preventDefault();

		const data = formSnapshot();
		try {
			const isEditing = editingId !== null;
			const response = await fetch(isEditing ? `${INVENTARIO_API_URL}/${editingId}` : INVENTARIO_API_URL, {
				method: isEditing ? 'PUT' : 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(data),
			});
			const payload = await response.json();
			if (!response.ok || !payload.ok) {
				throw new Error(payload.message || 'No se pudo guardar el registro');
			}

			await loadRecords();
			renderRecords();
			clearFormAndDraft();
			setAutosaveMessage(isEditing ? 'Registro actualizado correctamente' : 'Registro guardado correctamente');
		} catch (error) {
			alert(`Error al guardar: ${error.message}`);
		}
	});
}

if (logBody) {
	logBody.addEventListener('click', async (event) => {
		const button = event.target.closest('button[data-action][data-id]');
		if (!button) {
			return;
		}

		const recordId = Number(button.dataset.id);
		const action = button.dataset.action;
		const record = records.find((item) => Number(item.id) === recordId);
		if (!record) {
			return;
		}

		if (action === 'edit') {
			setEditMode(record);
			return;
		}

		if (action === 'delete') {
			const confirmed = window.confirm('¿Desea eliminar este registro?');
			if (!confirmed) {
				return;
			}

			try {
				const response = await fetch(`${INVENTARIO_API_URL}/${recordId}`, { method: 'DELETE' });
				const payload = await response.json();
				if (!response.ok || !payload.ok) {
					throw new Error(payload.message || 'No se pudo eliminar el registro');
				}

				if (editingId === recordId) {
					clearFormAndDraft();
				}

				await loadRecords();
				renderRecords();
				setAutosaveMessage('Registro eliminado');
			} catch (error) {
				alert(`Error al eliminar: ${error.message}`);
			}
		}
	});
}

if (clearBtn) {
	clearBtn.addEventListener('click', clearFormAndDraft);
}

if (printBtn) {
	printBtn.addEventListener('click', () => {
		window.print();
	});
}

restoreDraft();
loadRecords().then(renderRecords);
