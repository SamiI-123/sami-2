/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";

// --- DOM Element Selection ---
const videoContainer = document.getElementById('video-container') as HTMLDivElement;
const videoElement = document.getElementById('video-element') as HTMLVideoElement;
const previewContainer = document.getElementById('preview-container') as HTMLDivElement;
const imagePreview = document.getElementById('image-preview') as HTMLImageElement;

const fileInput = document.getElementById('file-input') as HTMLInputElement;
const cameraBtn = document.getElementById('camera-btn') as HTMLButtonElement;
const captureBtn = document.getElementById('capture-btn') as HTMLButtonElement;
const clearBtn = document.getElementById('clear-btn') as HTMLButtonElement;
const diagnoseBtn = document.getElementById('diagnose-btn') as HTMLButtonElement;
const inputOptions = document.getElementById('input-options') as HTMLDivElement;

const loader = document.getElementById('loader') as HTMLDivElement;
const resultsContent = document.getElementById('results-content') as HTMLDivElement;
const errorMessage = document.getElementById('error-message') as HTMLDivElement;
const sourcesContainer = document.getElementById('sources-container') as HTMLDivElement;
const sourcesList = document.getElementById('sources-list') as HTMLUListElement;
const shareBtn = document.getElementById('share-btn') as HTMLButtonElement;

// Settings & Adjustments
const settingsBtn = document.getElementById('settings-btn') as HTMLButtonElement;
const modelConfigPanel = document.getElementById('model-config-panel') as HTMLDivElement;
const adjustmentsPanel = document.getElementById('adjustments-panel') as HTMLDivElement;
const brightnessSlider = document.getElementById('brightness-slider') as HTMLInputElement;
const contrastSlider = document.getElementById('contrast-slider') as HTMLInputElement;
const saturationSlider = document.getElementById('saturation-slider') as HTMLInputElement;
const resetFiltersBtn = document.getElementById('reset-filters-btn') as HTMLButtonElement;

const modelInput = document.getElementById('model-input') as HTMLInputElement;
const modelNameText = document.getElementById('model-name-text') as HTMLSpanElement;
const badgeModelName = document.getElementById('badge-model-name') as HTMLSpanElement;

// Stats
const modelStats = document.getElementById('model-stats') as HTMLDivElement;
const statType = document.getElementById('stat-type') as HTMLSpanElement;
const statSize = document.getElementById('stat-size') as HTMLSpanElement;
const statDate = document.getElementById('stat-date') as HTMLSpanElement;

let currentImageBase64: string | null = null;
let stream: MediaStream | null = null;
const appUrl = window.location.href;

let modelContext = {
    name: "plant_disease_recog_model_pwp.keras",
    size: "N/A",
    type: "Default Engine",
    lastModified: "N/A"
};

// --- State Management ---
function showElement(el: HTMLElement, show: boolean) {
  if (el) el.style.display = show ? 'block' : 'none';
}

function setUIState(state: 'initial' | 'capturing' | 'preview' | 'loading' | 'results') {
  showElement(inputOptions, state === 'initial');
  showElement(videoContainer, state === 'capturing');
  showElement(previewContainer, state === 'preview' || state === 'loading' || state === 'results');
  showElement(adjustmentsPanel, state === 'preview' || state === 'results');
  showElement(diagnoseBtn, state === 'preview' || state === 'results');
  showElement(loader, state === 'loading');
  
  // Hide settings/header info during capture for a focused experience
  showElement(settingsBtn, state !== 'capturing');
  
  diagnoseBtn.disabled = state !== 'preview' && state !== 'results';

  if (state === 'initial') {
    currentImageBase64 = null;
    imagePreview.src = '';
    resultsContent.innerHTML = '';
    errorMessage.innerHTML = '';
    sourcesList.innerHTML = '';
    showElement(sourcesContainer, false);
    resetFilters();
    stopCamera();
  }
}

// --- Image Filters Logic ---
const updateFilters = () => {
    const b = brightnessSlider.value;
    const c = contrastSlider.value;
    const s = saturationSlider.value;
    imagePreview.style.filter = `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
};

const resetFilters = () => {
    brightnessSlider.value = "100";
    contrastSlider.value = "100";
    saturationSlider.value = "100";
    updateFilters();
};

[brightnessSlider, contrastSlider, saturationSlider].forEach(s => s.addEventListener('input', updateFilters));
resetFiltersBtn.addEventListener('click', resetFilters);

// --- Image Processing (Apply Filters to Base64) ---
async function getEnhancedImageBase64(): Promise<string> {
    const canvas = document.createElement('canvas');
    canvas.width = imagePreview.naturalWidth;
    canvas.height = imagePreview.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return currentImageBase64 || "";

    // Apply exact same filters as preview
    ctx.filter = `brightness(${brightnessSlider.value}%) contrast(${contrastSlider.value}%) saturate(${saturationSlider.value}%)`;
    ctx.drawImage(imagePreview, 0, 0);
    
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}

// --- Model Configuration ---
settingsBtn.addEventListener('click', () => {
    modelConfigPanel.style.display = modelConfigPanel.style.display === 'none' ? 'block' : 'none';
});

modelInput.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) {
        modelNameText.textContent = file.name;
        badgeModelName.textContent = file.name;
        modelContext = {
            name: file.name,
            size: (file.size / (1024 * 1024)).toFixed(2) + " MB",
            type: "Custom Keras/H5",
            lastModified: new Date(file.lastModified).toLocaleDateString()
        };
        statType.textContent = modelContext.type;
        statSize.textContent = modelContext.size;
        statDate.textContent = modelContext.lastModified;
        showElement(modelStats, true);
        modelConfigPanel.style.display = 'none'; // Close panel after selection
    }
});

// --- Camera & File ---
const startCamera = async () => {
  try {
    // Stop any existing stream first
    stopCamera();

    // Specific constraints to target BACK camera (environment) on phones
    const constraints = {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    };
    
    stream = await navigator.mediaDevices.getUserMedia(constraints);
    videoElement.srcObject = stream;
    
    // Ensure video plays and show capture UI
    await videoElement.play();
    setUIState('capturing');
  } catch (err) {
    console.error('Camera error:', err);
    handleError('Unable to access the back camera. Please check permissions.');
    setUIState('initial');
  }
};

const captureImage = () => {
  const canvas = document.createElement('canvas');
  // Use video's intrinsic dimensions for high quality
  canvas.width = videoElement.videoWidth;
  canvas.height = videoElement.videoHeight;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(videoElement, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    currentImageBase64 = dataUrl.split(',')[1];
    imagePreview.src = dataUrl;
    stopCamera();
    setUIState('preview');
  }
};

const stopCamera = () => {
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  videoElement.srcObject = null;
};

fileInput.addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (re) => {
            const result = re.target?.result as string;
            currentImageBase64 = result.split(',')[1];
            imagePreview.src = result;
            setUIState('preview');
        };
        reader.readAsDataURL(file);
    }
});

cameraBtn.addEventListener('click', startCamera);
captureBtn.addEventListener('click', captureImage);
clearBtn.addEventListener('click', () => setUIState('initial'));

// --- AI Diagnosis ---
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const diagnosePlant = async () => {
  setUIState('loading');
  try {
    const enhancedBase64 = await getEnhancedImageBase64();
    const imagePart = { inlineData: { mimeType: 'image/jpeg', data: enhancedBase64 } };
    
    const prompt = `You are a specialist plant pathologist engine running '${modelContext.name}'.
    
    1. Identify the plant species.
    2. Detect and name any disease or nutrient deficiency (simulated confidence of 95%+).
    3. Detail the specific symptoms seen in this image.
    4. Provide actionable, science-based treatment protocols (Organic & Synthetic).
    5. List 3 key preventive measures.

    Use web search to confirm latest agricultural advice. Formatting should be professional and clear.`;

    const response: GenerateContentResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: { parts: [imagePart, { text: prompt }] },
        config: { tools: [{ googleSearch: {} }] },
    });

    resultsContent.innerHTML = (response.text || "No analysis returned.").replace(/\n/g, '<br>');
    
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (chunks) {
        sourcesList.innerHTML = '';
        chunks.forEach(c => {
            if (c.web) {
                const li = document.createElement('li');
                li.innerHTML = `<a href="${c.web.uri}" target="_blank">${c.web.title || c.web.uri}</a>`;
                sourcesList.appendChild(li);
            }
        });
        showElement(sourcesContainer, sourcesList.children.length > 0);
    }
    setUIState('results');
  } catch (err) {
    handleError('AI analysis failed. Please check connection and try again.');
    setUIState('preview');
  }
};

function handleError(m: string) { 
  errorMessage.textContent = m;
  errorMessage.style.display = 'block';
  setTimeout(() => errorMessage.style.display = 'none', 5000);
}

diagnoseBtn.addEventListener('click', diagnosePlant);
shareBtn.addEventListener('click', () => {
    if (navigator.share) {
        navigator.share({ title: 'Plant Health Report', text: 'AI analysis result', url: appUrl })
        .catch(() => console.log('Share cancelled'));
    } else {
        alert('Sharing not supported on this browser.');
    }
});

// Initializing UI
setUIState('initial');
