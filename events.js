const menusItemsDropDown = document.querySelectorAll('.menu-item-dropdown');
const menusItemsStatic = document.querySelectorAll('.menu-item-static');
const sidebar = document.getElementById('sidebar');
const menuBtn = document.getElementById('menu-btn');
const sidebarBtn = document.getElementById('sidebar-btn');
const darkModeBtn = document.getElementById('dark-mode-btn');
const userNameElement = document.querySelector('.user-data .name');
const userRoleElement = document.querySelector('.user-data .role');
const userPhotoElement = document.querySelector('.user-img img');
const footerMenu = document.querySelector('.footer .menu');
const DARK_MODE_STORAGE_KEY = 'eahnm-dark-mode';

document.body.classList.add('sidebar-user-loading');

function applyDarkModePreference() {
    try {
        const savedMode = localStorage.getItem(DARK_MODE_STORAGE_KEY);
        if (savedMode === 'enabled') {
            document.body.classList.add('dark-mode');
        } else {
            document.body.classList.remove('dark-mode');
        }
    } catch (_) {
        // Ignore storage access issues (private mode/restrictions).
    }
}

applyDarkModePreference();

if (darkModeBtn) {
    darkModeBtn.addEventListener('click', () => {
        const isDarkModeEnabled = document.body.classList.toggle('dark-mode');
        try {
            localStorage.setItem(DARK_MODE_STORAGE_KEY, isDarkModeEnabled ? 'enabled' : 'disabled');
        } catch (_) {
            // Ignore storage access issues (private mode/restrictions).
        }
    });
}

if (sidebarBtn) {
    sidebarBtn.addEventListener('click', () => {
        document.body.classList.toggle('sidebar-hidden');
    });
}

if (menuBtn && sidebar) {
    menuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('minimize');
    });
}

menusItemsDropDown.forEach((menuItem) => {
    menuItem.addEventListener('click',() => {
        const subMenu = menuItem.querySelector('.sub-menu');
        const isActive = menuItem.classList.toggle('sub-menu-toggle');
        if (subMenu){
            if(isActive){
                subMenu.style.height = `${subMenu.scrollHeight + 6}px`;
                subMenu.style.padding = '10px 0';
            } else {
                subMenu.style.height = '0';
                subMenu.style.padding = '0';
            }
        }
        menusItemsDropDown.forEach((item => {
            if(item !== menuItem){
                const otherSubMenu = item.querySelector('.sub-menu');
                if(otherSubMenu){
                    item.classList.remove('sub-menu-toggle');
                    otherSubMenu.style.height = '0';
                    otherSubMenu.style.padding = '0';
                }
            }
        }));
    });
});

menusItemsStatic.forEach((menuItem) => {
    menuItem.addEventListener('mouseenter',() => {
        if(!sidebar || !sidebar.classList.contains('minimize')) return;
        menusItemsDropDown.forEach((item => {
            const subMenu = item.querySelector('.sub-menu');
            if(subMenu){
                item.classList.remove('sub-menu-toggle');
                subMenu.style.height = '0';
                subMenu.style.padding = '0';
            }
        }));
    });
});

function isAuthPage() {
    return window.location.pathname === '/login' || window.location.pathname === '/registro';
}

function getLogoutLink() {
    return document.querySelector('.menu-link .bx-log-out')?.closest('a');
}

function ensureLogoutButton() {
    if (!footerMenu || getLogoutLink()) return;

    const li = document.createElement('li');
    li.className = 'menu-item menu-item-static';
    li.innerHTML = '<a href="#" class="menu-link"><i class="bx bx-log-out"></i><span>Cerrar sesión</span></a>';
    footerMenu.appendChild(li);
}

async function loadCurrentUser() {
    try {
        const response = await fetch('/api/auth/me', { cache: 'no-store' });
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
            if (!isAuthPage()) {
                window.location.href = '/login';
            }
            return;
        }

        if (userNameElement) {
            userNameElement.textContent = payload.user?.name || 'Usuario';
        }

        if (userRoleElement) {
            userRoleElement.textContent = payload.user?.email || 'Usuario autenticado';
        }

        if (userPhotoElement && payload.user?.photo) {
            userPhotoElement.src = payload.user.photo;
        }

        document.body.classList.add('sidebar-user-ready');
        document.body.classList.remove('sidebar-user-loading');
    } catch (_) {
        if (!isAuthPage()) {
            window.location.href = '/login';
        }
    }
}

function wireLogout() {
    const logoutLink = getLogoutLink();
    if (!logoutLink) return;

    logoutLink.addEventListener('click', async (event) => {
        event.preventDefault();
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
        } finally {
            window.location.href = '/login';
        }
    });
}

if (!isAuthPage()) {
    ensureLogoutButton();
    wireLogout();
    loadCurrentUser();
}
