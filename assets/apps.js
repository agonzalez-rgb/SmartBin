// ATENCIÓN: En producción, no exponga la clave. Use backend y variables de entorno.
const API_KEY = "AIzaSyCa-xY4GIfT1swqXNquc_8i4-rlZJ0GIm0";

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const captureBtn = document.getElementById('capture');
const retryBtn = document.getElementById('retry');
const resultsSection = document.getElementById('results');
const impactSection = document.getElementById('impact');
const cameraPlaceholder = document.getElementById('camera-placeholder');

let userData = {
  totalPoints: 0,
  currentStreak: 0,
  lastUseDate: null,
  achievements: [false, false, false, false, false]
};

function loadUserData() {
  try {
    const raw = localStorage.getItem('ecoReciclaUserData');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    userData = { totalPoints: 0, currentStreak: 0, lastUseDate: null, achievements: [false,false,false,false,false], ...parsed };
    updateUserInterface();
  } catch {
    localStorage.removeItem('ecoReciclaUserData');
  }
}

function saveUserData() {
  try { localStorage.setItem('ecoReciclaUserData', JSON.stringify(userData)); } catch {}
}

async function startCamera() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('getUserMedia no soportado');
    }
    const constraints = { video: { facingMode: { ideal: 'environment' } } };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = stream;
    await video.play();
    video.classList.remove('hidden');
    cameraPlaceholder.style.display = 'none';
    captureBtn.disabled = false;
  } catch (err) {
    console.error("Error al acceder a la cámara:", err);
    cameraPlaceholder.innerHTML = `
      <i class="fas fa-exclamation-triangle text-3xl md:text-5xl text-red-400 mb-2 md:mb-4"></i>
      <p class="text-gray-500 text-sm md:text-base">No se pudo acceder a la cámara</p>
      <p class="text-gray-400 text-xs md:text-sm">Usa HTTPS o localhost y concede permisos</p>
    `;
  }
}

captureBtn.addEventListener('click', () => {
  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 480;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0);
  const imageData = canvas.toDataURL('image/jpeg');

  document.getElementById('result-image').innerHTML = `<img src="${imageData}" class="w-full h-full object-cover" />`;

  captureBtn.disabled = true;
  retryBtn.disabled = false;

  analyzeImage(imageData);
});

retryBtn.addEventListener('click', () => {
  resultsSection.classList.add('hidden');
  impactSection.classList.add('hidden');
  document.getElementById('result-image').innerHTML = '';
  document.getElementById('object-name').textContent = '';
  document.getElementById('object-category').innerHTML = '';
  document.getElementById('bin-indicator').textContent = '';
  captureBtn.disabled = false;
  retryBtn.disabled = true;
});

async function analyzeImage(imageData) {
  cameraPlaceholder.innerHTML = `
    <div class="loading-spinner mx-auto mb-2 md:mb-4"></div>
    <p class="text-gray-500 text-sm md:text-base">Analizando imagen...</p>
  `;
  cameraPlaceholder.style.display = 'flex';

  const base64Data = imageData.split(',')[1];
  const apiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

  const requestBody = {
    contents: [{
      parts: [
        { text: "Analiza este objeto y clasifícalo en una de estas categorías: 'Reciclable', 'No Reciclable' u 'Orgánico'. Responde únicamente en formato JSON con las claves: nombre, categoria, descripcion." },
        { inline_data: { mime_type: "image/jpeg", data: base64Data } }
      ]
    }]
  };

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': API_KEY
      },
      body: JSON.stringify(requestBody)
    });

    const data = await response.json();
    cameraPlaceholder.style.display = 'none';

    if (data.candidates?.length) {
      const parts = data.candidates[0]?.content?.parts || [];
      const firstText = parts.find(p => typeof p.text === 'string')?.text || '';
      const jsonMatch = firstText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const result = JSON.parse(jsonMatch[0]);
        displayResults(result);
        updateUserPoints(result.categoria);
        updateStreak();
      } else {
        processTextResponse(firstText);
      }
    } else {
      throw new Error("Respuesta inválida de la API");
    }
  } catch (error) {
    console.error("Error al analizar la imagen:", error);
    cameraPlaceholder.innerHTML = `
      <i class="fas fa-exclamation-triangle text-3xl md:text-5xl text-red-400 mb-2 md:mb-4"></i>
      <p class="text-gray-500 text-sm md:text-base">Error al analizar</p>
      <p class="text-gray-400 text-xs md:text-sm">Intenta nuevamente</p>
    `;
    cameraPlaceholder.style.display = 'flex';
    retryBtn.disabled = false;
  }
}

function processTextResponse(responseText) {
  const result = {
    nombre: "Objeto desconocido",
    categoria: "No Reciclable",
    descripcion: "No se pudo identificar claramente el objeto"
  };
  const lower = (responseText || "").toLowerCase();
  if (lower.includes("reciclable")) result.categoria = "Reciclable";
  else if (lower.includes("orgánico") || lower.includes("organico")) result.categoria = "Orgánico";

  displayResults(result);
  updateUserPoints(result.categoria);
  updateStreak();
}

function displayResults(result) {
  resultsSection.classList.remove('hidden');

  document.getElementById('object-name').textContent = result.nombre;
  const categoryElement = document.getElementById('object-category');
  const binIndicator = document.getElementById('bin-indicator');

  if (result.categoria === 'Reciclable') {
    categoryElement.innerHTML = '<span class="inline-block px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs md:text-sm font-medium">Reciclable</span>';
    binIndicator.textContent = 'Caneca Blanca';
    binIndicator.className = 'px-2 py-1 rounded-full font-medium text-xs md:text-sm bg-white text-gray-800 border border-gray-300';
    calculateEnvironmentalImpact(result.nombre);
  } else if (result.categoria === 'Orgánico') {
    categoryElement.innerHTML = '<span class="inline-block px-2 py-1 bg-amber-100 text-amber-800 rounded-full text-xs md:text-sm font-medium">Orgánico</span>';
    binIndicator.textContent = 'Caneca Verde';
    binIndicator.className = 'px-2 py-1 rounded-full text-white font-medium bg-green-600 text-xs md:text-sm';
    impactSection.classList.add('hidden');
  } else {
    categoryElement.innerHTML = '<span class="inline-block px-2 py-1 bg-red-100 text-red-800 rounded-full text-xs md:text-sm font-medium">No Reciclable</span>';
    binIndicator.textContent = 'Caneca Negra';
    binIndicator.className = 'px-2 py-1 rounded-full text-white font-medium bg-gray-800 text-xs md:text-sm';
    impactSection.classList.add('hidden');
  }
}

function calculateEnvironmentalImpact(objectName) {
  const impactFactors = {
    'botella': { co2: 0.08, agua: 2.5, trees: 0.003 },
    'plástico': { co2: 0.07, agua: 2.0, trees: 0.002 },
    'plastico': { co2: 0.07, agua: 2.0, trees: 0.002 },
    'papel': { co2: 0.05, agua: 1.5, trees: 0.001 },
    'cartón': { co2: 0.06, agua: 1.8, trees: 0.0015 },
    'carton': { co2: 0.06, agua: 1.8, trees: 0.0015 },
    'vidrio': { co2: 0.04, agua: 1.2, trees: 0.001 },
    'botella de vidrio': { co2: 0.05, agua: 1.5, trees: 0.0015 },
    'lata': { co2: 0.09, agua: 3.0, trees: 0.004 },
    'aluminio': { co2: 0.10, agua: 3.2, trees: 0.0045 },
    'default': { co2: 0.06, agua: 2.0, trees: 0.002 }
  };

  let factors = impactFactors.default;
  const name = (objectName || '').toLowerCase();
  for (const key in impactFactors) {
    if (name.includes(key)) { factors = impactFactors[key]; break; }
  }

  document.getElementById('co2-saved').textContent = `${factors.co2} kg`;
  document.getElementById('trees-saved').textContent = factors.trees.toFixed(4);
  document.getElementById('water-saved').textContent = `${factors.agua} L`;

  impactSection.classList.remove('hidden');
}

function updateUserPoints(category) {
  let pointsEarned = 0;
  if (category === 'Reciclable') pointsEarned = 10;
  else if (category === 'Orgánico') pointsEarned = 5;
  else pointsEarned = 1;

  userData.totalPoints += pointsEarned;
  document.getElementById('points-earned').textContent = `${pointsEarned}`;
  updateUserInterface();
  saveUserData();
}

function updateStreak() {
  const today = new Date().toDateString();
  const lastUse = userData.lastUseDate ? new Date(userData.lastUseDate).toDateString() : null;
  if (lastUse === today) return;

  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  if (lastUse === yesterday.toDateString()) userData.currentStreak += 1;
  else userData.currentStreak = 1;

  userData.lastUseDate = new Date();
  saveUserData();
}

function updateUserInterface() {
  document.getElementById('total-points').textContent = userData.totalPoints;
  document.getElementById('current-streak').textContent = userData.currentStreak;

  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');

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
  progressBar.style.width = `${progressPercentage}%`;

  updateAchievements();
}

function updateAchievements() {
  if (userData.totalPoints >= 0 && !userData.achievements[0]) unlockAchievement(0);
  if (userData.totalPoints >= 11 && !userData.achievements[1]) unlockAchievement(1);
  if (userData.totalPoints >= 31 && !userData.achievements[2]) unlockAchievement(2);
  if (userData.totalPoints >= 61 && !userData.achievements[3]) unlockAchievement(3);
  if (userData.totalPoints >= 101 && !userData.achievements[4]) unlockAchievement(4);
}

function unlockAchievement(achievementIndex) {
  userData.achievements[achievementIndex] = true;

  const achievementElement = document.getElementById(`achievement-${achievementIndex + 1}`);
  if (!achievementElement) return;

  achievementElement.classList.remove('achievement-locked');
  achievementElement.classList.add('achievement-unlocked');

  const icon = achievementElement.querySelector('i');
  if (icon) {
    icon.classList.remove('text-gray-600');
    if (achievementIndex === 0) icon.classList.add('text-green-500');
    else if (achievementIndex === 1) icon.classList.add('text-blue-500');
    else if (achievementIndex === 2) icon.classList.add('text-amber-500');
    else if (achievementIndex === 3) icon.classList.add('text-purple-500');
    else if (achievementIndex === 4) icon.classList.add('text-yellow-500');
  }

  const circleElement = achievementElement.querySelector('.rounded-full');
  if (circleElement) {
    circleElement.classList.remove('bg-gray-300');
    if (achievementIndex === 0) circleElement.classList.add('bg-green-200');
    else if (achievementIndex === 1) circleElement.classList.add('bg-blue-200');
    else if (achievementIndex === 2) circleElement.classList.add('bg-amber-200');
    else if (achievementIndex === 3) circleElement.classList.add('bg-purple-200');
    else if (achievementIndex === 4) circleElement.classList.add('bg-yellow-200');
  }

  saveUserData();
  showAchievementNotification(achievementIndex);
}

function showAchievementNotification(achievementIndex) {
  const achievements = [
    "Principiante Ecológico",
    "Reciclador Consciente",
    "Guardián del Planeta",
    "Héroe del Reciclaje",
    "Leyenda Ecológica"
  ];

  const notification = document.createElement('div');
  notification.className = 'fixed bottom-4 right-4 bg-white rounded-lg shadow-lg p-3 md:p-4 max-w-xs transform transition-transform duration-500 translate-y-0 z-50';
  notification.innerHTML = `
    <div class="flex items-center">
      <div class="mr-3">
        <i class="fas fa-trophy text-yellow-500 text-xl md:text-2xl"></i>
      </div>
      <div>
        <h4 class="font-bold text-gray-800 text-sm md:text-base">¡Logro Desbloqueado!</h4>
        <p class="text-gray-600 text-xs md:text-sm">${achievements[achievementIndex]}</p>
      </div>
    </div>
  `;
  document.body.appendChild(notification);

  setTimeout(() => {
    notification.classList.add('translate-y-20', 'opacity-0');
    setTimeout(() => {
      if (document.body.contains(notification)) document.body.removeChild(notification);
    }, 500);
  }, 3000);
}

document.addEventListener('DOMContentLoaded', () => {
  loadUserData();
  startCamera();
});
