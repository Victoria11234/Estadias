const LIGAS_DRAFT_KEY = 'ligas_eventos_draft_v1';
const LIGAS_API_URL = '/api/modulos/ligas_eventos';

const ligasForm = document.getElementById('ligas-form');
const clearBtn = document.getElementById('ligas-clear-btn');
const autosaveStatus = document.getElementById('ligas-autosave-status');
const logBody = document.getElementById('ligas-log-body');
const totalLabel = document.getElementById('ligas-total');

let records = [];
let editingId = null;
const submitBtn = ligasForm ? ligasForm.querySelector('button[type="submit"]') : null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(ligasForm);
    return {
        tipoEvento: formData.get('tipoEvento') || '',
        fechaRegistro: formData.get('fechaRegistro') || '',
        fechaEvento: formData.get('fechaEvento') || '',
        horaEvento: formData.get('horaEvento') || '',
        solicitanteNombre: formData.get('solicitanteNombre') || '',
        ligaEvento: formData.get('ligaEvento') || ''
    };
}

function saveDraft() {
    localStorage.setItem(LIGAS_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automaticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(LIGAS_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['tipoEvento', 'fechaRegistro', 'fechaEvento', 'horaEvento', 'solicitanteNombre', 'ligaEvento'].forEach((name) => {
            const field = ligasForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automaticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de ligas en linea', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);
    ['tipoEvento', 'fechaRegistro', 'fechaEvento', 'horaEvento', 'solicitanteNombre', 'ligaEvento'].forEach((name) => {
        const field = ligasForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    ligasForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(LIGAS_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de ligas en linea');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de ligas en linea', error);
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
        logBody.innerHTML = '<tr class="empty-log"><td colspan="7">Aun no hay registros guardados.</td></tr>';
        return;
    }

    logBody.innerHTML = records.map((record) => `
        <tr>
            <td>${escapeHtml(record.tipoEvento || '-')}</td>
            <td>${escapeHtml(record.fechaRegistro || '-')}</td>
            <td>${escapeHtml(record.fechaEvento || '-')}</td>
            <td>${escapeHtml(record.horaEvento || '-')}</td>
            <td>${escapeHtml(record.solicitanteNombre || '-')}</td>
            <td><a href="${escapeHtml(record.ligaEvento || '#')}" target="_blank" rel="noopener noreferrer">${escapeHtml(record.ligaEvento || '-')}</a></td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    ligasForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(LIGAS_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (ligasForm) {
    ligasForm.addEventListener('input', saveDraft);
    ligasForm.addEventListener('change', saveDraft);

    ligasForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${LIGAS_API_URL}/${editingId}` : LIGAS_API_URL, {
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
            const confirmed = window.confirm('Desea eliminar este registro?');
            if (!confirmed) {
                return;
            }

            try {
                const response = await fetch(`${LIGAS_API_URL}/${recordId}`, { method: 'DELETE' });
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
