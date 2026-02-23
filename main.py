import json
import os
import uuid
from pathlib import Path

import httpx
import PyPDF2
import io
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

app = FastAPI()

# In-memory document storage: session_id -> document_text
documents: dict[str, str] = {}

GROQ_BASE = "https://api.groq.com/openai/v1"
MODEL = "llama-3.3-70b-versatile"

SYSTEM_PROMPT = """You are a document analysis assistant. You answer questions strictly based on the provided document content.
If the answer cannot be found in the document, say "I couldn't find the answer to that in the document."
Do not use any outside knowledge. Only reference information explicitly present in the document.
Be concise and cite relevant parts of the document when possible."""


def extract_text(filename: str, content: bytes) -> str:
    suffix = Path(filename).suffix.lower()
    if suffix in (".txt", ".md"):
        return content.decode("utf-8")
    if suffix == ".pdf":
        reader = PyPDF2.PdfReader(io.BytesIO(content))
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    raise ValueError(f"Unsupported file type: {suffix}")


@app.post("/upload")
async def upload(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(400, "No filename provided")
    suffix = Path(file.filename).suffix.lower()
    if suffix not in (".txt", ".md", ".pdf"):
        raise HTTPException(400, f"Unsupported file type: {suffix}. Use .txt, .md, or .pdf")

    content = await file.read()
    try:
        text = extract_text(file.filename, content)
    except Exception as e:
        raise HTTPException(400, f"Failed to extract text: {e}")

    if not text.strip():
        raise HTTPException(400, "Document appears to be empty")

    session_id = uuid.uuid4().hex
    documents[session_id] = text
    return {"session_id": session_id, "filename": file.filename, "char_count": len(text)}


class AskRequest(BaseModel):
    session_id: str
    question: str


@app.post("/ask")
async def ask(req: AskRequest):
    doc_text = documents.get(req.session_id)
    if not doc_text:
        raise HTTPException(404, "Session not found. Please upload a document first.")

    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(500, "GROQ_API_KEY environment variable not set.")

    user_message = f"""<document>
{doc_text}
</document>

Question: {req.question}"""

    async def stream():
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream(
                "POST",
                f"{GROQ_BASE}/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": MODEL,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": user_message},
                    ],
                    "stream": True,
                    "max_tokens": 2048,
                },
            ) as response:
                if response.status_code != 200:
                    body = await response.aread()
                    yield f"data: {json.dumps({'text': f'Groq API error {response.status_code}: {body.decode()}'})}\n\n"
                    return
                async for line in response.aiter_lines():
                    line = line.strip()
                    if not line.startswith("data: "):
                        continue
                    payload = line[6:]
                    if payload == "[DONE]":
                        break
                    try:
                        chunk = json.loads(payload)
                        delta = chunk["choices"][0]["delta"].get("content", "")
                        if delta:
                            yield f"data: {json.dumps({'text': delta})}\n\n"
                    except (json.JSONDecodeError, KeyError, IndexError):
                        pass
        yield "data: [DONE]\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")


# Serve index.html at root
@app.get("/")
async def root():
    return HTMLResponse((Path(__file__).parent / "static" / "index.html").read_text())


# Serve other static files
app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
