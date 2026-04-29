const API_URL = '/api/usuarios';

const newRecordBtn = document.getElementById('new-record-btn');
const cancelRecordBtn = document.getElementById('cancel-record-btn');
const printReportBtn = document.getElementById('print-report-btn');
const usuariosFormCard = document.getElementById('usuarios-form-card');
const usuariosForm = document.getElementById('usuarios-form');
const usuariosTableBody = document.getElementById('usuarios-table-body');
const usuariosSearchInput = document.getElementById('usuarios-search-input');
const usuariosFilterBtn = document.getElementById('usuarios-filter-btn');
const usuariosTotal = document.getElementById('usuarios-total');

const filterStates = ['Todos', 'Pendiente', 'Completado'];
let activeFilterIndex = 0;
let records = [];

async function loadRecords() {
    try {
        const response = await fetch(API_URL);
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudieron cargar los registros');
        }

        records = Array.isArray(payload.data) ? payload.data : [];
    } catch (error) {
        console.error('Error al cargar registros:', error);
        records = [];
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

function getTagClass(estado) {
    return estado === 'Completado' ? 'tag-ok' : 'tag-warn';
}

function renderTable() {
    const query = (usuariosSearchInput?.value || '').trim().toLowerCase();
    const activeFilter = filterStates[activeFilterIndex];

    const filteredRecords = records.filter((record) => {
        const text = [
            record.fechaSolicitud,
            record.horaSolicitud,
            record.nombreSolicitante,
            record.area,
            record.tipoSolicitud,
            record.fechaAtencion,
            record.horaAtencion,
            record.estado
        ].join(' ').toLowerCase();

        const matchQuery = text.includes(query);
        const matchFilter = activeFilter === 'Todos' || record.estado === activeFilter;

        return matchQuery && matchFilter;
    });

    usuariosTotal.textContent = `Total: ${filteredRecords.length} registros`;

    if (filteredRecords.length === 0) {
        usuariosTableBody.innerHTML = '<tr class="empty-row"><td colspan="9">No hay registros para mostrar.</td></tr>';
        return;
    }

    usuariosTableBody.innerHTML = filteredRecords.map((record) => `
        <tr>
            <td>${escapeHtml(record.fechaSolicitud || '-')}</td>
            <td>${escapeHtml(record.horaSolicitud || '-')}</td>
            <td>${escapeHtml(record.nombreSolicitante || '-')}</td>
            <td>${escapeHtml(record.area || '-')}</td>
            <td><span class="tag tag-type">${escapeHtml(record.tipoSolicitud || '-')}</span></td>
            <td>${escapeHtml(record.fechaAtencion || '-')}</td>
            <td>${escapeHtml(record.horaAtencion || '-')}</td>
            <td><span class="tag ${getTagClass(record.estado)}">${escapeHtml(record.estado || '-')}</span></td>
            <td>
                <button class="action-btn" data-action="toggle" data-id="${record.id}" title="Cambiar estado" aria-label="Cambiar estado">
                    <i class="bx bx-refresh"></i>
                </button>
                <button class="action-btn" data-action="delete" data-id="${record.id}" title="Eliminar" aria-label="Eliminar">
                    <i class="bx bx-trash"></i>
                </button>
            </td>
        </tr>
    `).join('');
}

function resetAndHideForm() {
    usuariosForm.reset();
    usuariosFormCard.hidden = true;
}

if (newRecordBtn && usuariosFormCard) {
    newRecordBtn.addEventListener('click', () => {
        usuariosFormCard.hidden = false;
        usuariosForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
}

if (cancelRecordBtn) {
    cancelRecordBtn.addEventListener('click', () => {
        resetAndHideForm();
    });
}

if (usuariosForm) {
    usuariosForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const formData = new FormData(usuariosForm);

        const newRecord = {
            fechaSolicitud: formData.get('fechaSolicitud') || '',
            horaSolicitud: formData.get('horaSolicitud') || '',
            nombreSolicitante: formData.get('nombreSolicitante') || '',
            area: formData.get('area') || '',
            tipoSolicitud: formData.get('tipoSolicitud') || '',
            fechaAtencion: formData.get('fechaAtencion') || '',
            horaAtencion: formData.get('horaAtencion') || '',
            estado: formData.get('estado') || 'Pendiente'
        };

        try {
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newRecord)
            });
            const payload = await response.json();

            if (!response.ok || !payload.ok) {
                throw new Error(payload.message || 'No se pudo guardar el registro');
            }

            await loadRecords();
            renderTable();
            resetAndHideForm();
        } catch (error) {
            alert(`Error al guardar: ${error.message}`);
        }
    });
}

if (usuariosSearchInput) {
    usuariosSearchInput.addEventListener('input', renderTable);
}

if (usuariosFilterBtn) {
    usuariosFilterBtn.addEventListener('click', () => {
        activeFilterIndex = (activeFilterIndex + 1) % filterStates.length;
        usuariosFilterBtn.querySelector('span').textContent = `Filtrar: ${filterStates[activeFilterIndex]}`;
        renderTable();
    });
}

if (printReportBtn) {
    printReportBtn.addEventListener('click', () => {
        window.print();
    });
}

if (usuariosTableBody) {
    usuariosTableBody.addEventListener('click', async (event) => {
        const actionBtn = event.target.closest('button[data-action]');
        if (!actionBtn) {
            return;
        }

        const recordId = Number(actionBtn.getAttribute('data-id'));
        const action = actionBtn.getAttribute('data-action');
        const record = records.find((item) => item.id === recordId);

        if (!record) {
            return;
        }

        try {
            if (action === 'delete') {
                if (!window.confirm('¿Deseas eliminar este registro?')) {
                    return;
                }
                const response = await fetch(`${API_URL}/${recordId}`, { method: 'DELETE' });
                const payload = await response.json();
                if (!response.ok || !payload.ok) {
                    throw new Error(payload.message || 'No se pudo eliminar el registro');
                }
            }

            if (action === 'toggle') {
                const nextEstado = record.estado === 'Completado' ? 'Pendiente' : 'Completado';
                const updateBody = {
                    ...record,
                    estado: nextEstado,
                    fechaAtencion: nextEstado === 'Completado' && !record.fechaAtencion
                        ? new Date().toISOString().slice(0, 10)
                        : record.fechaAtencion,
                    horaAtencion: nextEstado === 'Completado' && !record.horaAtencion
                        ? new Date().toTimeString().slice(0, 5)
                        : record.horaAtencion,
                };

                const response = await fetch(`${API_URL}/${recordId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(updateBody)
                });
                const payload = await response.json();
                if (!response.ok || !payload.ok) {
                    throw new Error(payload.message || 'No se pudo actualizar el registro');
                }
            }

            await loadRecords();
            renderTable();
        } catch (error) {
            alert(`Error: ${error.message}`);
        }
    });
}

loadRecords().then(renderTable);
