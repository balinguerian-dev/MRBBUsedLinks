// ==========================================
// CONFIGURATION
// ==========================================
const CLIENT_ID = "906182494496-v4noofdejsdr10n1k7j0luv5vnpn2hl9.apps.googleusercontent.com";
const SCOPES = "https://www.googleapis.com/auth/drive.file";
const DRIVE_FILE_NAME = "mrbb_links.json";

// Default seed links used the very first time mrbb_links.json is created in Drive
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
let driveFileId = null;
let editingIndex = null;
let currentLinks = [...DEFAULT_LINKS];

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

// Render default cards right away (Edit/Delete stay disabled until Drive connects)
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
// GOOGLE IDENTITY INITIALIZATION
// ==========================================
window.onload = () => {
    tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: async (tokenResponse) => {
            if (tokenResponse.error) {
                console.error(tokenResponse);
                syncStatus.textContent = "Auth Error";
                return;
            }
            accessToken = tokenResponse.access_token;
            authBtn.textContent = "Connected";
            authBtn.disabled = true;
            openModalBtn.disabled = false;
            await loadOrCreateDriveFile();
        }
    });
};

authBtn.addEventListener("click", () => {
    tokenClient.requestAccessToken({ prompt: "consent" });
});

// ==========================================
// GOOGLE DRIVE REST API OPERATIONS
// ==========================================
async function loadOrCreateDriveFile() {
    syncStatus.textContent = "Syncing with Drive...";

    try {
        // 1. Search for mrbb_links.json in Google Drive
        const query = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
        const searchRes = await fetch(
            `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const searchData = await searchRes.json();

        if (searchData.files && searchData.files.length > 0) {
            // 2A. File exists -> Download JSON content
            driveFileId = searchData.files[0].id;
            const fileRes = await fetch(
                `https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`,
                { headers: { Authorization: `Bearer ${accessToken}` } }
            );
            currentLinks = await fileRes.json();
            renderLinks(currentLinks);
            syncStatus.textContent = "Synced with Google Drive";
        } else {
            // 2B. File does not exist -> Create it with default links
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

    const res = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
        {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
            body: form
        }
    );
    const data = await res.json();
    driveFileId = data.id;
}

async function updateDriveFile(linksArray) {
    if (!driveFileId || !accessToken) return;
    syncStatus.textContent = "Saving to Drive...";

    try {
        const res = await fetch(
            `https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`,
            {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(linksArray, null, 2)
            }
        );

        if (res.ok) {
            syncStatus.textContent = "Saved to Google Drive";
        } else {
            syncStatus.textContent = "Error Saving";
        }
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
