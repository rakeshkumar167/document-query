const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
const uploadArea = document.getElementById("upload-area");
const chatArea = document.getElementById("chat-area");
const inputBar = document.getElementById("input-bar");
const messages = document.getElementById("messages");
const questionInput = document.getElementById("question-input");
const sendBtn = document.getElementById("send-btn");
const fileNameEl = document.getElementById("file-name");

let sessionId = null;
let isStreaming = false;

// File upload handlers
dropzone.addEventListener("click", () => fileInput.click());

dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
});

dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("drag-over");
});

dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
});

fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) uploadFile(file);
});

async function uploadFile(file) {
    const formData = new FormData();
    formData.append("file", file);

    dropzone.querySelector("p").textContent = "Uploading...";

    try {
        const res = await fetch("/upload", { method: "POST", body: formData });
        const data = await res.json();

        if (!res.ok) {
            dropzone.querySelector("p").textContent = data.detail || "Upload failed";
            return;
        }

        sessionId = data.session_id;
        fileNameEl.textContent = data.filename;
        fileNameEl.classList.add("visible");

        uploadArea.classList.add("hidden");
        chatArea.classList.remove("hidden");
        inputBar.classList.remove("hidden");

        addMessage("system", `Loaded "${data.filename}" (${(data.char_count).toLocaleString()} characters). Ask me anything about it.`);
        questionInput.focus();
    } catch {
        dropzone.querySelector("p").textContent = "Upload failed. Is the server running?";
    }
}

// Chat handlers
sendBtn.addEventListener("click", sendQuestion);
questionInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendQuestion();
    }
});

async function sendQuestion() {
    const question = questionInput.value.trim();
    if (!question || isStreaming || !sessionId) return;

    questionInput.value = "";
    addMessage("user", question);

    const assistantEl = addMessage("assistant", "");
    assistantEl.classList.add("loading-dots");
    isStreaming = true;
    sendBtn.disabled = true;

    try {
        const res = await fetch("/ask", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId, question }),
        });

        if (!res.ok) {
            const err = await res.json();
            assistantEl.textContent = err.detail || "Error getting response.";
            assistantEl.classList.remove("loading-dots");
            isStreaming = false;
            sendBtn.disabled = false;
            return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullText = "";

        assistantEl.classList.remove("loading-dots");

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split("\n");

            for (const line of lines) {
                if (!line.startsWith("data: ")) continue;
                const payload = line.slice(6).trim();
                if (payload === "[DONE]") break;

                try {
                    const json = JSON.parse(payload);
                    if (json.text) {
                        fullText += json.text;
                        assistantEl.innerHTML = renderMarkdown(fullText);
                        scrollToBottom();
                    }
                } catch {
                    // skip unparseable lines
                }
            }
        }

        if (!fullText) {
            assistantEl.textContent = "No response received. Is Ollama running?";
        }
    } catch {
        assistantEl.textContent = "Connection error. Is the server running?";
        assistantEl.classList.remove("loading-dots");
    }

    isStreaming = false;
    sendBtn.disabled = false;
}

function addMessage(role, text) {
    const el = document.createElement("div");
    el.className = `message ${role}`;
    if (text) {
        el.innerHTML = role === "system" ? text : renderMarkdown(text);
    }
    messages.appendChild(el);
    scrollToBottom();
    return el;
}

function scrollToBottom() {
    chatArea.scrollTop = chatArea.scrollHeight;
}

// Basic markdown rendering
function renderMarkdown(text) {
    let html = escapeHtml(text);

    // Code blocks
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, "<pre><code>$2</code></pre>");

    // Inline code
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

    // Italic
    html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

    // Unordered lists
    html = html.replace(/^[-*] (.+)$/gm, "<li>$1</li>");
    html = html.replace(/((?:<li>.*<\/li>\n?)+)/g, "<ul>$1</ul>");

    // Numbered lists
    html = html.replace(/^\d+\. (.+)$/gm, "<li>$1</li>");

    // Paragraphs (double newline)
    html = html.replace(/\n\n/g, "</p><p>");
    html = `<p>${html}</p>`;

    // Single newlines to <br> (but not inside pre)
    html = html.replace(/(?<!<\/pre>)\n(?!<pre>)/g, "<br>");

    // Clean up empty paragraphs
    html = html.replace(/<p>\s*<\/p>/g, "");

    return html;
}

function escapeHtml(text) {
    const el = document.createElement("div");
    el.textContent = text;
    return el.innerHTML;
}
