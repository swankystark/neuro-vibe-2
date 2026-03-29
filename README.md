# 🧠 Neuro-Vibe: The Real-Time, Neuro-Adaptive Web Assistant

**Neuro-Vibe** is a revolutionary Chrome Extension that acts as a real-time, context-aware accessibility layer for the internet. Designed specifically to support neurodivergent individuals—including those with ADHD, Autism Spectrum Disorder (ASD), and Dyslexia—Neuro-Vibe doesn't just offer static settings; it actively watches, listens, and adapts to the user's cognitive load and sensory state in real-time.

---

## 🚀 How It Works

At its core, Neuro-Vibe combines the real-time advanced multimodal capabilities of **Google's Gemini 2.0 Flash Experimental** model with local, privacy-first facial biomarker detection via **MediaPipe**. 

As a user browses the web, the extension uses their webcam to monitor micro-expressions, gaze patterns, and facial landmarks (operating entirely locally to ensure absolute privacy). When it detects a specific pattern indicating cognitive strain or sensory distress, Neuro-Vibe silently "whispers" a trigger and the structural context of the current webpage to Gemini Live over a direct WebSocket connection. 

Acting as a highly conversational "Senior Vibe Coder", Gemini instantly writes and injects targeted, live CSS and Vanilla JavaScript directly into the DOM to transform the website's UI, alleviating the user's specific friction point on the fly. 

To ensure these AI-generated changes are actually effective and structurally sound, the extension captures a screenshot of the altered page and runs it through an automated, multi-tiered visual QA verification process (powered primarily by **OpenRouter's Gemma 3 4B** and backed by **Groq's LLaMA 4 Scout** for ultra-low latency fallback). If the visual verification model detects that the change failed or hallucinated colors, the system automatically self-corrects and forces Gemini to retry the injection.

---

## 🎭 The 4 Core "Vibes" (Live Interventions)

For our live demonstration, Neuro-Vibe is strictly optimized to detect and seamlessly mitigate four massive, immediately obvious friction points:

1. **Sensory Shield (Triggered by Squinting / Sensory Overload):**
   When the system detects sustained squinting (a common response to bright, overwhelming UI in ASD), Gemini instantly injects a massive, targeted dark-mode filter (brightness reduction and sepia tone) to soothe the user's visual cortex without breaking the page layout.
   
2. **The Purge / Focus Tunnel (Triggered by Rapid Eye Movement / ADHD Distraction):**
   When executive function drops and distraction sets in, the system initiates "The Purge." Gemini dynamically identifies and violently hides all non-essential web elements—sidebars, navigation menus, footers, and ads—leaving only the primary article or main content container visible.
   
3. **Text Expander (Triggered by Eyebrow Raises / Dyslexic Effort):**
   If the user begins leaning in and demonstrating strain while decoding text, the extension applies a Dyslexia-friendly structural override. It scales up font sizes, drastically increases line height, and expands letter spacing to make decoding text significantly easier across the entire DOM.
   
4. **The Simplifier (Triggered by Frowning + Leaning In / Cognitive Overload):**
   When a wall of text causes a cognitive freeze, Gemini Live intervenes not with CSS, but with JavaScript. It actively reads the dense paragraph the user is struggling with, summarizes it instantly into three easy-to-read bullet points, and swaps out the DOM element right before their eyes.

---

## 🛠️ Technical Stack & Architecture

* **Frontend Controller:** Vanilla JavaScript, HTML, CSS (Chrome Extension Manifest V3).
* **Biomarker Engine:** Google MediaPipe (Face Landmarker) running locally at 15 FPS for zero-latency expression mapping.
* **Orchestration & Voice:** Google Gemini Live API (v1alpha Bidi Websocket) for native conversational voice capabilities and zero-shot code application.
* **Automated Visual QA:** OpenRouter (`google/gemma-3-4b-it:free`) and Groq (`meta-llama/llama-4-scout-17b-16e-instruct`) APIs analyzing `chrome.tabs.captureVisibleTab` base64 screenshots to guarantee UI transformations are successful and strict color targets are met.

By completely eliminating the cognitive burden of manual accessibility toggles, **Neuro-Vibe** transforms the web from a rigid, often hostile environment into a fluid, empathetic interface that dynamically shapes itself to its user's brain.
