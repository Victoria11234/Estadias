const yearInput = document.getElementById('reporte-year');
const quarterSelect = document.getElementById('reporte-quarter');
const refreshBtn = document.getElementById('reporte-refresh-btn');
const pdfBtn = document.getElementById('reporte-pdf-btn');
const periodoLabel = document.getElementById('reporte-periodo');
const totalLabel = document.getElementById('reporte-total');
const modulesWrap = document.getElementById('reporte-modulos');

function getModuleLabel(moduleName) {
    const labels = {
        usuarios: 'Usuarios',
        correos: 'Correos',
        toners: 'Toners',
        idf: 'Mantenimiento de IDF',
        mantenimiento: 'Mantenimiento de equipos',
        prestamos: 'Prestamos',
        refrendo: 'Refrendo',
        resguardo: 'Resguardo',
        resguardo_inventario: 'Resguardo de inventario',
        respaldo: 'Respaldo',
        salidas: 'Salidas',
        ligas_eventos: 'Ligas en linea',
        inventario: 'Inventario',
    };

    return labels[moduleName] || String(moduleName || '').replace(/_/g, ' ');
}

function getDefaultQuarter() {
    const month = new Date().getMonth() + 1;
    return Math.floor((month - 1) / 3) + 1;
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function buildQuery() {
    const params = new URLSearchParams();
    if (yearInput && yearInput.value) {
        params.set('year', yearInput.value);
    }
    if (quarterSelect && quarterSelect.value) {
        params.set('quarter', quarterSelect.value);
    }
    return params.toString();
}

function renderModules(desglose) {
    if (!modulesWrap) {
        return;
    }

    if (!desglose || desglose.length === 0) {
        modulesWrap.innerHTML = '<p class="empty-text">No hay datos para este periodo.</p>';
        return;
    }

    modulesWrap.innerHTML = desglose
        .map((item) => `
            <article class="modulo-item">
                <h4>${escapeHtml(getModuleLabel(item.modulo))}</h4>
                <div class="modulo-stats">
                    <p><span>Total periodo</span><strong>${escapeHtml(item.total)}</strong></p>
                </div>
            </article>
        `)
        .join('');
}

async function loadQuarterlyReport() {
    const query = buildQuery();
    const url = query ? `/api/reportes/trimestral?${query}` : '/api/reportes/trimestral';

    try {
        const response = await fetch(url);
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
            throw new Error(payload.message || 'No se pudo cargar el reporte trimestral');
        }

        const periodoFin = payload.periodo.fin || payload.periodo.fin_exclusivo;
        const periodoText = `${payload.periodo.inicio} a ${periodoFin}`;
        if (periodoLabel) {
            periodoLabel.textContent = `Periodo: ${periodoText}`;
        }
        if (totalLabel) {
            totalLabel.textContent = payload.totalGeneral;
        }

        renderModules(payload.desglose || []);
    } catch (error) {
        if (periodoLabel) {
            periodoLabel.textContent = 'Periodo: -';
        }
        if (totalLabel) {
            totalLabel.textContent = '0';
        }
        renderModules([]);
        alert(`Error al cargar reporte: ${error.message}`);
    }
}

if (refreshBtn) {
    refreshBtn.addEventListener('click', loadQuarterlyReport);
}

if (pdfBtn) {
    pdfBtn.addEventListener('click', () => {
        const query = buildQuery();
        const url = query ? `/api/reportes/trimestral/pdf?${query}` : '/api/reportes/trimestral/pdf';
        window.open(url, '_blank');
    });
}

if (yearInput) {
    yearInput.value = String(new Date().getFullYear());
}

if (quarterSelect) {
    quarterSelect.value = String(getDefaultQuarter());
}

loadQuarterlyReport();
