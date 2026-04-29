const TONERS_DRAFT_KEY = 'toners_draft_v1';
const TONERS_API_URL = '/api/toners';

const tonersForm = document.getElementById('toners-form');
const clearBtn = document.getElementById('toners-clear-btn');
const printBtn = document.getElementById('toners-print-btn');
const autosaveStatus = document.getElementById('toners-autosave-status');
const logBody = document.getElementById('toners-log-body');
const totalLabel = document.getElementById('toners-total');
const submitBtn = tonersForm ? tonersForm.querySelector('button[type="submit"]') : null;

let records = [];
let editingId = null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(tonersForm);
    return {
        nombreSolicitante: formData.get('nombreSolicitante') || '',
        cantidad: formData.get('cantidad') || '',
        modeloImpresora: formData.get('modeloImpresora') || '',
        cartucho: formData.get('cartucho') || '',
        fechaEntrega: formData.get('fechaEntrega') || '',
        firmaRecibido: formData.get('firmaRecibido') || ''
    };
}

function saveDraft() {
    localStorage.setItem(TONERS_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(TONERS_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['nombreSolicitante', 'cantidad', 'modeloImpresora', 'cartucho', 'fechaEntrega', 'firmaRecibido'].forEach((name) => {
            const field = tonersForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de toners', error);
    }
}

function setEditMode(record) {
    editingId = record.id;
    tonersForm.elements.nombreSolicitante.value = record.nombreSolicitante || '';
    tonersForm.elements.cantidad.value = record.cantidad || '';
    tonersForm.elements.modeloImpresora.value = record.modeloImpresora || '';
    tonersForm.elements.cartucho.value = record.cartucho || '';
    tonersForm.elements.fechaEntrega.value = record.fechaEntrega || '';
    tonersForm.elements.firmaRecibido.value = record.firmaRecibido || '';

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    tonersForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(TONERS_API_URL);
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de toners');
        }

        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de toners', error);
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
        logBody.innerHTML = '<tr class="empty-log"><td colspan="7">Aún no hay registros guardados.</td></tr>';
        return;
    }

    logBody.innerHTML = records.map((record) => `
        <tr>
            <td>${escapeHtml(record.nombreSolicitante || '-')}</td>
            <td>${escapeHtml(record.cantidad || '-')}</td>
            <td>${escapeHtml(record.modeloImpresora || '-')}</td>
            <td>${escapeHtml(record.cartucho || '-')}</td>
            <td>${escapeHtml(record.fechaEntrega || '-')}</td>
            <td>${escapeHtml(record.firmaRecibido || '-')}</td>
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
    tonersForm.reset();
    localStorage.removeItem(TONERS_DRAFT_KEY);
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    setAutosaveMessage('Formulario limpio');
}

if (tonersForm) {
    tonersForm.addEventListener('input', saveDraft);
    tonersForm.addEventListener('change', saveDraft);

    tonersForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();

        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${TONERS_API_URL}/${editingId}` : TONERS_API_URL, {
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
                const response = await fetch(`${TONERS_API_URL}/${recordId}`, { method: 'DELETE' });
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
