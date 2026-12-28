// ==========================================
// CONFIGURATION
// ==========================================
const CLIENT_ID = "906182494496-v4noofdejsdr10n1k7j0luv5vnpn2hl9.apps.googleusercontent.com";
const SCOPES = "https://www.googleapis.com/auth/drive.file";
const DRIVE_FILE_NAME = "mrbb_links.json";

const TOKEN_STORAGE_KEY = "mrbb_gdrive_token";
const EXPIRY_STORAGE_KEY = "mrbb_gdrive_expiry";
const FILE_ID_STORAGE_KEY = "mrbb_gdrive_file_id";

const DEFAULT_LINKS = [
    { name: "Gemini", url: "https://gemini.google.com/app", icon: "images/logo/Gemini.png" },
    { name: "Grok", url: "http://grok.com", icon: "images/logo/Grok.png" },
    { name: "ChatGPT", url: "https://chatgpt.com/", icon: "images/logo/ChatGPT.png" },
    { name: "DeepSeek", url: "https://chat.deepseek.com/", icon: "images/logo/DeepSeek.png" },
    { name: "Copilot", url: "https://copilot.microsoft.com/chats", icon: "images/logo/Copilot.png" },
    { name: "Claude", url: "https://claude.ai/new", icon: "images/logo/Claude.png" },
    { name: "Magnific", url: "https://www.magnific.com/app", icon: "images/logo/Magnific.png" },
    { name: "Gamma", url: "https://gamma.app/", icon: "images/logo/Gamma.png" },
    { name: "Typecast", url: "https://typecast.ai/", icon: "images/logo/Typecast.png" }
];

// ==========================================
// STATE & DOM ELEMENTS
// ==========================================
let tokenClient;
let accessToken = null;
let driveFileId = sessionStorage.getItem(FILE_ID_STORAGE_KEY) || null;
let editingIndex = null;
let currentLinks = [...DEFAULT_LINKS];
let pendingDriveAction = null;

const authBtn = document.getElementById("auth-btn");
const openModalBtn = document.getElementById("open-modal-btn");
const syncStatus = document.getElementById("sync-status");
const linksContainer = document.getElementById("tool-links-container");

const modal = document.getElementById("add-modal");
const modalTitle = document.getElementById("modal-title");
const saveLinkBtn = document.getElementById("save-link-btn");
const closeModalBtn = document.getElementById("close-modal-btn");
const addLinkForm = document.getElementById("add-link-form");

const linkNameInput = document.getElementById("link-name");
const linkUrlInput = document.getElementById("link-url");
const linkIconInput = document.getElementById("link-icon");

renderLinks(currentLinks);

// ==========================================
// THEME TOGGLE (LIGHT / DARK)
// ==========================================
const THEME_STORAGE_KEY = "mrbb_theme";
const themeToggleBtn = document.getElementById("theme-toggle-btn");

function applyTheme(theme) {
    const isDark = theme === "dark";
    document.body.classList.toggle("dark-theme", isDark);
    if (themeToggleBtn) {
        themeToggleBtn.textContent = isDark ? "☀️ Light" : "🌙 Dark";
        themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    }
}

applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || "light");

if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("dark-theme") ? "light" : "dark";
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        applyTheme(nextTheme);
    });
}

// ==========================================
// SESSION RESTORE & GOOGLE IDENTITY
// ==========================================
function setConnectedUI(connected) {
    if (!authBtn || !openModalBtn) return;
    if (connected) {
        authBtn.textContent = "Disconnect Drive";
        authBtn.disabled = false;
        authBtn.dataset.connected = "true";
        openModalBtn.disabled = false;
    } else {
        authBtn.textContent = "Connect Google Drive";
        authBtn.disabled = false;
        authBtn.dataset.connected = "false";
        openModalBtn.disabled = true;
    }
    renderLinks(currentLinks);
}

function clearStoredSession() {
    accessToken = null;
    driveFileId = null;
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(EXPIRY_STORAGE_KEY);
    sessionStorage.removeItem(FILE_ID_STORAGE_KEY);
}

function saveStoredSession(token, expiresInSeconds) {
    const expiryTime = Date.now() + (Number(expiresInSeconds || 3600) - 60) * 1000;
    accessToken = token;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    sessionStorage.setItem(EXPIRY_STORAGE_KEY, String(expiryTime));
}

async function isTokenValid(token) {
    try {
        const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user", {
            headers: { Authorization: `Bearer ${token}` }
        });
        return res.ok;
    } catch {
        return false;
    }
}

function requestDriveToken(promptMode = "") {
    if (!tokenClient) return;
    tokenClient.requestAccessToken({ prompt: promptMode });
}

window.addEventListener("load", async () => {
    const initClient = () => {
        if (!window.google?.accounts?.oauth2) return false;
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: CLIENT_ID,
            scope: SCOPES,
            callback: async (tokenResponse) => {
                if (tokenResponse.error) {
                    console.error(tokenResponse);
                    syncStatus.textContent = "Reconnect Needed";
                    setConnectedUI(false);
                    return;
                }
                saveStoredSession(tokenResponse.access_token, tokenResponse.expires_in);
                setConnectedUI(true);
                await loadOrCreateDriveFile();

                if (pendingDriveAction) {
                    const action = pendingDriveAction;
                    pendingDriveAction = null;
                    await action();
                }
            }
        });
        return true;
    };

    // Restore cached session immediately across page refreshes
    const cachedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const cachedExpiry = Number(sessionStorage.getItem(EXPIRY_STORAGE_KEY) || 0);

    if (cachedToken && Date.now() < cachedExpiry) {
        accessToken = cachedToken;
        setConnectedUI(true);
        syncStatus.textContent = "Restoring Drive session...";

        const valid = await isTokenValid(cachedToken);
        if (valid) {
            await loadOrCreateDriveFile();
        } else {
            clearStoredSession();
            setConnectedUI(false);
            syncStatus.textContent = "Session Expired";
        }
    }

    if (!initClient()) {
        const timer = setInterval(() => {
            if (initClient()) clearInterval(timer);
        }, 200);
        setTimeout(() => clearInterval(timer), 8000);
    }
});

authBtn.addEventListener("click", () => {
    if (authBtn.dataset.connected === "true") {
        const currentToken = accessToken;
        clearStoredSession();
        setConnectedUI(false);
        syncStatus.textContent = "Disconnected";
        if (currentToken && window.google?.accounts?.oauth2) {
            google.accounts.oauth2.revoke(currentToken, () => {});
        }
        return;
    }
    requestDriveToken("");
});

// ==========================================
// GOOGLE DRIVE REST API OPERATIONS
// ==========================================
async function driveFetch(url, options = {}, retryOnAuth = true) {
    const headers = {
        ...(options.headers || {}),
        Authorization: `Bearer ${accessToken}`
    };
    const res = await fetch(url, { ...options, headers });

    if (res.status === 401 && retryOnAuth) {
        clearStoredSession();
        setConnectedUI(false);
        syncStatus.textContent = "Refreshing session...";
        pendingDriveAction = () => fetch(url, {
            ...options,
            headers: { ...(options.headers || {}), Authorization: `Bearer ${accessToken}` }
        });
        requestDriveToken("");
        return null;
    }
    return res;
}

async function loadOrCreateDriveFile() {
    syncStatus.textContent = "Syncing with Drive...";

    try {
        if (!driveFileId) {
            const query = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
            const searchRes = await driveFetch(
                `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`
            );
            if (!searchRes) return;
            const searchData = await searchRes.json();

            if (searchData.files && searchData.files.length > 0) {
                driveFileId = searchData.files[0].id;
                sessionStorage.setItem(FILE_ID_STORAGE_KEY, driveFileId);
            }
        }

        if (driveFileId) {
            const fileRes = await driveFetch(
                `https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`
            );
            if (!fileRes) return;
            if (fileRes.status === 404) {
                driveFileId = null;
                sessionStorage.removeItem(FILE_ID_STORAGE_KEY);
                await loadOrCreateDriveFile();
                return;
            }
            currentLinks = await fileRes.json();
            renderLinks(currentLinks);
            syncStatus.textContent = "Synced with Google Drive";
        } else {
            await createDriveFile(DEFAULT_LINKS);
            currentLinks = [...DEFAULT_LINKS];
            renderLinks(currentLinks);
            syncStatus.textContent = "Created mrbb_links.json in Drive";
        }
    } catch (err) {
        console.error("Drive sync failed:", err);
        syncStatus.textContent = "Sync Failed";
    }
}

async function createDriveFile(linksArray) {
    const metadata = {
        name: DRIVE_FILE_NAME,
        mimeType: "application/json"
    };

    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    form.append("file", new Blob([JSON.stringify(linksArray, null, 2)], { type: "application/json" }));

    const res = await driveFetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
        { method: "POST", body: form }
    );
    if (!res) return;
    const data = await res.json();
    driveFileId = data.id;
    sessionStorage.setItem(FILE_ID_STORAGE_KEY, driveFileId);
}

async function updateDriveFile(linksArray) {
    if (!driveFileId || !accessToken) return;
    syncStatus.textContent = "Saving to Drive...";

    try {
        const res = await driveFetch(
            `https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`,
            {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(linksArray, null, 2)
            }
        );
        if (!res) return;
        syncStatus.textContent = res.ok ? "Saved to Google Drive" : "Error Saving";
    } catch (err) {
        console.error("Drive update failed:", err);
        syncStatus.textContent = "Error Saving";
    }
}

// ==========================================
// UI RENDERING & CRUD HANDLERS
// ==========================================
function resolveIcon(link) {
    if (link.icon && link.icon.trim() !== "") {
        return link.icon.trim();
    }
    try {
        const domain = new URL(link.url).hostname;
        return `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
    } catch {
        return "images/icons/Logo1.ico";
    }
}

function renderLinks(links) {
    const isConnected = Boolean(accessToken && driveFileId);
    linksContainer.innerHTML = "";

    links.forEach((link, index) => {
        const card = document.createElement("div");
        card.className = "tool-card";

        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.className = "tool-link";

        const img = document.createElement("img");
        img.src = resolveIcon(link);
        img.alt = link.name;

        anchor.appendChild(img);
        anchor.appendChild(document.createTextNode(` ${link.name}`));

        const actions = document.createElement("div");
        actions.className = "card-actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "card-btn edit-btn";
        editBtn.textContent = "Edit";
        editBtn.disabled = !isConnected;
        editBtn.addEventListener("click", () => openEditModal(index));

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "card-btn delete-btn";
        deleteBtn.textContent = "Delete";
        deleteBtn.disabled = !isConnected;
        deleteBtn.addEventListener("click", () => handleDeleteLink(index));

        actions.appendChild(editBtn);
        actions.appendChild(deleteBtn);

        card.appendChild(anchor);
        card.appendChild(actions);
        linksContainer.appendChild(card);
    });
}

function openAddModal() {
    editingIndex = null;
    if (modalTitle) modalTitle.textContent = "Add New Tool Link";
    if (saveLinkBtn) saveLinkBtn.textContent = "Save to Drive";
    addLinkForm.reset();
    modal.classList.remove("hidden");
}

function openEditModal(index) {
    const link = currentLinks[index];
    if (!link) return;

    editingIndex = index;
    if (modalTitle) modalTitle.textContent = "Edit Tool Link";
    if (saveLinkBtn) saveLinkBtn.textContent = "Update in Drive";
    linkNameInput.value = link.name;
    linkUrlInput.value = link.url;
    linkIconInput.value = link.icon || "";
    modal.classList.remove("hidden");
}

function closeModal() {
    modal.classList.add("hidden");
    addLinkForm.reset();
    editingIndex = null;
}

async function handleDeleteLink(index) {
    const link = currentLinks[index];
    if (!link) return;

    const confirmed = window.confirm(`Delete "${link.name}" from Google Drive?`);
    if (!confirmed) return;

    currentLinks.splice(index, 1);
    renderLinks(currentLinks);
    await updateDriveFile(currentLinks);
}

openModalBtn.addEventListener("click", openAddModal);
closeModalBtn.addEventListener("click", closeModal);

addLinkForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = linkNameInput.value.trim();
    const url = linkUrlInput.value.trim();
    const icon = linkIconInput.value.trim();

    if (!name || !url) return;

    const entry = { name, url, icon };
    if (editingIndex !== null) {
        currentLinks[editingIndex] = entry;
    } else {
        currentLinks.push(entry);
    }

    renderLinks(currentLinks);
    closeModal();
    await updateDriveFile(currentLinks);
});
