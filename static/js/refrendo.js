const REFRENDO_DRAFT_KEY = 'refrendo_draft_v1';
const REFRENDO_API_URL = '/api/modulos/refrendo';

const refrendoForm = document.getElementById('refrendo-form');
const clearBtn = document.getElementById('refrendo-clear-btn');
const printBtn = document.getElementById('refrendo-print-btn');
const autosaveStatus = document.getElementById('refrendo-autosave-status');
const logBody = document.getElementById('refrendo-log-body');
const totalLabel = document.getElementById('refrendo-total');

let records = [];
let editingId = null;
const submitBtn = refrendoForm ? refrendoForm.querySelector('button[type="submit"]') : null;

function getCheckedValues(name) {
    return Array.from(refrendoForm.querySelectorAll(`input[name="${name}"]:checked`)).map((item) => item.value);
}

function getRadioValue(name) {
    const checked = refrendoForm.querySelector(`input[name="${name}"]:checked`);
    return checked ? checked.value : '';
}

function snapshotForm() {
    const formData = new FormData(refrendoForm);

    return {
        fecha: formData.get('fecha') || '',
        folio: formData.get('folio') || '',
        nombre: formData.get('nombre') || '',
        firmaSolicitante: formData.get('firmaSolicitante') || '',
        firmaAtencion: formData.get('firmaAtencion') || '',
        carrera: getCheckedValues('carrera'),
        tipoSolicitud: getRadioValue('tipoSolicitud')
    };
}

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function saveDraft() {
    localStorage.setItem(REFRENDO_DRAFT_KEY, JSON.stringify(snapshotForm()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(REFRENDO_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        ['fecha', 'folio', 'nombre', 'firmaSolicitante', 'firmaAtencion'].forEach((name) => {
            const field = refrendoForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });

        const carreras = Array.isArray(draft.carrera) ? draft.carrera : [];
        refrendoForm.querySelectorAll('input[name="carrera"]').forEach((checkbox) => {
            checkbox.checked = carreras.includes(checkbox.value);
        });

        if (draft.tipoSolicitud) {
            const radio = refrendoForm.querySelector(`input[name="tipoSolicitud"][value="${draft.tipoSolicitud}"]`);
            if (radio) {
                radio.checked = true;
            }
        }

        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de refrendo', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);
    ['fecha', 'folio', 'nombre', 'firmaSolicitante', 'firmaAtencion'].forEach((name) => {
        const field = refrendoForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    const carreras = Array.isArray(record.carrera) ? record.carrera : [];
    refrendoForm.querySelectorAll('input[name="carrera"]').forEach((checkbox) => {
        checkbox.checked = carreras.includes(checkbox.value);
    });

    if (record.tipoSolicitud) {
        const radio = refrendoForm.querySelector(`input[name="tipoSolicitud"][value="${record.tipoSolicitud}"]`);
        if (radio) {
            radio.checked = true;
        }
    }

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    refrendoForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(REFRENDO_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de refrendo');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de refrendo', error);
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
            <td>${escapeHtml(record.fecha || '-')}</td>
            <td>${escapeHtml(record.folio || '-')}</td>
            <td>${escapeHtml(record.nombre || '-')}</td>
            <td>${escapeHtml((record.carrera || []).join(', ') || '-')}</td>
            <td>${escapeHtml(record.tipoSolicitud || '-')}</td>
            <td>${escapeHtml(record.firmaAtencion || '-')}</td>
            <td>
                <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    refrendoForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(REFRENDO_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (refrendoForm) {
    refrendoForm.addEventListener('input', saveDraft);
    refrendoForm.addEventListener('change', saveDraft);

    refrendoForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = snapshotForm();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${REFRENDO_API_URL}/${editingId}` : REFRENDO_API_URL, {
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
                const response = await fetch(`${REFRENDO_API_URL}/${recordId}`, { method: 'DELETE' });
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
