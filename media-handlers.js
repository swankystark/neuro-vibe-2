/**
 * Handles Audio, Video, and Screen capture
 */
import { FilesetResolver, FaceLandmarker } from "./lib/mediapipe/vision_bundle.js";

export class AudioHandler {
    constructor(onAudioData) {
        this.onAudioData = onAudioData;
        this.stream = null;
        this.audioContext = null;
        this.processor = null;
    }

    async start() {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.audioContext = new AudioContext({ sampleRate: 16000 });
        const source = this.audioContext.createMediaStreamSource(this.stream);
        
        // Use a ScriptProcessorNode for simplicity in this prototype
        // In a real app, use AudioWorklet
        this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
        
        this.processor.onaudioprocess = (e) => {
            const inputData = e.inputBuffer.getChannelData(0);
            const pcmData = this.floatTo16BitPCM(inputData);
            const base64Data = this.arrayBufferToBase64(pcmData);
            this.onAudioData(base64Data);
        };

        source.connect(this.processor);
        this.processor.connect(this.audioContext.destination);
    }

    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(t => t.stop());
        }
        if (this.audioContext) {
            this.audioContext.close();
        }
    }

    floatTo16BitPCM(input) {
        const buffer = new ArrayBuffer(input.length * 2);
        const view = new DataView(buffer);
        for (let i = 0; i < input.length; i++) {
            const s = Math.max(-1, Math.min(1, input[i]));
            view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }
        return buffer;
    }

    arrayBufferToBase64(buffer) {
        let binary = '';
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }
}

export class VideoHandler {
    constructor(onFrame, onBiomarkerDetected) {
        this.onFrame = onFrame;
        this.onBiomarkerDetected = onBiomarkerDetected;
        this.stream = null;
        this.videoElement = document.getElementById('video-preview');
        this.canvas = document.getElementById('video-canvas');
        this.container = document.getElementById('camera-section');
        this.timer = null;
        this.faceLandmarker = null;
        this.lastVideoTime = -1;
        this.isDetecting = false;
        this.activeLabels = new Set();
        this.labelTimeout = null;
        this.fps = 0;
        this.lastFrameTime = performance.now();
        this.latency = 0;
        this.topBlendshapes = [];
        this.cognitiveStages = [];

        // State Tracking for Orchestrator Logic
        this.gazeHistory = []; // Stores {x, y, time}
        this.baseFaceArea = null;
        this.lastTriggerTime = {}; // Cooldowns per trigger
        
        // Stability and Lockout
        this.lockoutUntil = 0;
        this.isInterventionSuccessful = false;
        this.lastSuccessfulTrigger = null;
        this.normalStateStartTime = null;
    }
    async initMediaPipe() {
        try {
            const wasmPath = chrome.runtime.getURL("lib/mediapipe/wasm");
            const modelPath = chrome.runtime.getURL("lib/mediapipe/face_landmarker.task");
            
            const vision = await FilesetResolver.forVisionTasks(wasmPath);
            this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: modelPath,
                    delegate: "GPU" // Prefer GPU for these complex calculations
                },
                outputFaceBlendshapes: true,
                runningMode: "VIDEO",
                numFaces: 1
            });
            console.log("MediaPipe Face Landmarker loaded for Orchestrator!");
        } catch (e) {
            console.error("Failed to load Face Landmarker", e);
        }
    }

    lockDetection() {
        this.isLockedForVerification = true;
        this.isInterventionSuccessful = false; // Reset success tracker for the new intervention
        console.log("Biomarker detection LOCKED for verification loop");
    }

    unlockDetection(success) {
        this.isLockedForVerification = false;
        this.isInterventionSuccessful = success;
        this.lastTriggerTime = {}; // Reset global cooldowns so they don't immediately fire on unlocking
        if (success) {
            this.lockoutUntil = Date.now() + 30000; // 30 second hard lock for demo purposes
        }
        console.log(`Biomarker detection UNLOCKED. Verification Success: ${success}`);
    }

    async start(type = 'camera') {
        if (!this.faceLandmarker && type === 'camera') {
            await this.initMediaPipe();
        }

        if (type === 'camera') {
            this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 360 } });
        } else {
            this.stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        }

        this.videoElement.srcObject = this.stream;
        if (this.container) this.container.style.display = 'block';

        // Wait for video to be ready before starting loops
        this.videoElement.onloadedmetadata = () => {
             // Gemini Loop (1 FPS)
            this.timer = setInterval(() => {
                this.captureFrame();
            }, 1000); 

            // MediaPipe Loop (Continuous)
            if (type === 'camera' && this.faceLandmarker) {
                this.isDetecting = true;
                this.predictWebcam();
            }
        }
    }

    async predictWebcam() {
        if (!this.isDetecting || !this.videoElement) return;

        let startTimeMs = performance.now();
        if (this.lastVideoTime !== this.videoElement.currentTime) {
            this.lastVideoTime = this.videoElement.currentTime;
            
            // Throttling: Only run detection at ~15 FPS (66ms interval)
            const now = performance.now();
            if (now - this.lastFrameTime >= 66) { 
                // Sync canvas resolution to video resolution
                if (this.canvas.width !== this.videoElement.videoWidth || this.canvas.height !== this.videoElement.videoHeight) {
                    this.canvas.width = this.videoElement.videoWidth;
                    this.canvas.height = this.videoElement.videoHeight;
                }

                try {
                    const startTime = performance.now();
                    const results = this.faceLandmarker.detectForVideo(this.videoElement, startTimeMs);
                    this.latency = performance.now() - startTime;
                    
                    this.fps = Math.round(1000 / (now - this.lastFrameTime));
                    this.lastFrameTime = now;

                    this.analyzeBiomarkers(results);
                    this.drawResults(results);
                } catch(e) {
                    // Ignore silent mediapipe errors
                }
            }
        }

        // Keep looping
        window.requestAnimationFrame(() => this.predictWebcam());
    }

    analyzeBiomarkers(results) {
        if (!results.faceLandmarks || results.faceLandmarks.length === 0) return;
        if (!this.onBiomarkerDetected) return;

        const now = Date.now();
        if (this.isLockedForVerification) return; // Wait indefinitely until verification finishes
        if (now < (this.lockoutUntil || 0)) return; // Global lockout

        const landmarks = results.faceLandmarks[0];
        const shapes = results.faceBlendshapes[0].categories;

        // 1. Extract raw blendshape scores
        let scores = {};
        shapes.forEach(s => scores[s.categoryName] = s.score);

        const squint = (scores['eyeSquintLeft'] + scores['eyeSquintRight']) / 2;
        const browInnerUp = scores['browInnerUp'];
        const frown = (scores['browDownLeft'] + scores['browDownRight'] + scores['mouthFrownLeft'] + scores['mouthFrownRight']) / 4;

        // 2. Geometric Calculations
        // A. Face Size (Lean-In)
        let minX = 1, minY = 1, maxX = 0, maxY = 0;
        landmarks.forEach(p => {
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        });
        const currentFaceArea = (maxX - minX) * (maxY - minY);
        if (this.baseFaceArea === null) this.baseFaceArea = currentFaceArea;
        const leanInRatio = currentFaceArea / this.baseFaceArea;

        // B. Gaze Tracking
        const leftIris = landmarks[468];
        const rightIris = landmarks[473];
        const currentGaze = { x: (leftIris.x + rightIris.x) / 2, y: (leftIris.y + rightIris.y) / 2 };
        
        this.gazeHistory.push({ x: currentGaze.x, y: currentGaze.y, time: now });
        if (this.gazeHistory.length > 30) this.gazeHistory.shift(); // Keep ~2 seconds at 15fps

        // 3. Orchestrator Logic Map
        const triggers = [];
        const cooldown = 8000; // DEMO MODE: 8s cooldown instead of 30s

        const checkTrigger = (id, condition, whisper) => {
            // ONLY ALLOW ONE TRIGGER AT A TIME
            if (triggers.length > 0) return;

            // Success State Persistence: 
            // If the last intervention was successful (user returned to normal), 
            // do NOT re-send the same trigger again unless a DIFFERENT trigger has since occurred.
            if (this.isInterventionSuccessful && this.lastSuccessfulTrigger === id) {
                return;
            }

            if (condition && (now - (this.lastTriggerTime[id] || 0) > cooldown)) {
                this.lastTriggerTime[id] = now;
                this.lastSuccessfulTrigger = id;
                this.isInterventionSuccessful = false; // Reset success state when a new trigger occurs
                triggers.push({ id, whisper });
                this.setLabel(id);
                this.lockoutUntil = now + 5000; // Immediate 5s debounce until main.js catches it and locks indefinitely
            }
        };

        // 1. Sensory: Squinting (Lowered threshold, removed smile condition so it's easier to hit)
        checkTrigger("SENSORY", (squint > 0.25), "[TRIGGER: Sensory Overload (ASD) Detected. Action: activate sensory_shield.]");

        // 2. Focus: Rapid Eye Darting (> 4 shifts/sec)
        const recentHistory = this.gazeHistory.filter(h => now - h.time < 1000);
        let shifts = 0;
        for (let i = 1; i < recentHistory.length; i++) {
            const dist = Math.sqrt(Math.pow(recentHistory[i].x - recentHistory[i-1].x, 2) + Math.pow(recentHistory[i].y - recentHistory[i-1].y, 2));
            if (dist > 0.03) shifts++; // Threshhold for a significant shift
        }
        checkTrigger("ADHD DISTRACTION", (shifts > 2), "[TRIGGER: ADHD Distraction Detected. Action: activate the_purge.]");

        // 3. Reading: Inner Brow Raise
        checkTrigger("DYSLEXIC EFFORT", (browInnerUp > 0.3), "[TRIGGER: Dyslexic Effort Detected. Action: activate text_expander.]");

        // 4. Cognitive: Lean-In + Frown
        checkTrigger("COGNITIVE OVERLOAD", (leanInRatio > 1.05 && frown > 0.2), "[TRIGGER: Cognitive Overload Detected. Action: activate the_simplifier.]");



        // 4. Track "Normal Face" for Success State Persistence
        if (triggers.length === 0) {
            if (!this.normalStateStartTime) this.normalStateStartTime = now;
            else if (now - this.normalStateStartTime > 3000) {
                // User has been normal for > 3s
                if (this.lastSuccessfulTrigger) {
                    this.isInterventionSuccessful = true;
                }
            }
        } else {
            this.normalStateStartTime = null;
        }

        // Send all detected triggers to Gemini
        triggers.forEach(t => {
            console.log("Biomarker Trigger:", t.id);
            this.onBiomarkerDetected(t.whisper);
        });

        // Update UI visualization data
        this.cognitiveStages = Object.keys(this.lastTriggerTime).map(key => ({
            name: key,
            score: (now - this.lastTriggerTime[key] < 3000) ? 1.0 : 0.0,
            color: (this.isInterventionSuccessful && this.lastSuccessfulTrigger === key) ? "#10b981" : "#3b82f6"
        })).filter(s => s.score > 0);
    }

    setLabel(text) {
        if (!this.activeLabels) this.activeLabels = new Set();
        this.activeLabels.add(text);
        if (this.labelTimeouts) {
             if (this.labelTimeouts[text]) clearTimeout(this.labelTimeouts[text]);
        } else {
            this.labelTimeouts = {};
        }
        this.labelTimeouts[text] = setTimeout(() => {
            this.activeLabels.delete(text);
        }, 3000);
    }

    drawResults(results) {
        const ctx = this.canvas.getContext('2d');
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // 1. Draw Recognition HUD (Lite Mode)
        if (results.faceLandmarks) {
            results.faceLandmarks.forEach(landmarks => {
                let minX = 1, minY = 1, maxX = 0, maxY = 0;
                
                landmarks.forEach(point => {
                    if (point.x < minX) minX = point.x;
                    if (point.y < minY) minY = point.y;
                    if (point.x > maxX) maxX = point.x;
                    if (point.y > maxY) maxY = point.y;
                });

                // RESTORED: Draw Landmark Dots (Optimized Batch)
                ctx.fillStyle = "rgba(0, 242, 255, 0.8)";
                ctx.beginPath();
                landmarks.forEach(point => {
                    const px = point.x * this.canvas.width;
                    const py = point.y * this.canvas.height;
                    ctx.moveTo(px, py);
                    ctx.arc(px, py, 1, 0, 2 * Math.PI);
                });
                ctx.fill();

                // Draw Bounding Box (High Performance)
                ctx.strokeStyle = "rgba(0, 242, 255, 0.6)";
                ctx.lineWidth = 2;
                const bx = minX * this.canvas.width - 15;
                const by = minY * this.canvas.height - 15;
                const bw = (maxX - minX) * this.canvas.width + 30;
                const bh = (maxY - minY) * this.canvas.height + 30;
                
                const cornerLen = 15;
                ctx.beginPath();
                ctx.moveTo(bx, by + cornerLen); ctx.lineTo(bx, by); ctx.lineTo(bx + cornerLen, by);
                ctx.moveTo(bx + bw - cornerLen, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cornerLen);
                ctx.moveTo(bx + bw, by + bh - cornerLen); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - cornerLen, by + bh);
                ctx.moveTo(bx + cornerLen, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - cornerLen);
                ctx.stroke();

                ctx.fillStyle = "rgba(0, 242, 255, 0.8)";
                ctx.font = "bold 10px monospace";
                ctx.fillText("FACIAL ID: ACTIVE", bx, by - 5);

                // Draw Structural Outline (Low Overhead)
                ctx.strokeStyle = "rgba(0, 242, 255, 0.3)";
                ctx.lineWidth = 1;
                const outlineIndices = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
                ctx.beginPath();
                outlineIndices.forEach((idx, i) => {
                    const p = landmarks[idx];
                    if (i === 0) ctx.moveTo(p.x * this.canvas.width, p.y * this.canvas.height);
                    else ctx.lineTo(p.x * this.canvas.width, p.y * this.canvas.height);
                });
                ctx.closePath();
                ctx.stroke();
            });
        }

        // 2. Cognitive State HUD (Right Side)
        ctx.font = "10px monospace";
        let scoreY = 30;
        ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
        ctx.fillRect(this.canvas.width - 150, 10, 140, 110);
        
        ctx.fillStyle = "#ffffff";
        ctx.fillText("COGNITIVE STATE", this.canvas.width - 140, 25);
        
        if (this.cognitiveStages) {
            // Take top 3 for UI or show all 5. Let's show all 5 sorted.
            this.cognitiveStages.forEach(stage => {
                const barWidth = stage.score * 70;
                ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
                ctx.fillRect(this.canvas.width - 80, scoreY - 8, 70, 6);
                
                ctx.fillStyle = stage.color;
                ctx.fillRect(this.canvas.width - 80, scoreY - 8, barWidth, 6);
                
                ctx.fillStyle = "#fff";
                ctx.fillText(stage.name.substring(0, 8), this.canvas.width - 140, scoreY);
                scoreY += 15;
            });
        }

        // 3. Pipeline Metrics & Modules (Top Left)
        ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
        ctx.fillRect(10, 10, 150, 100);
        
        ctx.fillStyle = "#00f2ff";
        ctx.font = "bold 11px monospace";
        ctx.fillText(`FPS: ${this.fps}`, 20, 25);
        ctx.fillText(`LATENCY: ${this.latency.toFixed(1)}ms`, 20, 40);
        
        ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
        ctx.fillText("MODULE STATUS:", 20, 60);
        
        ctx.fillStyle = "#10b981"; // Success green
        ctx.fillText("● FaceDetector [OK]", 20, 75);
        ctx.fillText("● FaceMesh-V2  [OK]", 20, 85);
        ctx.fillText("● Blendshape   [OK]", 20, 95);

        // 4. Active Labels (Bottom Left)
        let yOffset = this.canvas.height - 40;
        ctx.font = "bold 18px Outfit, sans-serif";
        this.activeLabels.forEach(label => {
            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            const metrics = ctx.measureText(label);
            ctx.fillRect(10, yOffset - 22, metrics.width + 16, 30);
            ctx.fillStyle = "#fff";
            ctx.fillText(label, 18, yOffset);
            yOffset -= 35;
        });
    }

    captureFrame() {
        if (!this.stream) return;
        const ctx = this.canvas.getContext('2d');
        this.canvas.width = 640;
        this.canvas.height = 480;
        ctx.drawImage(this.videoElement, 0, 0, 640, 480);
        const base64 = this.canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
        this.onFrame(base64);
    }

    stop() {
        this.isDetecting = false;
        if (this.stream) {
            this.stream.getTracks().forEach(t => t.stop());
        }
        clearInterval(this.timer);
        this.videoElement.hidden = true;
        if (this.container) this.container.style.display = 'none';
    }
}

export class AudioPlayer {
    constructor() {
        this.audioContext = new AudioContext({ sampleRate: 24000 });
        this.nextStartTime = 0;
    }

    play(base64Data) {
        const binary = atob(base64Data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        
        const pcm16 = new Int16Array(bytes.buffer);
        const float32 = new Float32Array(pcm16.length);
        for (let i = 0; i < pcm16.length; i++) {
            float32[i] = pcm16[i] / 32768;
        }

        const audioBuffer = this.audioContext.createBuffer(1, float32.length, 24000);
        audioBuffer.getChannelData(0).set(float32);

        const source = this.audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.audioContext.destination);

        const startTime = Math.max(this.audioContext.currentTime, this.nextStartTime);
        source.start(startTime);
        this.nextStartTime = startTime + audioBuffer.duration;
    }

    interrupt() {
        // Implementation for interrupting playback
        this.nextStartTime = 0;
    }
}
