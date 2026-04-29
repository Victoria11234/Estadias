const RESGUARDO_INV_DRAFT_KEY = 'resguardo_inventario_draft_v1';
const RESGUARDO_INV_API_URL = '/api/modulos/resguardo_inventario';

const resguardoInvForm = document.getElementById('resguardo-inv-form');
const clearBtn = document.getElementById('resguardo-inv-clear-btn');
const autosaveStatus = document.getElementById('resguardo-inv-autosave-status');
const logBody = document.getElementById('resguardo-inv-log-body');
const totalLabel = document.getElementById('resguardo-inv-total');
const submitBtn = resguardoInvForm ? resguardoInvForm.querySelector('button[type="submit"]') : null;

let records = [];
let editingId = null;

const FIELD_NAMES = [
    'folio',
    'fecha',
    'centroCostos',
    'responsable',
    'puesto',
    'serie1',
    'cuentaContable1',
    'descripcion1',
    'estadoFisico1',
    'serie2',
    'cuentaContable2',
    'descripcion2',
    'estadoFisico2',
    'entrego',
    'recibio'
];

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(resguardoInvForm);
    const snapshot = {};

    FIELD_NAMES.forEach((fieldName) => {
        snapshot[fieldName] = formData.get(fieldName) || '';
    });

    return snapshot;
}

function saveDraft() {
    localStorage.setItem(RESGUARDO_INV_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(RESGUARDO_INV_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        FIELD_NAMES.forEach((name) => {
            const field = resguardoInvForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de resguardo de inventario', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);

    FIELD_NAMES.forEach((name) => {
        const field = resguardoInvForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    resguardoInvForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(RESGUARDO_INV_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de resguardo de inventario');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de resguardo de inventario', error);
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
            <td>${escapeHtml(record.folio || '-')}</td>
            <td>${escapeHtml(record.fecha || '-')}</td>
            <td>${escapeHtml(record.centroCostos || '-')}</td>
            <td>${escapeHtml(record.responsable || '-')}</td>
            <td>${escapeHtml(record.puesto || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    resguardoInvForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(RESGUARDO_INV_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (resguardoInvForm) {
    resguardoInvForm.addEventListener('input', saveDraft);
    resguardoInvForm.addEventListener('change', saveDraft);

    resguardoInvForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${RESGUARDO_INV_API_URL}/${editingId}` : RESGUARDO_INV_API_URL, {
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
                const response = await fetch(`${RESGUARDO_INV_API_URL}/${recordId}`, { method: 'DELETE' });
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

restoreDraft();
loadRecords().then(renderRecords);
