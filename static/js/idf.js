const IDF_DRAFT_KEY = 'idf_draft_v1';
const IDF_API_URL = '/api/modulos/idf';

const idfForm = document.getElementById('idf-form');
const clearBtn = document.getElementById('idf-clear-btn');
const printBtn = document.getElementById('idf-print-btn');
const autosaveStatus = document.getElementById('idf-autosave-status');
const logBody = document.getElementById('idf-log-body');
const totalLabel = document.getElementById('idf-total');

let records = [];
let editingId = null;
const submitBtn = idfForm ? idfForm.querySelector('button[type="submit"]') : null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function snapshotForm() {
    const formData = new FormData(idfForm);
    return Object.fromEntries(formData.entries());
}

function saveDraft() {
    localStorage.setItem(IDF_DRAFT_KEY, JSON.stringify(snapshotForm()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(IDF_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        Object.keys(draft).forEach((name) => {
            const field = idfForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de IDF', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);
    Object.keys(record).forEach((name) => {
        const field = idfForm.elements[name];
        if (field && name !== 'id') {
            field.value = typeof record[name] === 'string' ? record[name] : (record[name] ?? '');
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    idfForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(IDF_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de IDF');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de IDF', error);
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
            <td>${escapeHtml(record.area || '-')}</td>
            <td>${escapeHtml(record.ubicacion || '-')}</td>
            <td>${escapeHtml(record.tipoMantenimiento || '-')}</td>
            <td>${escapeHtml(record.fechaProgramada || '-')}</td>
            <td>${escapeHtml(record.fechaRealizada || '-')}</td>
            <td>${escapeHtml(record.fechaProxima || '-')}</td>
            <td>${escapeHtml(record.responsable || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    idfForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(IDF_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (idfForm) {
    idfForm.addEventListener('input', saveDraft);
    idfForm.addEventListener('change', saveDraft);

    idfForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = snapshotForm();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${IDF_API_URL}/${editingId}` : IDF_API_URL, {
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
                const response = await fetch(`${IDF_API_URL}/${recordId}`, { method: 'DELETE' });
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
