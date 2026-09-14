require("dotenv").config();
const express = require("express");
const fs = require("fs");
const path = require("path");
const { nanoid } = require("nanoid");
const { GoogleGenerativeAI } = require("@google/generative-ai");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "data", "projects.json");
const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-2.0-flash";

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

// ---------- tiny JSON "database" ----------
function loadProjects() {
  try {
    const raw = fs.readFileSync(DB_PATH, "utf-8");
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}
function saveProjects(projects) {
  fs.writeFileSync(DB_PATH, JSON.stringify(projects, null, 2));
}

// ---------- Gemini helpers ----------
function getModel() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    const err = new Error(
      "GEMINI_API_KEY is missing. Add it to your .env file (copy .env.example to .env first)."
    );
    err.isConfigError = true;
    throw err;
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({ model: MODEL_NAME });
}

const BASE_INSTRUCTIONS = `You are an expert front-end web developer AI embedded in a website builder tool.

Your job: given a user's description, generate a COMPLETE, SINGLE-FILE, SELF-CONTAINED HTML document
that is a polished, modern, production-quality website.

Hard rules:
- Output ONLY raw HTML. No markdown code fences, no backticks, no explanations, no comments about what you did.
- The response must start with <!DOCTYPE html> and be a single valid HTML file.
- All CSS must be inline in a <style> tag in the <head>. All JS must be inline in a <script> tag.
- Do NOT reference any external files, local images, or relative paths that won't exist.
- You MAY use: Google Fonts <link> tags, Unsplash source URLs (https://images.unsplash.com/... or https://source.unsplash.com/...) for photos, and inline SVG for icons/logos.
- Make it visually polished: good typography, spacing, color palette, subtle animations/transitions, responsive layout (mobile-friendly), and realistic placeholder content relevant to the request (not lorem ipsum walls of text).
- Include working navigation (smooth scroll anchor links) if there are multiple sections.
- Keep interactive JS lightweight (vanilla JS only, no external JS libraries/CDNs unless absolutely necessary).`;

function extractHtml(rawText) {
  let text = rawText.trim();
  // Strip markdown fences if the model adds them despite instructions
  text = text.replace(/^```(?:html)?/i, "").replace(/```$/, "").trim();
  const start = text.indexOf("<!DOCTYPE");
  const startLower = start === -1 ? text.toLowerCase().indexOf("<html") : start;
  if (startLower > 0) {
    text = text.slice(startLower);
  }
  return text;
}

async function generateNewSite(prompt, image) {
  const model = getModel();
  const parts = [{ text: BASE_INSTRUCTIONS }];

  if (image && image.base64 && image.mimeType) {
    parts.push({
      inlineData: {
        data: image.base64,
        mimeType: image.mimeType,
      },
    });
    parts.push({
      text: `Use the attached image as visual/style/content reference (e.g. layout, branding, product photo, or design inspiration) for the website. User's request: "${prompt}"\n\nGenerate the full HTML document now.`,
    });
  } else {
    parts.push({
      text: `User's website request: "${prompt}"\n\nGenerate the full HTML document now.`,
    });
  }

  const result = await model.generateContent(parts);
  const text = result.response.text();
  return extractHtml(text);
}

async function refineSite(currentHtml, instruction) {
  const model = getModel();
  const result = await model.generateContent([
    { text: BASE_INSTRUCTIONS },
    {
      text: `Here is the CURRENT full HTML of the website:\n\n${currentHtml}\n\n---\n\nThe user now wants this change applied:\n"${instruction}"\n\nReturn the COMPLETE UPDATED HTML document (the whole file, not a diff/snippet) with the change applied. Keep everything else that still makes sense intact.`,
    },
  ]);
  const text = result.response.text();
  return extractHtml(text);
}

// ---------- API routes ----------

// List all projects (summary only, no full html to keep payload small)
app.get("/api/projects", (req, res) => {
  const projects = loadProjects();
  const summaries = projects
    .map((p) => ({ id: p.id, name: p.name, prompt: p.prompt, createdAt: p.createdAt }))
    .sort((a, b) => b.createdAt - a.createdAt);
  res.json(summaries);
});

// Get a single project (full data incl. html + chat history)
app.get("/api/projects/:id", (req, res) => {
  const projects = loadProjects();
  const project = projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  res.json(project);
});

// Create a new project from an initial prompt
app.post("/api/projects", async (req, res) => {
  const { prompt, image } = req.body;
  if ((!prompt || !prompt.trim()) && !image) {
    return res.status(400).json({ error: "Prompt or image is required" });
  }
  try {
    const html = await generateNewSite((prompt || "").trim(), image);
    const projects = loadProjects();
    const project = {
      id: nanoid(10),
      name: deriveName(prompt || "Image-based website"),
      prompt: (prompt || "").trim(),
      html,
      chat: [
        { role: "user", text: (prompt || "").trim() || "(uploaded a reference image)" },
        { role: "ai", text: "I've built your website. Ask me for any changes and I'll update it live." },
      ],
      createdAt: Date.now(),
    };
    projects.push(project);
    saveProjects(projects);
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(err.isConfigError ? 400 : 500).json({ error: err.message || "Generation failed" });
  }
});

// Send a follow-up chat message to refine an existing project
app.post("/api/projects/:id/chat", async (req, res) => {
  const { message } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: "Message is required" });
  }
  const projects = loadProjects();
  const project = projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });

  try {
    const updatedHtml = await refineSite(project.html, message.trim());
    project.html = updatedHtml;
    project.chat.push({ role: "user", text: message.trim() });
    project.chat.push({ role: "ai", text: "Done! I've updated the live preview." });
    saveProjects(projects);
    res.json(project);
  } catch (err) {
    console.error(err);
    res.status(err.isConfigError ? 400 : 500).json({ error: err.message || "Update failed" });
  }
});

// Delete a project
app.delete("/api/projects/:id", (req, res) => {
  let projects = loadProjects();
  const exists = projects.some((p) => p.id === req.params.id);
  if (!exists) return res.status(404).json({ error: "Project not found" });
  projects = projects.filter((p) => p.id !== req.params.id);
  saveProjects(projects);
  res.json({ ok: true });
});

// Rename a project
app.patch("/api/projects/:id", (req, res) => {
  const { name } = req.body;
  const projects = loadProjects();
  const project = projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  if (name && name.trim()) project.name = name.trim();
  saveProjects(projects);
  res.json(project);
});

// Export the generated site as a downloadable .html file
app.get("/api/projects/:id/export", (req, res) => {
  const projects = loadProjects();
  const project = projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const filename = `${project.name.replace(/[^a-z0-9\-_]+/gi, "-").toLowerCase()}.html`;
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Type", "text/html");
  res.send(project.html);
});

// LIVE PREVIEW / TEST SERVER - serves the actual generated site as a real page
app.get("/preview/:id", (req, res) => {
  const projects = loadProjects();
  const project = projects.find((p) => p.id === req.params.id);
  if (!project) return res.status(404).send("<h1>Project not found</h1>");
  res.setHeader("Content-Type", "text/html");
  res.send(project.html);
});

function deriveName(prompt) {
  const words = prompt.trim().split(/\s+/).slice(0, 5).join(" ");
  return words.length > 40 ? words.slice(0, 40) + "..." : words;
}

app.listen(PORT, () => {
  console.log(`\n  🚀 Gemini Website Builder running at http://localhost:${PORT}\n`);
});
