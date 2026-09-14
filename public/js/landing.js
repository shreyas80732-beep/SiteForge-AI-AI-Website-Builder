const promptInput = document.getElementById("promptInput");
const sendBtn = document.getElementById("sendBtn");
const attachBtn = document.getElementById("attachBtn");
const imageInput = document.getElementById("imageInput");
const imagePreviewRow = document.getElementById("imagePreviewRow");
const imagePreviewThumb = document.getElementById("imagePreviewThumb");
const removeImageBtn = document.getElementById("removeImageBtn");
const statusText = document.getElementById("statusText");

let uploadedImage = null; // { base64, mimeType }

const statusPhrases = [
  "Analysing your request…",
  "Thinking…",
  "Planning the layout…",
  "Writing code…",
  "Almost there…",
];
let statusInterval = null;

function startStatusCycle() {
  let i = 0;
  statusText.textContent = statusPhrases[0];
  statusInterval = setInterval(() => {
    i = (i + 1) % statusPhrases.length;
    statusText.textContent = statusPhrases[i];
  }, 15000);
}

function stopStatusCycle() {
  clearInterval(statusInterval);
  statusText.textContent = "";
}

document.querySelectorAll(".pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    promptInput.value = pill.dataset.text || pill.textContent;
    promptInput.focus();
  });
});

promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    submitPrompt();
  }
});

attachBtn.addEventListener("click", () => imageInput.click());

imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    alert("Please select an image file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = reader.result; // e.g. "data:image/png;base64,AAAA..."
    const [meta, base64] = dataUrl.split(",");
    const mimeType = meta.match(/data:(.*);base64/)[1];
    uploadedImage = { base64, mimeType };
    imagePreviewThumb.src = dataUrl;
    imagePreviewRow.style.display = "block";
  };
  reader.readAsDataURL(file);
});

removeImageBtn.addEventListener("click", () => {
  uploadedImage = null;
  imageInput.value = "";
  imagePreviewRow.style.display = "none";
});

sendBtn.addEventListener("click", submitPrompt);

async function submitPrompt() {
  const prompt = promptInput.value.trim();
  if (!prompt && !uploadedImage) return;

  sendBtn.disabled = true;
  const originalIcon = sendBtn.innerHTML;
  sendBtn.innerHTML = `<span style="font-size:11px;">...</span>`;
  startStatusCycle();

  try {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: prompt || "Build a website based on the attached reference image.",
        image: uploadedImage,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      stopStatusCycle();
      alert(data.error || "Something went wrong generating your site.");
      sendBtn.disabled = false;
      sendBtn.innerHTML = originalIcon;
      return;
    }
    window.location.href = `/builder.html?id=${data.id}`;
  } catch (err) {
    stopStatusCycle();
    alert("Could not reach the server. Is it running?");
    sendBtn.disabled = false;
    sendBtn.innerHTML = originalIcon;
  }
}