const params = new URLSearchParams(window.location.search);
const projectId = params.get("id");

const projectNameEl = document.getElementById("projectName");
const chatMessages = document.getElementById("chatMessages");
const chatInput = document.getElementById("chatInput");
const chatSendBtn = document.getElementById("chatSendBtn");

const buildingCard = document.getElementById("buildingCard");
const buildingTitle = document.getElementById("buildingTitle");
const buildingSub = document.getElementById("buildingSub");
const errorCard = document.getElementById("errorCard");
const previewWrap = document.getElementById("previewWrap");
const previewFrame = document.getElementById("previewFrame");
const codeView = document.getElementById("codeView");
const codeContent = document.getElementById("codeContent");

const codeBtn = document.getElementById("codeBtn");
const previewBtn = document.getElementById("previewBtn");
const exportBtn = document.getElementById("exportBtn");

let currentProject = null;
let showingCode = false;

if (!projectId) {
  window.location.href = "/";
}

async function loadProject() {
  showBuilding("AI Agent is Building…", "Talking to Gemini and writing your site");
  try {
    const res = await fetch(`/api/projects/${projectId}`);
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || "Project not found.");
      return;
    }
    currentProject = data;
    projectNameEl.textContent = data.name;
    renderChat();
    renderPreview();
  } catch (err) {
    showError("Could not reach the server.");
  }
}

function renderChat() {
  chatMessages.innerHTML = currentProject.chat
    .map((m) =>
      m.role === "user"
        ? `<div class="msg user">${escapeHtml(m.text)}</div>`
        : `<div class="msg ai"><div class="sender">AI</div>${escapeHtml(m.text)}</div>`
    )
    .join("");
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function renderPreview() {
  hideBuilding();
  errorCard.style.display = "none";
  previewFrame.srcdoc = currentProject.html;
  previewWrap.classList.add("visible");
  codeContent.textContent = currentProject.html;
}

function showBuilding(title, sub) {
  previewWrap.classList.remove("visible");
  codeView.classList.remove("visible");
  errorCard.style.display = "none";
  buildingTitle.textContent = title;
  buildingSub.textContent = sub;
  buildingCard.style.display = "block";
}

function hideBuilding() {
  buildingCard.style.display = "none";
}

function showError(message) {
  hideBuilding();
  previewWrap.classList.remove("visible");
  errorCard.style.display = "block";
  errorCard.innerHTML = `<strong>Something went wrong</strong><br/><br/>${escapeHtml(message)}<br/><br/>
    If this mentions a missing API key, add <code>GEMINI_API_KEY</code> to your <code>.env</code> file and restart the server.`;
}

async function sendChatMessage() {
  const message = chatInput.value.trim();
  if (!message) return;

  currentProject.chat.push({ role: "user", text: message });
  renderChat();
  chatInput.value = "";
  chatSendBtn.disabled = true;

  showBuilding("Updating your site…", `Applying: "${message}"`);

  try {
    const res = await fetch(`/api/projects/${projectId}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || "Update failed.");
      chatSendBtn.disabled = false;
      return;
    }
    currentProject = data;
    renderChat();
    renderPreview();
  } catch (err) {
    showError("Could not reach the server.");
  }
  chatSendBtn.disabled = false;
}

chatSendBtn.addEventListener("click", sendChatMessage);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendChatMessage();
});

codeBtn.addEventListener("click", () => {
  showingCode = !showingCode;
  if (showingCode) {
    previewWrap.classList.remove("visible");
    codeView.classList.add("visible");
    codeBtn.textContent = "▣ Preview";
  } else {
    codeView.classList.remove("visible");
    previewWrap.classList.add("visible");
    codeBtn.textContent = "</> Code";
  }
});

previewBtn.addEventListener("click", () => {
  window.open(`/preview/${projectId}`, "_blank");
});

exportBtn.addEventListener("click", () => {
  window.location.href = `/api/projects/${projectId}/export`;
});

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

loadProject();
