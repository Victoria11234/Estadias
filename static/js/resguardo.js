const RESGUARDO_DRAFT_KEY = 'resguardo_draft_v1';
const RESGUARDO_API_URL = '/api/modulos/resguardo';

const resguardoForm = document.getElementById('resguardo-form');
const clearBtn = document.getElementById('resguardo-clear-btn');
const printBtn = document.getElementById('resguardo-print-btn');
const autosaveStatus = document.getElementById('resguardo-autosave-status');
const logBody = document.getElementById('resguardo-log-body');
const totalLabel = document.getElementById('resguardo-total');

let records = [];
let editingId = null;
const submitBtn = resguardoForm ? resguardoForm.querySelector('button[type="submit"]') : null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function formSnapshot() {
    const formData = new FormData(resguardoForm);
    return {
        nombreResguardante: formData.get('nombreResguardante') || '',
        areaDepartamento: formData.get('areaDepartamento') || '',
        cantidad: formData.get('cantidad') || '',
        descripcionEquipo: formData.get('descripcionEquipo') || '',
        fechaEntrega: formData.get('fechaEntrega') || '',
        horaEntrega: formData.get('horaEntrega') || '',
        firmaRecibido: formData.get('firmaRecibido') || ''
    };
}

function saveDraft() {
    localStorage.setItem(RESGUARDO_DRAFT_KEY, JSON.stringify(formSnapshot()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(RESGUARDO_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['nombreResguardante', 'areaDepartamento', 'cantidad', 'descripcionEquipo', 'fechaEntrega', 'horaEntrega', 'firmaRecibido'].forEach((name) => {
            const field = resguardoForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });
        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de resguardo', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);
    ['nombreResguardante', 'areaDepartamento', 'cantidad', 'descripcionEquipo', 'fechaEntrega', 'horaEntrega', 'firmaRecibido'].forEach((name) => {
        const field = resguardoForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    resguardoForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(RESGUARDO_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de resguardo');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de resguardo', error);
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
            <td>${escapeHtml(record.nombreResguardante || '-')}</td>
            <td>${escapeHtml(record.areaDepartamento || '-')}</td>
            <td>${escapeHtml(record.cantidad || '-')}</td>
            <td>${escapeHtml(record.descripcionEquipo || '-')}</td>
            <td>${escapeHtml(record.fechaEntrega || '-')}</td>
            <td>${escapeHtml(record.horaEntrega || '-')}</td>
            <td>${escapeHtml(record.firmaRecibido || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    resguardoForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(RESGUARDO_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (resguardoForm) {
    resguardoForm.addEventListener('input', saveDraft);
    resguardoForm.addEventListener('change', saveDraft);

    resguardoForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = formSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${RESGUARDO_API_URL}/${editingId}` : RESGUARDO_API_URL, {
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
                const response = await fetch(`${RESGUARDO_API_URL}/${recordId}`, { method: 'DELETE' });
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
