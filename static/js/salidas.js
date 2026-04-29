const PRESTAMOS_DRAFT_KEY = 'salidas_draft_v1';
const PRESTAMOS_API_URL = '/api/modulos/salidas';

const prestamosForm = document.getElementById('prestamos-form');
const clearBtn = document.getElementById('prestamos-clear-btn');
const printBtn = document.getElementById('prestamos-print-btn');
const autosaveStatus = document.getElementById('prestamos-autosave-status');
const logBody = document.getElementById('prestamos-log-body');
const totalLabel = document.getElementById('prestamos-total');
const recordIdInput = document.getElementById('registro-id');
const submitBtn = document.getElementById('prestamos-submit-btn');

let records = [];
let editingId = null;

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function getCheckedValues(name) {
    return Array.from(prestamosForm.querySelectorAll(`input[name="${name}"]:checked`)).map((item) => item.value);
}

function snapshotForm() {
    const formData = new FormData(prestamosForm);
    return {
        nombreSolicitante: formData.get('nombreSolicitante') || '',
        equipos: getCheckedValues('equipos'),
        accesorios: getCheckedValues('accesorios'),
        actividad: formData.get('actividad') || '',
        nota: formData.get('nota') || '',
        fechaPrestamo: formData.get('fechaPrestamo') || '',
        horaPrestamo: formData.get('horaPrestamo') || '',
        fechaEntrega: formData.get('fechaEntrega') || '',
        horaEntrega: formData.get('horaEntrega') || '',
        firmaSolicitante: formData.get('firmaSolicitante') || '',
        firmaEntrega: formData.get('firmaEntrega') || '',
        firmaJefatura: formData.get('firmaJefatura') || '',
        fechaDevolucion: formData.get('fechaDevolucion') || '',
        horaDevolucion: formData.get('horaDevolucion') || '',
        entregaPuntual: formData.get('entregaPuntual') || '',
        cantidadCobrada: formData.get('cantidadCobrada') || '',
        firmaRecibe: formData.get('firmaRecibe') || '',
        firmaConformidad: formData.get('firmaConformidad') || '',
        observaciones: formData.get('observaciones') || ''
    };
}

function saveDraft() {
    localStorage.setItem(PRESTAMOS_DRAFT_KEY, JSON.stringify(snapshotForm()));
    setAutosaveMessage(`Borrador guardado automáticamente · ${new Date().toLocaleTimeString()}`);
}

function restoreDraft() {
    const raw = localStorage.getItem(PRESTAMOS_DRAFT_KEY);
    if (!raw) {
        return;
    }

    try {
        const draft = JSON.parse(raw);
        [
            'nombreSolicitante', 'actividad', 'nota', 'fechaPrestamo', 'horaPrestamo', 'fechaEntrega', 'horaEntrega',
            'firmaSolicitante', 'firmaEntrega', 'firmaJefatura', 'fechaDevolucion', 'horaDevolucion', 'firmaRecibe',
            'firmaConformidad', 'observaciones', 'entregaPuntual', 'cantidadCobrada'
        ].forEach((name) => {
            const field = prestamosForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });

        ['equipos', 'accesorios'].forEach((name) => {
            const values = Array.isArray(draft[name]) ? draft[name] : [];
            prestamosForm.querySelectorAll(`input[name="${name}"]`).forEach((item) => {
                item.checked = values.includes(item.value);
            });
        });

        setAutosaveMessage('Borrador restaurado automáticamente');
    } catch (error) {
        console.error('No se pudo restaurar el borrador de préstamos', error);
    }
}

function setFormFromRecord(record) {
    if (!record) {
        return;
    }

    editingId = Number(record.id);
    recordIdInput.value = editingId;

    [
        'nombreSolicitante', 'actividad', 'nota', 'fechaPrestamo', 'horaPrestamo', 'fechaEntrega', 'horaEntrega',
        'firmaSolicitante', 'firmaEntrega', 'firmaJefatura', 'fechaDevolucion', 'horaDevolucion', 'firmaRecibe',
        'firmaConformidad', 'observaciones', 'entregaPuntual', 'cantidadCobrada'
    ].forEach((name) => {
        const field = prestamosForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    ['equipos', 'accesorios'].forEach((name) => {
        const values = Array.isArray(record[name]) ? record[name] : [];
        prestamosForm.querySelectorAll(`input[name="${name}"]`).forEach((item) => {
            item.checked = values.includes(item.value);
        });
    });

    submitBtn.textContent = 'Actualizar devolución';
    setAutosaveMessage('Registro recuperado: completa la devolución y guarda cambios');
    prestamosForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function isReturnComplete(record) {
    return Boolean(record.fechaDevolucion && record.horaDevolucion && record.firmaRecibe && record.firmaConformidad);
}

function loadRecords() {
    fetch(PRESTAMOS_API_URL)
        .then((response) => response.json())
        .then((payload) => {
            if (!payload.ok) {
                throw new Error(payload.message || 'No se pudieron cargar registros de salidas');
            }
            records = Array.isArray(payload.data) ? payload.data : [];
            renderRecords();
        })
        .catch((error) => {
            records = [];
            console.error('No se pudieron cargar registros de salidas', error);
            renderRecords();
        });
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
            <td>${escapeHtml(record.nombreSolicitante || '-')}</td>
            <td>${escapeHtml((record.equipos || []).join(', ') || '-')}</td>
            <td>${escapeHtml((record.accesorios || []).join(', ') || '-')}</td>
            <td>${escapeHtml(record.actividad || '-')}</td>
            <td>${escapeHtml(record.fechaPrestamo || '-')} ${escapeHtml(record.horaPrestamo || '')}</td>
            <td>${escapeHtml(record.fechaEntrega || '-')} ${escapeHtml(record.horaEntrega || '')}</td>
            <td><span class="status-pill ${isReturnComplete(record) ? 'status-returned' : 'status-pending'}">${isReturnComplete(record) ? 'Devuelto' : 'Pendiente devolución'}</span></td>
            <td>
                <button type="button" class="recover-btn" data-action="edit" data-record-id="${record.id}">${isReturnComplete(record) ? 'Ver / Editar' : 'Completar devolución'}</button>
                <button type="button" class="action-btn" data-action="delete" data-record-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    prestamosForm.reset();
    recordIdInput.value = '';
    editingId = null;
    submitBtn.textContent = 'Guardar registro';
    localStorage.removeItem(PRESTAMOS_DRAFT_KEY);
    setAutosaveMessage('Formulario limpio');
}

if (prestamosForm) {
    prestamosForm.addEventListener('input', saveDraft);
    prestamosForm.addEventListener('change', saveDraft);

    prestamosForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = snapshotForm();

        try {
            const isEditing = editingId !== null;
            const response = await fetch(isEditing ? `${PRESTAMOS_API_URL}/${editingId}` : PRESTAMOS_API_URL, {
                method: isEditing ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            const payload = await response.json();
            if (!response.ok || !payload.ok) {
                throw new Error(payload.message || 'No se pudo guardar el registro');
            }

            loadRecords();
            clearFormAndDraft();
            setAutosaveMessage(isEditing ? 'Registro actualizado correctamente' : 'Registro guardado correctamente');
        } catch (error) {
            alert(`Error al guardar: ${error.message}`);
        }
    });
}

if (logBody) {
    logBody.addEventListener('click', async (event) => {
        const button = event.target.closest('button[data-action][data-record-id]');
        if (!button) {
            return;
        }

        const recordId = Number(button.getAttribute('data-record-id'));
        const action = button.getAttribute('data-action');
        const record = records.find((item) => Number(item.id) === recordId);
        if (!record) {
            return;
        }

        if (action === 'edit') {
            setFormFromRecord(record);
            return;
        }

        if (action === 'delete') {
            const confirmed = window.confirm('¿Desea eliminar este registro?');
            if (!confirmed) {
                return;
            }

            try {
                const response = await fetch(`${PRESTAMOS_API_URL}/${recordId}`, { method: 'DELETE' });
                const payload = await response.json();
                if (!response.ok || !payload.ok) {
                    throw new Error(payload.message || 'No se pudo eliminar el registro');
                }

                if (editingId === recordId) {
                    clearFormAndDraft();
                }

                loadRecords();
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
loadRecords();
