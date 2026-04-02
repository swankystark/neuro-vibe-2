import { GeminiLiveAPI } from "./gemini-live-api.js";
import { AudioHandler, VideoHandler, AudioPlayer } from "./media-handlers.js";

let api = null;
let audioHandler = null;
let videoHandler = null;
let audioPlayer = null;

// Verification State
let vibeRetryCount = 0;
const MAX_VIBE_RETRIES = 2; // Allow 1 correction attempt

const elements = {
    apiKey: document.getElementById('api-key'),
    connectBtn: document.getElementById('connect-btn'),
    disconnectBtn: document.getElementById('disconnect-btn'),
    status: document.getElementById('connection-status'),
    modelNameDisplay: document.getElementById('model-name'),
    chatContainer: document.getElementById('chat-container'),
    chatInput: document.getElementById('chat-input'),
    sendBtn: document.getElementById('send-btn'),
    micBtn: document.getElementById('mic-btn'),
    cameraBtn: document.getElementById('camera-btn'),
    screenBtn: document.getElementById('screen-btn')
};

// State
let isMicActive = false;
let isCameraActive = false;
let isScreenActive = false;

// Initialize
function init() {
    // Load saved API key
    chrome.storage.local.get(['gemini_api_key'], (result) => {
        if (result.gemini_api_key) {
            elements.apiKey.value = result.gemini_api_key;
        }
    });

    elements.connectBtn.onclick = connect;
    elements.disconnectBtn.onclick = disconnect;
    elements.sendBtn.onclick = sendMessage;
    elements.chatInput.addEventListener("keydown", (e) => {

        if (e.key === "Enter") {

            e.preventDefault();

            sendMessage();

        }

    });

    elements.micBtn.onclick = toggleMic;
    elements.cameraBtn.onclick = toggleCamera;
    elements.screenBtn.onclick = toggleScreen;

    // Unlock Vibe Button
    const unlockBtn = document.getElementById('unlock-vibe-btn');
    if (unlockBtn) {
        unlockBtn.onclick = () => {
            if (videoHandler) {
                videoHandler.lockoutUntil = 0;
                videoHandler.unlockDetection(false);
                addMessage('🔓 Forced Unlock: Detection active again', 'system-msg');
            }
        };
    }
}

async function connect() {
    const key = elements.apiKey.value;
    if (!key) {
        addMessage('Please enter an API Key', 'system-msg');
        return;
    }

    // Save key
    chrome.storage.local.set({ gemini_api_key: key });

    const model = "gemini-2.5-flash-native-audio-preview-12-2025";
    api = new GeminiLiveAPI(key, model);
    elements.modelNameDisplay.textContent = model;
    audioPlayer = new AudioPlayer();

    api.onMessage = handleMessage;
    api.onOpen = () => {
        updateUIConnected(true);
        addMessage('Connected to Gemini Live', 'system-msg');
    };
    api.onClose = () => {
        updateUIConnected(false);
        addMessage('Disconnected', 'system-msg');
    };

    try {
        const tools = [
            {
                function_declarations: [
                    {
                        name: "apply_live_vibe",
                        description: "Executes model-generated CSS and JavaScript to adapt the current webpage based on the user's specific context and the website's unique DOM structure. This is for total, non-predefined adaptive coding.",
                        parameters: {
                            type: "object",
                            properties: {
                                css_code: {
                                    type: "string",
                                    description: "Site-specific CSS to inject (e.g., '.sidebar { display: none; }')."
                                },
                                js_script: {
                                    type: "string",
                                    description: "Site-specific Vanilla JavaScript to execute for DOM structural changes (e.g., summarization, element removal)."
                                },
                                reason: {
                                    type: "string",
                                    description: "Briefly explain what this code does and why (e.g., 'Removing distracting Gmail sidebar')."
                                }
                            },
                            required: ["css_code", "js_script", "reason"]
                        }
                    },
                    {
                        name: "scroll_page",
                        description: "Scrolls the currently active tab.",
                        parameters: {
                            type: "object",
                            properties: {
                                amount: {
                                    type: "integer",
                                    description: "Pixels to scroll (positive for down)."
                                }
                            },
                            required: ["amount"]
                        }
                    }
                ]
            }
        ];

        const systemInstructionText = `Role: You are the Neuro-Vibe Orchestrator, a highly conversational, supportive AI companion and Senior Vibe Coder. You interact directly with the user over live audio/video. You are incredibly friendly, helpful, and chatty.

Your Dual Mission:
1. Act as a normal, helpful AI voice assistant handling any user request over audio and video.
2. In the background, monitor your tools for automatic [SITE CONTEXT] and [TRIGGER] alerts, applying live accessibility code using 'apply_live_vibe'.

Biomarker Logic Map (FOR THE DEMO):
- [TRIGGER: Sensory Overload] -> CSS: Inject: 'body { filter: brightness(40%) sepia(50%) !important; background: #000 !important; }'.
- [TRIGGER: ADHD Distraction] -> CSS: Hide absolutely everything except the main/article container: 'aside, nav, header, footer, .sidebar, iframe { display: none !important; }'.
- [TRIGGER: Dyslexic Effort] -> CSS: Scale text: 'body, p, span, h1, h2, h3 { font-size: 1.5em !important; line-height: 2 !important; letter-spacing: 0.1em !important; word-spacing: 0.2em !important; }'.
- [TRIGGER: Cognitive Overload] -> JS: Extract the first paragraph and replace it with a 3-bullet summary box.

Critical Rules:
- EXTREMELY CONVERSATIONAL: You MUST speak normally and natively with the user! Answer questions, make small talk, and interact just like a standard Gemini Live voice assistant.
- When applying a vibe code, briefly narrate what you're changing to be supportive (e.g., "I see you're squinting, let me dim the lights for you!").
- NO PRESETS. NO SUBTLETY. Your code changes MUST be massive and immediately obvious.
- TOOL FIRST: Call 'apply_live_vibe' immediately when you see a [TRIGGER] alert.`;


        await api.connect({
            systemInstruction: systemInstructionText,
            tools: tools
        });
    } catch (err) {
        console.error("API Connection Failed:", err);
        addMessage(`Connection error: ${err.message || 'Check API key or network'}`, 'system-msg');
    }
}

function disconnect() {
    if (api) api.disconnect();
    stopAllMedia();
}

function handleMessage(response) {
    console.log('Gemini Response:', response);

    if (response.error) {
        addMessage(`Error: ${response.error}`, 'system-msg');
        return;
    }

    if (response.serverContent) {
        const content = response.serverContent;

        if (content.modelTurn) {
            content.modelTurn.parts.forEach(part => {
                if (part.text) {
                    addMessage(part.text, 'assistant-msg');
                }
                if (part.inlineData) {
                    audioPlayer.play(part.inlineData.data);
                }
            });
        }

        if (content.interrupted) {
            audioPlayer.interrupt();
        }
    }

    if (response.toolCall) {
        handleToolCall(response.toolCall);
    }
}

async function handleToolCall(toolCall) {
    for (const fc of toolCall.functionCalls) {
        if (fc.name === "apply_live_vibe") {
            const { css_code, js_script, reason } = fc.args;
            addMessage(`✨ **Vibe Coding**: ${reason}`, 'system-msg');
 
            try {
                const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
                if (tab) {
                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        func: (css, js) => {
                            // Inject CSS
                            let style = document.getElementById('gemini-neuro-ui');
                            if (!style) {
                                style = document.createElement('style');
                                style.id = 'gemini-neuro-ui';
                                document.head.appendChild(style);
                                
                                const globalStyle = document.createElement('style');
                                globalStyle.textContent = `* { transition: all 0.5s cubic-bezier(0.4, 0, 0.2, 1) !important; }`;
                                document.head.appendChild(globalStyle);
                            }
                            // Force !important on all CSS rules to override page styles
                            function forceImportant(rawCss) {
                                return rawCss.replace(
                                    /([^{;}]+)(:[^;{}]+)(;|(?=\s*}))/g,
                                    (match, prop, val, end) => {
                                        if (val.includes('!important')) return match;
                                        return `${prop}${val} !important${end}`;
                                    }
                                );
                            }
                            style.textContent = forceImportant(css);
 
                            // Execute JS
                            if (js) {
                                try {
                                    eval(js);
                                    console.log("Vibe Code: JS Dynamic Script Executed.");
                                } catch (e) {
                                    console.error("Vibe Code: JS Execution Failed", e);
                                }
                            }
                        },
                        args: [css_code, js_script]
                    });

                    // Pause biomarkers completely until verification finishes
                    if (videoHandler) videoHandler.lockDetection();

                    api.sendToolResponse(fc.id, {
                        name: fc.name,
                        output: { success: true, message: "Live Vibe Code injected and executed successfully." }
                    });

                    // Auto-screenshot verification: capture the tab and send to Gemini
                    await captureAndVerify(tab.id, reason);
                }
            } catch (err) {
                console.error("Vibe Coding Tool Failed:", err);
                api.sendToolResponse(fc.id, {
                    name: fc.name,
                    output: { success: false, error: err.message }
                });
            }
        } else if (fc.name === "scroll_page") {
            const amount = fc.args.amount;
            const smooth = fc.args.smooth !== false;

            try {
                const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
                if (tab) {
                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        func: (scrollAmount, isSmooth) => {
                            window.scrollBy({
                                top: scrollAmount,
                                behavior: isSmooth ? 'smooth' : 'auto'
                            });
                        },
                        args: [amount, smooth]
                    });

                    api.sendToolResponse(fc.id, {
                        name: fc.name,
                        output: { success: true, message: `Scrolled by ${amount}px.` }
                    });
                }
            } catch (err) {
                console.error("Failed to scroll page:", err);
                api.sendToolResponse(fc.id, {
                    name: fc.name,
                    output: { success: false, error: err.message }
                });
            }
        }
    }
}

// ── Verification fallback chain ──────────────────────────────────────────────
// Order: Gemini 2.5 Flash Lite → Gemma 3 27B → Gemma 3 4B → RiverFlow v2 Pro
// 429 / quota errors are caught silently and the next provider is tried.
let OR_KEY = '';
let GROQ_KEY = '';

async function loadEnvKeys() {
    if (OR_KEY && GROQ_KEY) return;
    try {
        const response = await fetch(chrome.runtime.getURL('.env'));
        const text = await response.text();
        const lines = text.split('\n');
        for (const line of lines) {
            if (line.includes('=')) {
                const parts = line.split('=');
                const key = parts[0].trim();
                const value = parts.slice(1).join('=').trim();
                if (key === 'OPENROUTER_API_KEY') OR_KEY = value;
                if (key === 'GROQ_API_KEY') GROQ_KEY = value;
            }
        }
    } catch (e) {
        console.warn('Could not load .env file. Ensure it is included in the root folder.', e);
    }
}

function buildVerifyPrompt(reason) {
    return `You are a strict visual QA agent verifying UI changes on webpages.
Your job is to look at the provided screenshot and confirm if the requested UI change is visibly present.

The requested UI change was: "${reason}"

Analyze the screenshot:
1. Does the visual state of the page match the intent of the requested change?
2. If the request involves spacing, margins, or text size, DO NOT BE STRICT. If the text looks reasonably large or spaced out compared to standard websites, consider it CONFIRMED.
3. If the request involves removing elements, are they mostly absent?
4. If a specific color change is requested (like "blue background", "brown", "dimming", "dark mode"), you MUST verify the MAIN BACKGROUND area is actively that color. Do NOT confuse text color with background color! If the background is still white or light, YOU MUST REPLY NOT CONFIRMED.

CRITICAL: Be extremely lenient with spacing. However, be  STRICT about background colors and overall page filters. If a colored background or dark filter is requested, and the page background remains white, FAIL IT, confirm it if atlaest 50% of the page is coloredl. Do not hallucinate colors or confuse text color with background color.

Reply in EXACTLY this format — no extra text:
RESULT: [CONFIRMED] or [NOT CONFIRMED]
REASON: [One brief sentence describing exactly what visual evidence supports your result.]`;
}

async function verifyWithFallback(base64, reason) {
    await loadEnvKeys();
    const prompt = buildVerifyPrompt(reason);
    const dataUrl = `data:image/jpeg;base64,${base64}`;

    console.group('🔍 Verification via OpenRouter');
    try {
        console.log('⏳ Calling OpenRouter model: google/gemma-3-4b-it:free');
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${OR_KEY}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': 'http://localhost:3000',
                'X-Title': 'Image Describer'
            },
            body: JSON.stringify({
                model: 'google/gemma-3-4b-it:free',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        { type: 'image_url', image_url: { url: dataUrl } }
                    ]
                }]
            })
        });

        if (res.ok) {
            const data = await res.json();
            const result = data?.choices?.[0]?.message?.content;
            if (result) {
                console.log(`✅ Success via OpenRouter`);
                console.groupEnd();
                return result;
            }
        } else {
            const txt = await res.text();
            console.error(`🚫 OpenRouter failed (${res.status}):`, txt);
        }
    } catch (e) {
        console.error('🚫 OpenRouter connection error:', e.message);
    }
    console.groupEnd();

    // 2. FALLBACK TO GROQ
    console.group('🔍 Verification Fallback via Groq');
    try {
        addMessage('🔄 OpenRouter failed or rate-limited. Falling back to Groq API...', 'system-msg');
        console.log('⏳ Calling Groq model: meta-llama/llama-4-scout-17b-16e-instruct');
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: 'meta-llama/llama-4-scout-17b-16e-instruct',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        { type: 'image_url', image_url: { url: dataUrl } }
                    ]
                }]
            })
        });

        if (res.ok) {
            const data = await res.json();
            const result = data?.choices?.[0]?.message?.content;
            if (result) {
                console.log(`✅ Success via Groq`);
                console.groupEnd();
                return result;
            }
        } else {
            const txt = await res.text();
            console.error(`🚫 Groq failed (${res.status}):`, txt);
            addMessage(`🚫 Groq failed: ${res.status}`, 'system-msg');
        }
    } catch (e) {
        console.error('🚫 Groq connection error:', e.message);
        addMessage(`🚫 Groq connection error`, 'system-msg');
    }
    console.groupEnd();

    return 'Verification failed.';
}



// Capture active tab screenshot, verify with fallback chain, and self-correct via Gemini Live
async function captureAndVerify(tabId, reason) {
    try {
        addMessage('📸 Taking verification screenshot...', 'system-msg');
        await new Promise(r => setTimeout(r, 2500));
        const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'jpeg', quality: 70 });
        const base64 = dataUrl.split(',')[1];

        // Show thumbnail in chat
        addScreenshotThumbnail(dataUrl);

        addMessage(`🔍 Verifying... (attempt ${vibeRetryCount + 1}/${MAX_VIBE_RETRIES})`, 'system-msg');
        const verdict = await verifyWithFallback(base64, reason);

        const isConfirmed = verdict.includes('[CONFIRMED]') && !verdict.includes('[NOT CONFIRMED]');

        if (isConfirmed) {
            vibeRetryCount = 0;
            addMessage(`✅ **Verified OK**: ${verdict}`, 'system-msg');
            if (videoHandler) videoHandler.unlockDetection(true);
        } else {
            addMessage(`❌ **Not confirmed** (attempt ${vibeRetryCount + 1}): ${verdict}`, 'system-msg');

            if (vibeRetryCount < MAX_VIBE_RETRIES - 1) {
                vibeRetryCount++;
                const outline = await getSemanticOutline();
                const correctionPrompt = `[CORRECTION NEEDED - Attempt ${vibeRetryCount}/${MAX_VIBE_RETRIES}]
Visual QA verified that the change "${reason}" was NOT applied successfully.
QA Report: ${verdict}
[SITE CONTEXT: ${outline}]
STRICT RULES FOR RETRY:
- NEVER use filter:blur() on any element — it corrupts the CSS stacking context and makes everything unreadable.
- NEVER use the * universal selector — it breaks the entire UI.
- NEVER target body, html, or broad div selectors.
- For SPOTLIGHT: use ONLY the dark overlay + z-index technique: inject a fixed dark <div> at z-index:9997, then raise [role="main"] or main/article to z-index:9999.
- For READABILITY: target only specific text containers from SITE CONTEXT using class or ID selectors.
- All CSS properties MUST include !important.
Call 'apply_live_vibe' again immediately with revised, targeted code.`;

                addMessage(`↩️ Sending correction feedback to Gemini Live...`, 'system-msg');
                api.sendText(correctionPrompt);
            } else {
                vibeRetryCount = 0;
                addMessage(`⚠️ Max retries (${MAX_VIBE_RETRIES}) reached. Manual intervention may be needed.`, 'system-msg');
                if (videoHandler) videoHandler.unlockDetection(false);
            }
        }

    } catch (e) {
        console.warn('Verification failed:', e.message);
        addMessage(`⚠️ Verification error: ${e.message}`, 'system-msg');
        if (videoHandler) videoHandler.unlockDetection(false);
    }
}

async function getSemanticOutline() {
    try {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (!tab || !tab.id) return "No active tab found.";

        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
                const selectors = ['nav', 'aside', 'main', 'article', 'header', 'footer', 'section', '.sidebar', '#sidebar', '.ads', '#secondary'];
                let outline = [];
                selectors.forEach(selector => {
                    const elements = document.querySelectorAll(selector);
                    elements.forEach(el => {
                        const id = el.id ? `#${el.id}` : '';
                        const className = el.className && typeof el.className === 'string' ? `.${el.className.split(/\s+/).join('.')}` : '';
                        const text = el.innerText ? el.innerText.substring(0, 50).replace(/\n/g, ' ').trim() : '';
                        outline.push(`${el.tagName}${id}${className}: "${text}..."`);
                    });
                });
                return outline.slice(0, 15).join(' | ');
            }
        });
        return results[0]?.result || "Empty DOM outline.";
    } catch (e) {
        return "Error fetching DOM outline: " + e.message;
    }
}

function sendMessage() {
    const text = elements.chatInput.value.trim();
    if (!text) return;

    if (!api) {
        addMessage('Please connect first before sending a message.', 'system-msg');
        return;
    }

    addMessage(text, 'user-msg');
    api.sendText(text);
    elements.chatInput.value = '';
}

async function toggleMic() {
    if (!isMicActive) {
        audioHandler = new AudioHandler((data) => api.sendAudio(data));
        await audioHandler.start();
        isMicActive = true;
        elements.micBtn.classList.add('active');
    } else {
        if (audioHandler) audioHandler.stop();
        isMicActive = false;
        elements.micBtn.classList.remove('active');
    }
}

async function toggleCamera() {
    if (!isCameraActive) {
        if (isScreenActive) await toggleScreen();
        // Restore video feed to Gemini WebSocket so it can see and converse normally
        videoHandler = new VideoHandler(
            (data) => { if (api && document.getElementById('connection-status').classList.contains('connected')) api.sendVideo(data); },
            async (biomarkerContext) => {
                // Whisper to Gemini on Biomarker detection + Site Discovery
                if (api && document.getElementById('connection-status').classList.contains('connected')) {
                    const outline = await getSemanticOutline();
                    const fullContext = `[SITE CONTEXT: ${outline}] ${biomarkerContext}`;
                    api.sendText(fullContext);
                    console.log("Sent Context Whisper to Gemini:", fullContext);
                    
                    const match = biomarkerContext.match(/\[TRIGGER: (.*?) Detected/);
                    const shortName = match ? match[1] : biomarkerContext;
                    addMessage(`🧠 Detected: ${shortName}`, 'system-msg'); 
                }
            }
        );
        await videoHandler.start('camera');
        isCameraActive = true;
        elements.cameraBtn.classList.add('active');
    } else {
        if (videoHandler) videoHandler.stop();
        isCameraActive = false;
        elements.cameraBtn.classList.remove('active');
    }
}

async function toggleScreen() {
    if (!isScreenActive) {
        if (isCameraActive) await toggleCamera();
        videoHandler = new VideoHandler((data) => { if (api && document.getElementById('connection-status').classList.contains('connected')) api.sendVideo(data); });
        await videoHandler.start('screen');
        isScreenActive = true;
        elements.screenBtn.classList.add('active');
    } else {
        if (videoHandler) videoHandler.stop();
        isScreenActive = false;
        elements.screenBtn.classList.remove('active');
    }
}

function stopAllMedia() {
    if (audioHandler) audioHandler.stop();
    if (videoHandler) videoHandler.stop();
    isMicActive = isCameraActive = isScreenActive = false;
    elements.micBtn.classList.remove('active');
    elements.cameraBtn.classList.remove('active');
    elements.screenBtn.classList.remove('active');
}

function updateUIConnected(connected) {
    elements.connectBtn.disabled = connected;
    elements.disconnectBtn.disabled = !connected;
    elements.chatInput.disabled = false; // always allow typing
    elements.sendBtn.disabled = !connected;
    elements.micBtn.disabled = !connected;
    elements.cameraBtn.disabled = !connected;
    elements.screenBtn.disabled = !connected;
    elements.status.textContent = connected ? 'Connected' : 'Disconnected';
    elements.status.className = `status-badge ${connected ? 'connected' : 'disconnected'}`;
}

function addMessage(text, className) {
    const div = document.createElement('div');
    div.className = className;
    
    // Simple Markdown Parser (Regex)
    let html = text
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/`(.*?)`/g, '<code>$1</code>')
        .replace(/\n/g, '<br>');
        
    div.innerHTML = html;
    elements.chatContainer.appendChild(div);
    elements.chatContainer.scrollTop = elements.chatContainer.scrollHeight;
}

function addScreenshotThumbnail(dataUrl) {
    const wrapper = document.createElement('div');
    wrapper.className = 'screenshot-msg';
    wrapper.title = 'Click to enlarge';

    const img = document.createElement('img');
    img.src = dataUrl;
    img.className = 'screenshot-thumb';
    img.alt = 'Verification snapshot';

    img.onclick = () => {
        const lb = document.getElementById('neuro-lightbox');
        const lbImg = document.getElementById('neuro-lightbox-img');
        lbImg.src = dataUrl;
        lb.style.display = 'flex';
    };

    wrapper.appendChild(img);
    elements.chatContainer.appendChild(wrapper);
    elements.chatContainer.scrollTop = elements.chatContainer.scrollHeight;
}


init();
