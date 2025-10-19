/* script.js
   Versión separada con:
   - Mejor gestión de errores (retries, mensajes)
   - UI dinámica (confetti, sonidos, toasts)
   - Feedback (mostrar descripción del modelo)
   - Guardado opcional a DB vía API
*/

/* ---------- Config ---------- */
// Endpoints (servidor): api.php se encargará de hablar con OpenAI o Gemini
const API_PROXY = './api.php';

/* ---------- DOM ---------- */
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const captureBtn = document.getElementById('capture');
const retryBtn = document.getElementById('retry');
const resultsSection = document.getElementById('results');
const impactSection = document.getElementById('impact');
const cameraPlaceholder = document.getElementById('camera-placeholder');
const cameraStatus = document.getElementById('camera-status');
const spinner = document.getElementById('spinner');
const overlayError = document.getElementById('overlay-error');
const overlayRetry = document.getElementById('overlay-retry');
const modelSelect = document.getElementById('model-select');

/* Results DOM */
const resultImage = document.getElementById('result-image');
const objectNameEl = document.getElementById('object-name');
const objectCategoryEl = document.getElementById('object-category');
const binIndicator = document.getElementById('bin-indicator');
const modelFeedback = document.getElementById('model-feedback');
const modelDescription = document.getElementById('model-description');
const pointsEarnedEl = document.getElementById('points-earned');

/* Progress DOM */
const totalPointsEl = document.getElementById('total-points');
const currentStreakEl = document.getElementById('current-streak');
const progressBar = document.getElementById('progress-bar');
const progressText = document.getElementById('progress-text');

/* Other */
const achievements = [
    { id: 1, min: 0 },
    { id: 2, min: 11 },
    { id: 3, min: 31 },
    { id: 4, min: 61 },
    { id: 5, min: 101 }
];

/* ---------- User data (local fallback) ---------- */
let userData = {
    totalPoints: 0,
    currentStreak: 0,
    lastUseDate: null,
    achievements: [false, false, false, false, false]
};

/* ---------- Util: Toasts & Sound ---------- */
function showToast(title, text = '', duration = 3500) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<div class="text-green-600"><i class="fas fa-info-circle"></i></div><div><strong>${title}</strong><div class="text-xs text-gray-600">${text}</div></div>`;
    document.body.appendChild(toast);
    toast.style.display = 'block';
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(()=> document.body.removeChild(toast), 350);
    }, duration);
}

function playBeep(freq = 880, length = 0.08) {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.1, ctx.currentTime + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + length);
        setTimeout(()=>{ o.stop(); ctx.close(); }, length*1000 + 50);
    } catch(e){
        // audio WebAudio puede fallar en algunos navegadores/HTTPS
    }
}

/* ---------- Camera handling ---------- */
async function startCamera() {
    cameraStatus.textContent = 'Iniciando cámara...';
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        video.srcObject = stream;
        await video.play();
        video.classList.remove('hidden');
        cameraPlaceholder.style.display = 'none';
        captureBtn.disabled = false;
        retryBtn.disabled = true;
        cameraStatus.textContent = 'Listo';
    } catch (err) {
        console.error('startCamera error:', err);
        cameraStatus.textContent = 'No se pudo acceder a la cámara';
        overlayError.classList.remove('hidden');
        overlayError.querySelector('#overlay-error-text').textContent = 'No se pudo acceder a la cámara. Revisa permisos o hardware.';
    }
}

overlayRetry?.addEventListener('click', () => {
    overlayError.classList.add('hidden');
    startCamera();
});

/* ---------- Capture & send ---------- */
captureBtn.addEventListener('click', async () => {
    disableControls(true);
    // set canvas size
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    const imageData = canvas.toDataURL('image/jpeg', 0.85);
    // show preview immediately
    resultImage.innerHTML = `<img src="${imageData}" class="w-full h-full object-cover">`;
    // send
    try {
        await analyzeImage(imageData, modelSelect.value);
    } catch (err) {
        console.error('capture error', err);
        showToast('Error', 'No se pudo analizar la imagen. Intenta de nuevo.');
    } finally {
        retryBtn.disabled = false;
    }
});

retryBtn.addEventListener('click', () => {
    resultsSection.classList.add('hidden');
    impactSection.classList.add('hidden');
    modelFeedback.classList.add('hidden');
    captureBtn.disabled = false;
    retryBtn.disabled = true;
});

/* ---------- analyzeImage con reintentos y manejo de errores ---------- */
async function analyzeImage(imageData, model = 'gemini') {
    // visual
    spinner.style.display = 'block';
    cameraPlaceholder.style.display = 'flex';
    cameraStatus.textContent = 'Analizando imagen...';
    modelFeedback.classList.add('hidden');

    // extraer base64
    const base64 = imageData.split(',')[1];

    const payload = {
        model: model,
        image: base64,
        // puedes enviar metadata adicional si lo deseas
    };

    // retry logic: 3 intentos con backoff exponencial
    const maxRetries = 3;
    let attempt = 0;
    let lastErr = null;

    while (attempt < maxRetries) {
        try {
            const response = await fetch(API_PROXY, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                credentials: 'same-origin'
            });

            if (!response.ok) {
                // si es 4xx/5xx, parsear mensaje y lanzar
                const txt = await response.text();
                throw new Error(`HTTP ${response.status}: ${txt}`);
            }

            const result = await response.json();

            // Expected shape:
            // { success: true, data: { nombre, categoria, descripcion, model_text } }
            if (result && result.success && result.data) {
                processResult(result.data);
                spinner.style.display = 'none';
                cameraPlaceholder.style.display = 'none';
                playBeep(880, 0.06);
                return;
            } else {
                throw new Error('Respuesta inválida del proxy');
            }
        } catch (err) {
            lastErr = err;
            console.warn(`Intento ${attempt+1} fallido:`, err);
            attempt++;
            // backoff
            await new Promise(r => setTimeout(r, 600 * Math.pow(2, attempt)));
        }
    }

    // si llegamos aquí, todos los intentos fallaron
    spinner.style.display = 'none';
    cameraPlaceholder.style.display = 'flex';
    cameraStatus.textContent = 'Error analizando la imagen';
    showToast('Error', 'No se pudo conectar con el servicio de IA. Intenta más tarde.');
    overlayError.classList.remove('hidden');
    overlayError.querySelector('#overlay-error-text').textContent = 'Error al analizar la imagen. ' + (lastErr ? lastErr.message : '');
    console.error('analyzeImage final error', lastErr);
}

/* ---------- Procesar resultado y UI dinámica ---------- */
function processResult(data) {
    // 'data' contiene: nombre, categoria, descripcion, model_text (opcional)
    resultsSection.classList.remove('hidden');

    const nombre = data.nombre || 'Objeto desconocido';
    const categoria = data.categoria || 'No Reciclable';
    const descripcion = data.descripcion || '';
    const rawModelText = data.model_text || '';

    objectNameEl.textContent = nombre;

    // Categoría visual
    if (categoria.toLowerCase().includes('recicl')) {
        objectCategoryEl.innerHTML = '<span class="inline-block px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs md:text-sm font-medium">Reciclable</span>';
        binIndicator.textContent = 'Caneca Blanca';
        binIndicator.className = 'px-2 py-1 rounded-full text-white font-medium bg-gray-200 text-xs md:text-sm';
        calculateEnvironmentalImpact(nombre);
    } else if (categoria.toLowerCase().includes('org')) {
        objectCategoryEl.innerHTML = '<span class="inline-block px-2 py-1 bg-amber-100 text-amber-800 rounded-full text-xs md:text-sm font-medium">Orgánico</span>';
        binIndicator.textContent = 'Caneca Verde';
        binIndicator.className = 'px-2 py-1 rounded-full text-white font-medium bg-green-600 text-xs md:text-sm';
        impactSection.classList.add('hidden');
    } else {
        objectCategoryEl.innerHTML = '<span class="inline-block px-2 py-1 bg-red-100 text-red-800 rounded-full text-xs md:text-sm font-medium">No Reciclable</span>';
        binIndicator.textContent = 'Caneca Negra';
        binIndicator.className = 'px-2 py-1 rounded-full text-white font-medium bg-gray-800 text-xs md:text-sm';
        impactSection.classList.add('hidden');
    }

    // Mostrar descripción de modelo (feedback)
    if (descripcion || rawModelText) {
        modelFeedback.classList.remove('hidden');
        modelDescription.textContent = descripcion || rawModelText.substring(0, 500);
    } else {
        modelFeedback.classList.add('hidden');
    }

    // Puntos
    const points = getPointsForCategory(categoria);
    pointsEarnedEl.textContent = `+${points}`;
    updateUserPoints(categoria, points);

    // confetti y sonido si es reciclable
    if (categoria.toLowerCase().includes('recicl')) {
        confetti({
            particleCount: 60,
            spread: 60,
            origin: { y: 0.6 }
        });
        playBeep(1200, 0.09);
    } else {
        playBeep(600, 0.06);
    }

    // Save to server optionally (if backend supports saving)
    saveProgressToServer().catch(()=>{/* no bloquear UX */});
}

/* ---------- Puntos y progreso ---------- */
function getPointsForCategory(category) {
    if (category.toLowerCase().includes('recicl')) return 10;
    if (category.toLowerCase().includes('org')) return 5;
    return 1;
}

function updateUserPoints(category, points) {
    userData.totalPoints = (userData.totalPoints || 0) + points;
    // show
    totalPointsEl.textContent = userData.totalPoints;
    pointsEarnedEl.textContent = `+${points}`;

    // update streak, interface and achievements
    updateStreak();
    updateUserInterface();
    saveLocal();
}

/* ---------- Streak logic ---------- */
function updateStreak() {
    const today = new Date().toDateString();
    const lastUse = userData.lastUseDate ? new Date(userData.lastUseDate).toDateString() : null;

    if (lastUse === today) {
        return; // ya usado hoy
    }

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    if (lastUse === yesterday.toDateString()) {
        userData.currentStreak = (userData.currentStreak || 0) + 1;
    } else {
        userData.currentStreak = 1;
    }

    userData.lastUseDate = new Date();
    currentStreakEl.textContent = userData.currentStreak;
}

/* ---------- UI: progress & achievements ---------- */
function updateUserInterface() {
    totalPointsEl.textContent = userData.totalPoints;
    currentStreakEl.textContent = userData.currentStreak || 0;

    // barra progreso
    let progressPercentage = 0;
    if (userData.totalPoints > 100) {
        progressPercentage = 100;
        progressText.textContent = "¡Máximo nivel!";
    } else if (userData.totalPoints > 60) {
        progressPercentage = ((userData.totalPoints - 60) / 40) * 100;
        progressText.textContent = `${userData.totalPoints} / 100 puntos`;
    } else if (userData.totalPoints > 30) {
        progressPercentage = ((userData.totalPoints - 30) / 30) * 100;
        progressText.textContent = `${userData.totalPoints} / 60 puntos`;
    } else if (userData.totalPoints > 10) {
        progressPercentage = ((userData.totalPoints - 10) / 20) * 100;
        progressText.textContent = `${userData.totalPoints} / 30 puntos`;
    } else {
        progressPercentage = (userData.totalPoints / 10) * 100;
        progressText.textContent = `${userData.totalPoints} / 10 puntos`;
    }
    progressBar.style.width = `${Math.max(0, Math.min(100, progressPercentage))}%`;

    // achievements
    achievements.forEach((ach, idx) => {
        if (userData.totalPoints >= ach.min && !userData.achievements[idx]) {
            unlockAchievement(idx);
        }
    });
}

/* ---------- Unlock achievement ---------- */
function unlockAchievement(idx) {
    userData.achievements[idx] = true;
    const el = document.getElementById(`achievement-${idx+1}`);
    if (!el) return;
    el.classList.remove('achievement-locked');
    el.classList.add('achievement-unlocked');
    const icon = el.querySelector('i');
    if (icon) {
        icon.classList.remove('text-gray-600');
        const colors = ['text-green-500','text-blue-500','text-amber-500','text-purple-500','text-yellow-500'];
        icon.classList.add(colors[idx] || 'text-green-500');
    }
    showToast('¡Logro desbloqueado!', el.querySelector('.achievement-content h4').innerText, 3000);

    // small confetti for important achievements
    confetti({ particleCount: 30, spread: 50, scalar: 0.8 });
}

/* ---------- Environmental impact (same mapping) ---------- */
function calculateEnvironmentalImpact(objectName) {
    const impactFactors = {
        'botella': { co2: 0.08, agua: 2.5, trees: 0.003 },
        'plástico': { co2: 0.07, agua: 2.0, trees: 0.002 },
        'plastico': { co2: 0.07, agua: 2.0, trees: 0.002 },
        'papel': { co2: 0.05, agua: 1.5, trees: 0.001 },
        'cartón': { co2: 0.06, agua: 1.8, trees: 0.0015 },
        'carton': { co2: 0.06, agua: 1.8, trees: 0.0015 },
        'vidrio': { co2: 0.04, agua: 1.2, trees: 0.001 },
        'lata': { co2: 0.09, agua: 3.0, trees: 0.004 },
        'aluminio': { co2: 0.1, agua: 3.2, trees: 0.0045 },
        'default': { co2: 0.06, agua: 2.0, trees: 0.002 }
    };

    let factors = impactFactors.default;
    const n = (objectName || '').toLowerCase();
    for (const key in impactFactors) {
        if (n.includes(key)) { factors = impactFactors[key]; break; }
    }

    document.getElementById('co2-saved').textContent = `${factors.co2} kg`;
    document.getElementById('trees-saved').textContent = factors.trees.toFixed(4);
    document.getElementById('water-saved').textContent = `${factors.agua} L`;
    impactSection.classList.remove('hidden');
}

/* ---------- Persistence: local & optional server save ---------- */
function saveLocal() {
    localStorage.setItem('ecoReciclaUserData', JSON.stringify(userData));
}

function loadLocal() {
    const s = localStorage.getItem('ecoReciclaUserData');
    if (s) {
        try {
            userData = JSON.parse(s);
            updateUserInterface();
        } catch(e) { console.warn('No se pudo parsear userData'); }
    }
}

/* Optional: enviar progreso al servidor (requiere implementación server-side) */
async function saveProgressToServer() {
    try {
        const resp = await fetch(API_PROXY + '?action=save_progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userData })
        });
        // no bloquear UX si falla
        return resp.ok;
    } catch (e) {
        return false;
    }
}

/* ---------- Helpers ---------- */
function disableControls(disable = true) {
    captureBtn.disabled = disable;
    retryBtn.disabled = !disable ? true : false;
}

/* ---------- Init ---------- */
document.addEventListener('DOMContentLoaded', () => {
    loadLocal();
    startCamera().catch(() => {});
    // initial UI
    currentStreakEl.textContent = userData.currentStreak || 0;
    totalPointsEl.textContent = userData.totalPoints || 0;
});
