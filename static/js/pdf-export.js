async function downloadFormPdf(formName, triggerButton) {
    if (!formName) {
        return;
    }

    const originalText = triggerButton ? triggerButton.innerHTML : '';
    if (triggerButton) {
        triggerButton.disabled = true;
        triggerButton.innerHTML = '<span>Generando...</span>';
    }

    try {
        const response = await fetch(`/api/reportes/formularios/${encodeURIComponent(formName)}/pdf`);
        if (!response.ok) {
            let message = 'No se pudo generar el PDF';
            try {
                const payload = await response.json();
                if (payload && payload.message) {
                    message = payload.message;
                }
            } catch (_) {
                // No-op: fallback message already set.
            }
            throw new Error(message);
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `reporte_${formName}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    } catch (error) {
        alert(`Error al exportar PDF: ${error.message}`);
    } finally {
        if (triggerButton) {
            triggerButton.disabled = false;
            triggerButton.innerHTML = originalText;
        }
    }
}

document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-pdf-form]');
    if (!button) {
        return;
    }

    event.preventDefault();
    const formName = button.getAttribute('data-pdf-form');
    downloadFormPdf(formName, button);
});
