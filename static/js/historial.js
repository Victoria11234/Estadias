const HISTORY_CONFIG = {
	idf: {
		title: 'Historial de Mantenimiento de IDF',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/idf',
		formUrl: '/idf.html'
	},
	mantenimiento: {
		title: 'Historial de Mantenimiento de Equipos',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/mantenimiento',
		formUrl: '/mantenimiento.html'
	},
	prestamos: {
		title: 'Historial de Prestamo de Equipo',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/prestamos',
		formUrl: '/prestamos.html'
	},
	refrendo: {
		title: 'Historial de Refrendo de Credencial',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/refrendo',
		formUrl: '/refrendo.html'
	},
	resguardo: {
		title: 'Historial de Resguardo de Equipos',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/resguardo',
		formUrl: '/resguardo.html'
	},
	respaldo: {
		title: 'Historial de Respaldo de Datos',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/respaldo',
		formUrl: '/respaldo.html'
	},
	ligas_eventos: {
		title: 'Historial de Registro de Ligas en Linea',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/ligas_eventos',
		formUrl: '/ligas_eventos.html'
	},
	salidas: {
		title: 'Historial de Vale de Salidas',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/salidas',
		formUrl: '/salidas.html'
	},
	resguardo_inventario: {
		title: 'Historial de Resguardo de Inventario',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/resguardo_inventario',
		formUrl: '/resguardo_inventario.html'
	},
	inventario: {
		title: 'Historial de Inventario',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/modulos/inventario',
		formUrl: '/inventario.html',
		groupByResponsible: true
	},
	toners: {
		title: 'Historial de Requisicion de Toner',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/toners',
		formUrl: '/toners.html'
	},
	correo: {
		title: 'Historial de Solicitud de Correo Electronico',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/correos',
		formUrl: '/correo.html'
	},
	usuarios: {
		title: 'Historial de Atencion a Usuarios',
		subtitle: 'Consulta los registros guardados, filtra por texto o por fecha y vuelve al formulario cuando lo necesites.',
		apiUrl: '/api/usuarios',
		formUrl: '/usuarios.html'
	}
};

const historyTitle = document.getElementById('history-title');
const historySubtitle = document.getElementById('history-subtitle');
const historyFormLink = document.getElementById('history-form-link');
const historySearch = document.getElementById('history-search');
const historyFrom = document.getElementById('history-from');
const historyTo = document.getElementById('history-to');
const historyResetBtn = document.getElementById('history-reset-btn');
const historyCount = document.getElementById('history-count');
const historyLastDate = document.getElementById('history-last-date');
const historyTableHead = document.getElementById('history-table-head');
const historyTableBody = document.getElementById('history-table-body');

const moduleName = new URLSearchParams(window.location.search).get('modulo') || 'prestamos';
const config = HISTORY_CONFIG[moduleName];

const INVENTORY_COLUMNS = [
	'codigoInventario',
	'descripcion',
	'categoria',
	'cantidad',
	'area',
	'fechaRegistro',
	'estatus',
	'observaciones'
];

let records = [];
let visibleColumns = [];

function humanizeKey(key) {
	const normalizedKey = String(key).toLowerCase().replace(/[_-]+/g, '');
	const keyTranslations = {
		id: 'ID',
		createdat: 'Creado el',
		updatedat: 'Actualizado el',
		createdby: 'Creado por',
		updatedby: 'Actualizado por',
		date: 'Fecha',
		createddate: 'Fecha de creacion',
		updateddate: 'Fecha de actualizacion',
		adapter: 'Adaptador',
		pointer: 'Apuntador',
		headphones: 'Audifonos',
		classroom: 'Aula',
		speakers: 'Bocinas'
	};

	if (keyTranslations[normalizedKey]) {
		return keyTranslations[normalizedKey];
	}

	return String(key)
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^./, (char) => char.toUpperCase());
}

function toDisplayValue(value) {
	if (value === null || value === undefined || value === '') {
		return '-';
	}

	if (Array.isArray(value)) {
		return value.map(toDisplayValue).filter((item) => item !== '-').join(', ') || '-';
	}

	if (typeof value === 'boolean') {
		return value ? 'Sí' : 'No';
	}

	if (typeof value === 'object') {
		return JSON.stringify(value);
	}

	return String(value);
}

function escapeHtml(value) {
	return String(value)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#039;');
}

function normalizeText(value) {
	return toDisplayValue(value).toLowerCase();
}

function parseDate(value) {
	if (!value) {
		return null;
	}

	const normalized = String(value).replace(' ', 'T');
	const date = new Date(normalized);
	return Number.isNaN(date.getTime()) ? null : date;
}

function getRecordDate(record) {
	const preferredKeys = [
		'createdAt',
		'updatedAt',
		'created_at',
		'updated_at',
		'fecha',
		'fechaSolicitud',
		'fechaPrestamo',
		'fechaEntrega',
		'fechaAtencion',
		'fechaRegistro'
	];

	for (const key of preferredKeys) {
		if (record[key]) {
			return record[key];
		}
	}

	const fallbackKey = Object.keys(record).find((item) => item.toLowerCase().includes('fecha') || item.toLowerCase().includes('date'));
	return fallbackKey ? record[fallbackKey] : '';
}

function formatDateTime(value) {
	const date = parseDate(value);
	if (!date) {
		return toDisplayValue(value);
	}

	return new Intl.DateTimeFormat('es-MX', {
		dateStyle: 'medium',
		timeStyle: 'short'
	}).format(date);
}

function getVisibleColumns(items) {
	const priority = ['id', 'createdAt', 'updatedAt', 'created_at', 'updated_at'];
	const keys = new Set();

	items.forEach((record) => {
		Object.keys(record).forEach((key) => keys.add(key));
	});

	return Array.from(keys).sort((left, right) => {
		const leftPriority = priority.indexOf(left);
		const rightPriority = priority.indexOf(right);
		if (leftPriority !== -1 || rightPriority !== -1) {
			if (leftPriority === -1) return 1;
			if (rightPriority === -1) return -1;
			return leftPriority - rightPriority;
		}
		return humanizeKey(left).localeCompare(humanizeKey(right), 'es');
	});
}

function getInventoryGroups(items) {
	const groups = new Map();

	items.forEach((record) => {
		const responsible = String(record.responsable || 'Sin responsable').trim() || 'Sin responsable';
		if (!groups.has(responsible)) {
			groups.set(responsible, []);
		}
		groups.get(responsible).push(record);
	});

	return Array.from(groups.entries())
		.map(([responsible, groupRecords]) => ({
			responsible,
			records: groupRecords.sort((left, right) => {
				const rightDate = parseDate(getRecordDate(right));
				const leftDate = parseDate(getRecordDate(left));
				if (!leftDate && !rightDate) return 0;
				if (!leftDate) return 1;
				if (!rightDate) return -1;
				return rightDate - leftDate;
			}),
			count: groupRecords.length,
			areas: Array.from(new Set(groupRecords.map((record) => String(record.area || '').trim()).filter(Boolean))),
			latestDate: groupRecords
				.map((record) => parseDate(getRecordDate(record)))
				.filter(Boolean)
				.sort((left, right) => right - left)[0] || null
		}))
		.sort((left, right) => {
			if (!left.latestDate && !right.latestDate) return left.responsible.localeCompare(right.responsible, 'es');
			if (!left.latestDate) return 1;
			if (!right.latestDate) return -1;
			return right.latestDate - left.latestDate;
		});
}

function recordMatchesFilters(record) {
	const searchValue = (historySearch?.value || '').trim().toLowerCase();
	const fromValue = historyFrom?.value || '';
	const toValue = historyTo?.value || '';

	if (searchValue) {
		const searchableText = Object.values(record).map(normalizeText).join(' ');
		if (!searchableText.includes(searchValue)) {
			return false;
		}
	}

	const recordDate = parseDate(getRecordDate(record));
	if (fromValue || toValue) {
		if (!recordDate) {
			return false;
		}

		if (fromValue) {
			const fromDate = new Date(`${fromValue}T00:00:00`);
			if (recordDate < fromDate) {
				return false;
			}
		}

		if (toValue) {
			const toDate = new Date(`${toValue}T23:59:59.999`);
			if (recordDate > toDate) {
				return false;
			}
		}
	}

	return true;
}

function getDeleteUrl(recordId) {
	if (!config || !config.apiUrl) {
		return '';
	}
	return `${config.apiUrl}/${recordId}`;
}

async function deleteRecord(recordId) {
	if (!recordId) {
		alert('No se pudo identificar el registro a eliminar.');
		return;
	}

	const confirmed = window.confirm('Desea eliminar este registro del historial? Esta accion no se puede deshacer.');
	if (!confirmed) {
		return;
	}

	try {
		const response = await fetch(getDeleteUrl(recordId), { method: 'DELETE' });
		const payload = await response.json();
		if (!response.ok || !payload.ok) {
			throw new Error(payload.message || 'No se pudo eliminar el registro');
		}

		records = records.filter((record) => Number(record.id) !== Number(recordId));
		refreshView();
	} catch (error) {
		alert(`Error al eliminar: ${error.message}`);
	}
}

function renderTable(filteredRecords) {
	if (!historyTableHead || !historyTableBody) {
		return;
	}

	if (config?.groupByResponsible) {
		if (filteredRecords.length === 0) {
			historyTableHead.innerHTML = `<tr>${INVENTORY_COLUMNS.map((column) => `<th>${humanizeKey(column)}</th>`).join('')}<th>Acciones</th></tr>`;
			historyTableBody.innerHTML = '<tr><td class="history-empty" colspan="9">No hay registros para mostrar.</td></tr>';
			return;
		}

		const groupedRecords = getInventoryGroups(filteredRecords);
		historyTableHead.innerHTML = `<tr>${INVENTORY_COLUMNS.map((column) => `<th>${humanizeKey(column)}</th>`).join('')}<th>Acciones</th></tr>`;
		historyTableBody.innerHTML = groupedRecords.map((group) => {
			const areaLabel = group.areas.length === 0 ? 'Sin area' : group.areas.length === 1 ? group.areas[0] : 'Multiples areas';
			const groupHeader = `<tr class="history-group-row"><td colspan="9"><strong>${escapeHtml(group.responsible)}</strong> · ${group.count} objeto(s) · ${escapeHtml(areaLabel)}</td></tr>`;
			const groupRows = group.records.map((record) => {
				const rowCells = INVENTORY_COLUMNS.map((column) => {
					const value = record[column];
					const displayValue = column.toLowerCase().includes('fecha') || column.toLowerCase().includes('date')
						? formatDateTime(value)
						: toDisplayValue(value);
					return `<td>${escapeHtml(displayValue)}</td>`;
				}).join('');

				const actionCell = `<td><button type="button" class="history-delete-btn" data-action="delete" data-id="${record.id}" title="Eliminar registro"><i class="bx bx-trash"></i> Eliminar</button></td>`;
				return `<tr>${rowCells}${actionCell}</tr>`;
			}).join('');
			return groupHeader + groupRows;
		}).join('');
		return;
	}

	if (filteredRecords.length === 0) {
		historyTableHead.innerHTML = '';
		historyTableBody.innerHTML = '<tr><td class="history-empty" colspan="1">No hay registros para mostrar.</td></tr>';
		return;
	}

	historyTableHead.innerHTML = `<tr>${visibleColumns.map((column) => `<th>${humanizeKey(column)}</th>`).join('')}<th>Acciones</th></tr>`;
	historyTableBody.innerHTML = filteredRecords.map((record) => {
		const rowCells = visibleColumns.map((column) => {
			const value = record[column];
			const displayValue = column.toLowerCase().includes('fecha') || column.toLowerCase().includes('date') || column === 'createdAt' || column === 'updatedAt' || column === 'created_at' || column === 'updated_at'
				? formatDateTime(value)
				: toDisplayValue(value);
			return `<td>${escapeHtml(displayValue)}</td>`;
		}).join('');

		const actionCell = `<td><button type="button" class="history-delete-btn" data-action="delete" data-id="${record.id}" title="Eliminar registro"><i class="bx bx-trash"></i> Eliminar</button></td>`;
		return `<tr>${rowCells}${actionCell}</tr>`;
	}).join('');
}

function updateSummary(filteredRecords) {
	if (historyCount) {
		historyCount.textContent = String(filteredRecords.length);
	}

	if (historyLastDate) {
		const latestDate = filteredRecords
			.map((record) => parseDate(getRecordDate(record)))
			.filter(Boolean)
			.sort((left, right) => right - left)[0];

		historyLastDate.textContent = latestDate ? new Intl.DateTimeFormat('es-MX', {
			dateStyle: 'medium',
			timeStyle: 'short'
		}).format(latestDate) : '-';
	}
}

function refreshView() {
	const filteredRecords = records.filter(recordMatchesFilters);
	renderTable(filteredRecords);
	updateSummary(filteredRecords);
}

function setUpPage() {
	if (!config) {
		historyTitle.textContent = 'Historial no disponible';
		historySubtitle.textContent = 'No se encontro configuracion para este formulario.';
		if (historyFormLink) {
			historyFormLink.setAttribute('hidden', 'hidden');
		}
		if (historyTableBody) {
			historyTableBody.innerHTML = '<tr><td class="history-empty">Formulario no reconocido.</td></tr>';
		}
		return false;
	}

	historyTitle.textContent = config.title;
	historySubtitle.textContent = config.subtitle;
	if (historyFormLink) {
		historyFormLink.setAttribute('href', config.formUrl);
	}
	return true;
}

async function loadRecords() {
	try {
		const response = await fetch(config.apiUrl, { cache: 'no-store' });
		const payload = await response.json();
		if (!response.ok || !payload.ok) {
			throw new Error(payload.message || 'No se pudieron cargar los registros');
		}

		records = Array.isArray(payload.data) ? payload.data : [];
		visibleColumns = config?.groupByResponsible ? INVENTORY_COLUMNS : getVisibleColumns(records);
	} catch (error) {
		records = [];
		visibleColumns = config?.groupByResponsible ? INVENTORY_COLUMNS : ['id'];
		console.error('No se pudo cargar el historial', error);
	}
}

if (setUpPage()) {
	loadRecords().then(refreshView);

	if (historySearch) {
		historySearch.addEventListener('input', refreshView);
	}

	if (historyFrom) {
		historyFrom.addEventListener('change', refreshView);
	}

	if (historyTo) {
		historyTo.addEventListener('change', refreshView);
	}

	if (historyResetBtn) {
		historyResetBtn.addEventListener('click', () => {
			if (historySearch) {
				historySearch.value = '';
			}
			if (historyFrom) {
				historyFrom.value = '';
			}
			if (historyTo) {
				historyTo.value = '';
			}
			refreshView();
		});
	}

	if (historyTableBody) {
		historyTableBody.addEventListener('click', (event) => {
			const button = event.target.closest('button[data-action="delete"][data-id]');
			if (!button) {
				return;
			}

			deleteRecord(Number(button.dataset.id));
		});
	}
}
