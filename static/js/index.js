// Load dashboard data on page load
document.addEventListener('DOMContentLoaded', function() {
    loadDashboardData();

    // Keep dashboard cards/activity fresh while user stays on the page.
    setInterval(loadDashboardData, 30000);
});

async function loadDashboardData() {
    try {
        const response = await fetch('/api/dashboard', { cache: 'no-store' });
        const data = await response.json();
        
        if (!data.ok) {
            console.error('Error loading dashboard data:', data.message);
            return;
        }
        
        // Update main KPI cards
        const cards = document.querySelectorAll('.card-value');
        if (cards.length >= 3) {
            cards[0].textContent = data.total_registros;
            cards[1].textContent = data.servicios_activos;
            cards[2].textContent = data.prestamos_activos;
        }
        
        // Render alerts
        renderAlerts(data.alertas);
        
        // Render recent activity
        renderActivityLog(data.actividad_reciente);
    } catch (error) {
        console.error('Error fetching dashboard data:', error);
    }
}

function renderAlerts(alerts) {
    const container = document.getElementById('alerts-container');
    if (!container) return;
    
    if (alerts.length === 0) {
        container.innerHTML = '<p class="empty-state">Sin alertas activas</p>';
        return;
    }
    
    container.innerHTML = alerts.map(alert => `
        <div class="alert-item alert-${alert.severidad}">
            <div class="alert-header">
                <i class="bx ${getAlertIcon(alert.tipo)}"></i>
                <h4>${alert.titulo}</h4>
            </div>
            <p class="alert-desc">${alert.descripcion}</p>
        </div>
    `).join('');
}

function renderActivityLog(activity) {
    const container = document.getElementById('activity-container');
    if (!container) return;
    
    if (activity.length === 0) {
        container.innerHTML = '<p class="empty-state">Sin actividad reciente</p>';
        return;
    }
    
    container.innerHTML = activity.map(item => `
        <div class="activity-item">
            <div class="activity-icon ${item.tipo}">
                <i class="bx ${getActivityIcon(item.tipo)}"></i>
            </div>
            <div class="activity-content">
                <p class="activity-desc">${item.descripcion}</p>
                <span class="activity-time">${item.tiempo}</span>
            </div>
        </div>
    `).join('');
}

function getAlertIcon(tipo) {
    const icons = {
        'reporte': 'bxs-file-pdf',
        'prestamos': 'bx-package',
        'mantenimiento': 'bx-wrench'
    };
    return icons[tipo] || 'bx-bell';
}

function getActivityIcon(tipo) {
    const icons = {
        'usuario': 'bx-user',
        'correo': 'bx-envelope',
        'toner': 'bx-package'
    };
    return icons[tipo] || 'bx-file';
}
