const CORREO_DRAFT_KEY = 'correo_draft_v1';
const CORREO_API_URL = '/api/correos';

const correoForm = document.getElementById('correo-form');
const clearBtn = document.getElementById('correo-clear-btn');
const printBtn = document.getElementById('correo-print-btn');
const autosaveStatus = document.getElementById('correo-autosave-status');
const logBody = document.getElementById('correo-log-body');
const totalLabel = document.getElementById('correo-total');
const submitBtn = correoForm ? correoForm.querySelector('button[type="submit"]') : null;

let records = [];
let editingId = null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(correoForm);
    return {
        movimiento: formData.get('movimiento') || '',
        nombreSolicitante: formData.get('nombreSolicitante') || '',
        rfc: formData.get('rfc') || '',
        correoInstitucional: formData.get('correoInstitucional') || '',
        firmaSolicitud: formData.get('firmaSolicitud') || ''
    };
}

function saveDraft() {
    localStorage.setItem(CORREO_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(CORREO_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['movimiento', 'nombreSolicitante', 'rfc', 'correoInstitucional', 'firmaSolicitud'].forEach((name) => {
            const field = correoForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de correo', error);
    }
}

function setEditMode(record) {
    editingId = record.id;
    correoForm.elements.movimiento.value = record.movimiento || '';
    correoForm.elements.nombreSolicitante.value = record.nombreSolicitante || '';
    correoForm.elements.rfc.value = record.rfc || '';
    correoForm.elements.correoInstitucional.value = record.correoInstitucional || '';
    correoForm.elements.firmaSolicitud.value = record.firmaSolicitud || '';

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    correoForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(CORREO_API_URL);
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de correo');
        }

        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de correo', error);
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
        logBody.innerHTML = '<tr class="empty-log"><td colspan="6">Aún no hay registros guardados.</td></tr>';
        return;
    }

    logBody.innerHTML = records.map((record) => `
        <tr>
            <td>${escapeHtml(record.movimiento || '-')}</td>
            <td>${escapeHtml(record.nombreSolicitante || '-')}</td>
            <td>${escapeHtml(record.rfc || '-')}</td>
            <td>${escapeHtml(record.correoInstitucional || '-')}</td>
            <td>${escapeHtml(record.firmaSolicitud || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar">
                    <i class='bx bx-edit'></i>
                </button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar">
                    <i class='bx bx-trash'></i>
                </button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    correoForm.reset();
    localStorage.removeItem(CORREO_DRAFT_KEY);
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    setAutosaveMessage('Formulario limpio');
}

if (correoForm) {
    correoForm.addEventListener('input', saveDraft);
    correoForm.addEventListener('change', saveDraft);

    correoForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${CORREO_API_URL}/${editingId}` : CORREO_API_URL, {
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
                const response = await fetch(`${CORREO_API_URL}/${recordId}`, { method: 'DELETE' });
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
