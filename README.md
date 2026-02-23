# Document Analyzer

AI-powered document Q&A chat app. Upload a document and ask questions — answers come strictly from the document content.

## Features

- Upload `.txt`, `.md`, or `.pdf` files via drag-and-drop or file picker
- Chat interface with streaming token-by-token responses
- Dark-themed UI with markdown rendering
- Answers grounded strictly in document content

## Tech Stack

- **Backend**: Python + FastAPI
- **Frontend**: Vanilla HTML/CSS/JS
- **LLM**: Groq API (llama-3.3-70b-versatile) — free tier available

## Setup

### Prerequisites

- Python 3.10+
- Groq API key (free at [console.groq.com](https://console.groq.com))

### Install and run

```bash
pip install -r requirements.txt
export GROQ_API_KEY="gsk_..."
python main.py
```

Open [http://localhost:8000](http://localhost:8000) in your browser.

## Usage

1. Drag and drop a document (or click to browse)
2. Ask questions in the chat input
3. Get AI-generated answers based on the document content

## Project Structure

```
document-analyzer/
├── main.py              # FastAPI app (endpoints + Groq integration)
├── requirements.txt     # Python dependencies
├── README.md
└── static/
    ├── index.html       # Chat UI
    ├── style.css        # Styling
    └── script.js        # Frontend logic
```
