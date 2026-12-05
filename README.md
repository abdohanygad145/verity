# Verity

> **Public-security upgrade (staging):** See [SECURITY.md](SECURITY.md) for the exact implemented protections and remaining deployment gates. The new Cloudflare Worker is a separate, undeployed implementation. Existing GitHub Pages does not provide verified Google login or cloud sync. Personal model keys are now session-only unless explicitly saved in the encrypted vault. The local Learning dashboard uses recorded interactive exam choices; it is not a clinical competency assessment. Do not upload identifiable patient data.


One page. No server, no account, no sign-in. Open the file and it works.

---

## Run it

1. Open the `agent-chat-site` folder.
2. Double click `index.html`.
   If the browser blocks something, serve the folder instead:
   ```
   cd agent-chat-site
   python3 -m http.server 8000
   ```
   then open `http://localhost:8000`.

That is all. The first time, the status chip says "Add a key". You paste a key once and it stays in this browser.

The first run shows two short screens: a welcome, then a choice to connect Telegram or pick **Later**. Nothing is required to start chatting. Telegram stays available in **Settings** afterwards; the link only turns on once the server is connected, and the screen says so instead of pretending.

---

## Keys

Open **Settings** and paste a key into the first slot. One key is enough to run.

- Each slot tells you where that key comes from and whether it is free.
- The app files every key in the right place by itself, so you do not need to know which slot belongs to what.
- **Test keys** tells you whether a key works.
- Keys live in this browser's `localStorage`. Nothing is sent anywhere except the API call itself.

Some providers give a free daily allowance. When it runs out, the app moves to another provider by itself instead of stopping.

---

## Files

| File | What it holds |
|---|---|
| `index.html` | Page structure |
| `about.html` | The About page (header and footer link to it) |
| `assets/styles.css` | All styling, colours, responsive rules |
| `assets/app.js` | UI, chat, memory panel, skills, voice, attachments |
| `assets/agent.js` | The one place that talks to a model, plus the memory layer |
| `assets/providers.js` | Provider registry, one object per provider |
| `assets/router.js` | Picks the model and walks the fallback chain |
| `assets/skills.js` | The six skills (editable in the app) |
| `assets/files.js` | Reads PDF, DOCX and images in the browser |
| `assets/search.js` | Web search: Wikipedia and DuckDuckGo with no key, Serper with a key |
| `assets/server.js` | The one seam for server calls (Telegram link). Empty until the server exists |
| `assets/fonts/` | IBM Plex Sans Arabic, local, nothing fetched |
| `assets/vendor/` | pdf.js for reading PDFs |

---

## Web search

A question that asks for something outside your files, something current, a price, or anything the Research skill touches gets a web search before the answer is written. The step shows in the reasoning trail as **Searched the web** with the queries it ran.

- It works with no key at all: Wikipedia and DuckDuckGo.
- A key is optional. Settings has a **Search key** slot for serper.dev, which adds Google results on its free tier. The hint in the slot says so.
- Every answer that used search ends with a numbered **Sources** block: each line is a real link with the site name. No source, no claim: if the search finds nothing usable, the answer says it could not find a source instead of answering from memory.
- The **Sources** switch in Settings turns that block off. It is on by default.

---

## Thinking modes

Most questions are answered in one call. **Deep think** adds a planning step before the draft, so a hard answer costs two calls in total and never more. Nothing else adds a hidden call: web search is free and keyless and never triggers a model call of its own.

The reasoning line above an answer shows how many calls it took ("Thought for 6s · 1 call"), and a small counter in the top bar shows how many calls this browser has used today.

---

## Skills

Six presets, editable in the **Skills** screen:

- **Study**: explains from your material and quizzes you.
- **Research**: structured research with sources and a confidence level.
- **Flashcards**: question and answer pairs ready to paste into Anki.
- **Exam**: a full exam with model answers and marks.
- **My Files**: answers only from the files you uploaded, cites file and page, and says plainly when something is not in them.
- **Clinical**: thinks a case through out loud, then gives the answer.

---

## Memory

Say "save this" or "remember that" in a chat and it is kept. Saved facts go into every new conversation. The **Memory** screen lists them, and you can edit, delete or clear all.

---

## What stays and what leaves

**Stays in this browser:** chats, memory, settings, keys, skills.

**Leaves:** the text of your message, the files attached to that message, and your saved memory facts. They go to whichever provider answers at that moment. There is no analytics, no tracking and no server in between.

---

## Deliberately not here

No Google sign-in, no per-user quotas, nothing about video editing or motion graphics. Those are separate phases with their own plan.
