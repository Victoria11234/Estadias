const PRESTAMOS_DRAFT_KEY = 'prestamos_draft_v3';
const PRESTAMOS_API_URL = '/api/modulos/prestamos';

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

const FIELD_NAMES = [
    'fechaPrestamo',
    'horaDesde',
    'horaHasta',
    'fechaEntrega',
    'maestro',
    'aula',
    'numeroControl',
    'adaptador',
    'entregoCredencial',
    'observaciones',
    'personalEntrega'
];

const CHECK_FIELDS = [
    'cableVga',
    'bocinas',
    'cableRed',
    'apuntador',
    'laptop',
    'videoProyector',
    'extensionMultiple',
    'sonidoMicrofono',
    'cargador',
    'gps',
    'camaraWeb',
    'grabadora',
    'audifonos'
];

function setAutosaveMessage(message) {
    if (autosaveStatus) {
        autosaveStatus.textContent = message;
    }
}

function snapshotForm() {
    const formData = new FormData(prestamosForm);
    const payload = {};

    FIELD_NAMES.forEach((name) => {
        payload[name] = formData.get(name) || '';
    });

    CHECK_FIELDS.forEach((name) => {
        payload[name] = formData.get(name) === 'on';
    });

    return payload;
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

        FIELD_NAMES.forEach((name) => {
            const field = prestamosForm.elements[name];
            if (field && typeof draft[name] === 'string') {
                field.value = draft[name];
            }
        });

        CHECK_FIELDS.forEach((name) => {
            const field = prestamosForm.elements[name];
            if (field) {
                field.checked = Boolean(draft[name]);
            }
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
    if (recordIdInput) {
        recordIdInput.value = editingId;
    }

    FIELD_NAMES.forEach((name) => {
        const field = prestamosForm.elements[name];
        if (field) {
            field.value = record[name] || '';
        }
    });

    CHECK_FIELDS.forEach((name) => {
        const field = prestamosForm.elements[name];
        if (field) {
            field.checked = Boolean(record[name]);
        }
    });

    if (submitBtn) {
        submitBtn.textContent = 'Actualizar registro';
    }

    setAutosaveMessage('Registro recuperado para edición');
    prestamosForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadRecords() {
    try {
        const response = await fetch(PRESTAMOS_API_URL);
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar registros de préstamos');
        }
        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        records = [];
        console.error('No se pudieron cargar registros de préstamos', error);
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

function equipmentSummary(record) {
    const items = [];
    if (record.cableVga) items.push('Cable VGA');
    if (record.bocinas) items.push('Bocinas');
    if (record.cableRed) items.push('Cable red');
    if (record.apuntador) items.push('Apuntador');
    if (record.laptop) items.push('Laptop');
    if (record.videoProyector) items.push('Video-proyector');
    if (record.extensionMultiple) items.push('Extensión/múltiple');
    if (record.sonidoMicrofono) items.push('Sonido/micrófono');
    if (record.cargador) items.push('Cargador');
    if (record.gps) items.push('GPS');
    if (record.camaraWeb) items.push('Cámara web');
    if (record.grabadora) items.push('Grabadora');
    if (record.audifonos) items.push('Audífonos');
    if (record.adaptador) items.push(`Adaptador: ${record.adaptador}`);
    return items.join(', ') || '-';
}

function renderRecords() {
    if (!logBody || !totalLabel) {
        return;
    }

    totalLabel.textContent = `Total: ${records.length}`;

    if (records.length === 0) {
        logBody.innerHTML = '<tr class="empty-log"><td colspan="9">Aún no hay registros guardados.</td></tr>';
        return;
    }

    logBody.innerHTML = records.map((record) => `
        <tr>
            <td>${escapeHtml(record.fechaPrestamo || '-')}</td>
            <td>${escapeHtml(record.horaDesde || '-')} a ${escapeHtml(record.horaHasta || '-')}</td>
            <td>${escapeHtml(record.fechaEntrega || '-')}</td>
            <td>${escapeHtml(record.maestro || '-')}</td>
            <td>${escapeHtml(record.aula || '-')}</td>
            <td>${escapeHtml(record.numeroControl || '-')}</td>
            <td>${escapeHtml(equipmentSummary(record))}</td>
            <td>${escapeHtml(record.entregoCredencial || '-')}</td>
            <td>
                <button type="button" class="recover-btn" data-action="edit" data-record-id="${record.id}">Editar</button>
                <button type="button" class="action-btn" data-action="delete" data-record-id="${record.id}" title="Eliminar"><i class='bx bx-trash'></i></button>
            </td>
        </tr>
    `).join('');
}

function clearFormAndDraft() {
    prestamosForm.reset();
    if (recordIdInput) {
        recordIdInput.value = '';
    }
    editingId = null;
    if (submitBtn) {
        submitBtn.textContent = 'Guardar registro';
    }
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
