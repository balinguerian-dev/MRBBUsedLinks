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
let currentLinks = [...DEFAULT_LINKS];

const authBtn = document.getElementById("auth-btn");
const openModalBtn = document.getElementById("open-modal-btn");
const syncStatus = document.getElementById("sync-status");
const linksContainer = document.getElementById("tool-links-container");

const modal = document.getElementById("add-modal");
const closeModalBtn = document.getElementById("close-modal-btn");
const addLinkForm = document.getElementById("add-link-form");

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
    if (!driveFileId) return;
    syncStatus.textContent = "Saving to Drive...";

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
}

// ==========================================
// UI RENDERING & MODAL HANDLERS
// ==========================================
function renderLinks(links) {
    linksContainer.innerHTML = "";
    links.forEach((link) => {
        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.target = "_blank";
        anchor.className = "tool-link";

        // Automatically use Google's favicon service if no custom icon path is provided
        let iconSrc = link.icon;
        if (!iconSrc || iconSrc.trim() === "") {
            try {
                const domain = new URL(link.url).hostname;
                iconSrc = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
            } catch {
                iconSrc = "images/icons/Logo1.ico";
            }
        }

        const img = document.createElement("img");
        img.src = iconSrc;
        img.alt = link.name;

        anchor.appendChild(img);
        anchor.appendChild(document.createTextNode(` ${link.name}`));
        linksContainer.appendChild(anchor);
    });
}

openModalBtn.addEventListener("click", () => {
    modal.classList.remove("hidden");
});

closeModalBtn.addEventListener("click", () => {
    modal.classList.add("hidden");
    addLinkForm.reset();
});

addLinkForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("link-name").value.trim();
    const url = document.getElementById("link-url").value.trim();
    const icon = document.getElementById("link-icon").value.trim();

    if (!name || !url) return;

    currentLinks.push({ name, url, icon });
    renderLinks(currentLinks);

    modal.classList.add("hidden");
    addLinkForm.reset();

    await updateDriveFile(currentLinks);
});
