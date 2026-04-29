const RESPALDO_DRAFT_KEY = 'respaldo_draft_v1';
const RESPALDO_API_URL = '/api/modulos/respaldo';

const respaldoForm = document.getElementById('respaldo-form');
const clearBtn = document.getElementById('respaldo-clear-btn');
const printBtn = document.getElementById('respaldo-print-btn');
const autosaveStatus = document.getElementById('respaldo-autosave-status');
const logBody = document.getElementById('respaldo-log-body');
const totalLabel = document.getElementById('respaldo-total');

let records = [];
let editingId = null;
const submitBtn = respaldoForm ? respaldoForm.querySelector('button[type="submit"]') : null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(respaldoForm);
    return {
        tipoEquipo: formData.get('tipoEquipo') || '',
        nombreResguardante: formData.get('nombreResguardante') || '',
        tamanoArchivos: formData.get('tamanoArchivos') || '',
        nombreArea: formData.get('nombreArea') || '',
        fechaRespaldo: formData.get('fechaRespaldo') || '',
        folio: formData.get('folio') || '',
        firmaServicio: formData.get('firmaServicio') || ''
    };
}

function saveDraft() {
    localStorage.setItem(RESPALDO_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(RESPALDO_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['tipoEquipo', 'nombreResguardante', 'tamanoArchivos', 'nombreArea', 'fechaRespaldo', 'folio', 'firmaServicio'].forEach((name) => {
            const field = respaldoForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de respaldo', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);
    ['tipoEquipo', 'nombreResguardante', 'tamanoArchivos', 'nombreArea', 'fechaRespaldo', 'folio', 'firmaServicio'].forEach((name) => {
        const field = respaldoForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    respaldoForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(RESPALDO_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de respaldo');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de respaldo', error);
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
        logBody.innerHTML = '<tr class="empty-log"><td colspan="8">Aún no hay registros guardados.</td></tr>';
        return;
    }

    logBody.innerHTML = records.map((record) => `
        <tr>
            <td>${escapeHtml(record.tipoEquipo || '-')}</td>
            <td>${escapeHtml(record.nombreResguardante || '-')}</td>
            <td>${escapeHtml(record.tamanoArchivos || '-')}</td>
            <td>${escapeHtml(record.nombreArea || '-')}</td>
            <td>${escapeHtml(record.fechaRespaldo || '-')}</td>
            <td>${escapeHtml(record.folio || '-')}</td>
            <td>${escapeHtml(record.firmaServicio || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    respaldoForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(RESPALDO_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (respaldoForm) {
    respaldoForm.addEventListener('input', saveDraft);
    respaldoForm.addEventListener('change', saveDraft);

    respaldoForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${RESPALDO_API_URL}/${editingId}` : RESPALDO_API_URL, {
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
                const response = await fetch(`${RESPALDO_API_URL}/${recordId}`, { method: 'DELETE' });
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
