# 🧠 Neuro-Vibe Assistant

**Neuro-Vibe** is a neuro-adaptive Chrome extension that **live-codes websites in real-time** to suit the sensory and cognitive needs of users with **ASD**, **ADHD**, and **Dyslexia**. Powered by the **Gemini Multimodal Live API**, it watches for biomarker triggers via camera and automatically generates site-specific CSS & JavaScript to transform any webpage — without any presets.

---

## 🚀 Features

### 🎯 Live Vibe Coding (Core Engine)
Gemini acts as a **Senior Vibe Coder** — it receives the current webpage's real DOM structure and generates fresh, targeted CSS/JS for every intervention. Nothing is predefined; every change is tailored to the exact page you're on.

### 🧬 Biomarker Detection
Uses **MediaPipe Face Landmarker** in real-time to detect 8 neuro-cognitive states:

| Trigger | Action |
|---|---|
| Sensory Overload (ASD) | Dims page to 70% brightness, warm sepia filter, hides ads/images |
| ADHD Distraction | JS-removes sidebars, ads, and nav — keeps only main content |
| Dyslexic Effort | Increases font size, line height, letter & word spacing |
| Cognitive Overload | Rewrites dense paragraphs as 3-bullet JS summaries |
| Decoding Failure | Injects a **Reading Ruler** that follows your mouse cursor |
| ADHD Rabbit Hole | **Focus Spotlight**: dark overlay + raises main content above it |
| Phonological Strain | Adds TTS-readable `title` attributes to all paragraphs |
| Frustration/Friction | Simplifies nav to top 3 links, adds a Back button |

### 🔍 Self-Correcting Verification Loop
After every code injection:
1. Takes a **screenshot** of the active tab (waits 2.5s for transitions to render)
2. Sends it to a **visual QA model** for verification
3. If the change wasn't confirmed visually, sends the QA verdict + site context back to **Gemini Live** as corrective feedback
4. Gemini retries with stronger, more site-specific code — up to **3 attempts**

### 🔄 Verification Fallback Chain
Verification uses 4 models in priority order — rate limits are handled silently:

| Priority | Model | Provider |
|---|---|---|
| 1 | `gemini-2.5-flash-lite` | Google AI |
| 2 | `google/gemma-3-27b-it:free` | OpenRouter |
| 3 | `google/gemma-3-4b-it:free` | OpenRouter |
| 4 | `sourceful/riverflow-v2-pro` | OpenRouter |

### 🗺️ DOM Semantic Outline (Site Discovery)
Before every code generation, the extension runs `getSemanticOutline()` which extracts real IDs, classes, and element types from the live page. This context is fed to Gemini so it writes selectors that target the actual page — not generic `body` or `p` rules.

### 🎛️ Manual Controls
Eight one-click buttons for instant, on-demand vibe coding:

| Button | Effect |
|---|---|
| **Sensory** | Dim + warm + hide distractions |
| **Purge** | Remove sidebars and ads from DOM |
| **Expand** | Larger text, more spacing |
| **Simplify** | Summarize dense paragraphs |
| **Ruler** | Yellow horizontal reading guide bar |
| **Spotlight** | Dark overlay — only main content shows |
| **Audio** | TTS-ready paragraph attributes |
| **Reset** | Simplified nav with Back button |

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **AI (Realtime)** | Gemini Multimodal Live API (WebSocket, native audio) |
| **AI (Verification)** | Gemini 2.5 Flash Lite + OpenRouter fallback models |
| **Vision** | MediaPipe Tasks Vision — `face_landmarker` |
| **Extension** | Chrome Manifest V3, Side Panel API |
| **Web** | Vanilla HTML5, CSS3, JavaScript ES6+ |
| **Permissions** | `scripting`, `tabs`, `activeTab`, `storage` |

---

## 📦 Installation

1. **Clone the Repository**:
   ```bash
   git clone https://github.com/swankystark/neuro-vibe-final.git
   cd neuro-vibe-final/neuro-vibe
   ```

2. **Load in Chrome**:
   - Open `chrome://extensions/`
   - Enable **Developer mode** (top right)
   - Click **Load unpacked** → select the `neuro-vibe` directory

---

## 📖 Usage

1. Open the **Chrome Side Panel** (click the extension icon)
2. Enter your **Gemini API Key** and click **Connect**
3. Toggle inputs:
   - 🎤 **Mic** — voice interaction
   - 📷 **Camera** — real-time biomarker detection
   - 🖥️ **Screen** — share the page you're reading
4. The assistant adapts the webpage automatically when it detects a biomarker trigger — or use the 8 manual buttons for instant on-demand changes

---

## 🔧 Project Structure

```
neuro-vibe/
├── manifest.json          # Extension config (MV3)
├── main.js                # Core controller, vibe-coding engine, self-correction loop
├── gemini-live-api.js     # Gemini Multimodal Live WebSocket wrapper
├── media-handlers.js      # Audio, video, screen capture + MediaPipe integration
├── sidepanel.html         # Side panel UI
├── style.css              # Extension styles
├── background.js          # Service worker
└── lib/mediapipe/         # Bundled MediaPipe WASM & models
```

---

## ⚙️ How the Self-Correction Loop Works

```
User clicks button / Biomarker detected
        ↓
Gemini Live receives [SITE CONTEXT] + [TRIGGER]
        ↓
Gemini calls apply_live_vibe(css, js, reason)
        ↓
Extension injects CSS (with !important) + executes JS
        ↓
Wait 2.5s → capture screenshot
        ↓
Flash Lite / OpenRouter visually verifies the screenshot
        ↓
[CONFIRMED] → done ✅
[NOT CONFIRMED] → send QA report + site context back to Gemini Live
        ↓
Gemini retries with stronger selectors (up to 3x)
```

---

*Built to make the web more accessible for every mind.*
