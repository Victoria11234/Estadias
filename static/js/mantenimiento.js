const MAINTENANCE_DRAFT_KEY = 'mantenimiento_draft_v1';
const MAINTENANCE_API_URL = '/api/modulos/mantenimiento';

const maintenanceForm = document.getElementById('mantenimiento-form');
const clearBtn = document.getElementById('mantenimiento-clear-btn');
const printBtn = document.getElementById('mantenimiento-print-btn');
const autosaveStatus = document.getElementById('autosave-status');
const logBody = document.getElementById('mantenimiento-log-body');
const totalLabel = document.getElementById('mantenimiento-total');

let records = [];
let editingId = null;
const submitBtn = maintenanceForm ? maintenanceForm.querySelector('button[type="submit"]') : null;

function getCheckedValues(name) {
    return Array.from(maintenanceForm.querySelectorAll(`input[name="${name}"]:checked`)).map((item) => item.value);
}

function getFormDataSnapshot() {
    const formData = new FormData(maintenanceForm);

    return {
        fecha_mantenimiento: formData.get('fecha_mantenimiento') || '',
        responsable_mantenimiento: formData.get('responsable_mantenimiento') || '',
        area: formData.get('area') || '',
        serie_equipo: formData.get('serie_equipo') || '',
        tipo_equipo: formData.get('tipo_equipo') || '',
        usuario_equipo: formData.get('usuario_equipo') || '',
        observaciones: formData.get('observaciones') || '',
        check_fisica: getCheckedValues('check_fisica'),
        check_hardware: getCheckedValues('check_hardware'),
        check_software: getCheckedValues('check_software'),
        check_preventivo: getCheckedValues('check_preventivo'),
        check_observaciones: getCheckedValues('check_observaciones')
    };
}

function setAutosaveMessage(text) {
    if (autosaveStatus) {
        autosaveStatus.textContent = text;
    }
}

function saveDraft() {
    const snapshot = getFormDataSnapshot();
    localStorage.setItem(MAINTENANCE_DRAFT_KEY, JSON.stringify(snapshot));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const saved = localStorage.getItem(MAINTENANCE_DRAFT_KEY);
    if (!saved) {
        return;
    }

    try {
        const draft = JSON.parse(saved);
        const names = ['fecha_mantenimiento', 'responsable_mantenimiento', 'area', 'serie_equipo', 'tipo_equipo', 'usuario_equipo', 'observaciones'];

        names.forEach((name) => {
            const field = maintenanceForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });

        ['check_fisica', 'check_hardware', 'check_software', 'check_preventivo', 'check_observaciones'].forEach((name) => {
            const values = Array.isArray(draft[name]) ? draft[name] : [];
            const checkboxes = maintenanceForm.querySelectorAll(`input[name="${name}"]`);
            checkboxes.forEach((item) => {
                item.checked = values.includes(item.value);
            });
        });

        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador', error);
    }
}

function setEditMode(record) {
    editingId = Number(record.id);

    ['fecha_mantenimiento', 'responsable_mantenimiento', 'area', 'serie_equipo', 'tipo_equipo', 'usuario_equipo', 'observaciones'].forEach((name) => {
        const field = maintenanceForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    ['check_fisica', 'check_hardware', 'check_software', 'check_preventivo', 'check_observaciones'].forEach((name) => {
        const values = Array.isArray(record[name]) ? record[name] : [];
        maintenanceForm.querySelectorAll(`input[name="${name}"]`).forEach((item) => {
            item.checked = values.includes(item.value);
        });
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Editando registro existente');
    maintenanceForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(MAINTENANCE_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar los registros');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar los registros', error);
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

    logBody.innerHTML = records.map((record) => {
        const checksCount =
            record.check_fisica.length +
            record.check_hardware.length +
            record.check_software.length +
            record.check_preventivo.length +
            record.check_observaciones.length;

        return `
            <tr>
                <td>${escapeHtml(record.fecha_mantenimiento || '-')}</td>
                <td>${escapeHtml(record.responsable_mantenimiento || '-')}</td>
                <td>${escapeHtml(record.area || '-')}</td>
                <td>${escapeHtml(record.tipo_equipo || '-')} (${escapeHtml(record.serie_equipo || '-')})</td>
                <td>${escapeHtml(record.usuario_equipo || '-')}</td>
                <td>${checksCount}</td>
                <td>
                    <button type="button" class="action-btn" data-action="edit" data-id="${record.id}" title="Editar"><i class='bx bx-edit'></i></button>
                    <button type="button" class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
                </td>
            </tr>
        `;
    }).join('');
}

function clearFormAndDraft() {
    maintenanceForm.reset();
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
    localStorage.removeItem(MAINTENANCE_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (maintenanceForm) {
    maintenanceForm.addEventListener('input', saveDraft);
    maintenanceForm.addEventListener('change', saveDraft);

    maintenanceForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const snapshot = getFormDataSnapshot();
        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${MAINTENANCE_API_URL}/${editingId}` : MAINTENANCE_API_URL, {
                method: isEditing ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(snapshot),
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
                const response = await fetch(`${MAINTENANCE_API_URL}/${recordId}`, { method: 'DELETE' });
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
    clearBtn.addEventListener('click', () => {
        clearFormAndDraft();
    });
}

if (printBtn) {
    printBtn.addEventListener('click', () => {
        window.print();
    });
}

restoreDraft();
loadRecords().then(renderRecords);
