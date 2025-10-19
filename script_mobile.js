// ===================================================================
// SELECCIÓN DE ELEMENTOS DEL DOM
// ===================================================================
const splashScreen = document.getElementById('splash-screen');
const splashStatus = document.getElementById('splash-status');
const appContainer = document.getElementById('app-container');
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const captureBtn = document.getElementById('capture');
const retryBtn = document.getElementById('retry');
const resultsSection = document.getElementById('results');
const cameraPlaceholder = document.getElementById('camera-placeholder');
const loginBtn = document.getElementById('login-btn');
const currentUserSpan = document.getElementById('current-user');
const switchCameraBtn = document.getElementById('switch-camera-btn');
const registrationModal = document.getElementById('registration-modal');
const registerFaceCanvas = document.getElementById('register-face-canvas');
const userNameInput = document.getElementById('user-name-input');
const keyboardContainer = document.getElementById('keyboard-container');
const cancelRegisterBtn = document.getElementById('cancel-register-btn');
const registerBtn = document.getElementById('register-btn');
const leaderboardBtn = document.getElementById('leaderboard-btn');
const mapBtn = document.getElementById('map-btn');
const leaderboardModal = document.getElementById('leaderboard-modal');
const mapModal = document.getElementById('map-modal');
const closeLeaderboardBtn = document.getElementById('close-leaderboard-btn');
const closeMapBtn = document.getElementById('close-map-btn');
const leaderboardList = document.getElementById('leaderboard-list');

const achievementSound = new Audio('logro.mp3');
let map = null;

// ===================================================================
// ESTADO GLOBAL DE LA APLICACIÓN
// ===================================================================
let activeUser = null;
let faceMatcher = null;
let currentFaceDescriptor = null;
let videoDevices = [];
let currentDeviceIndex = 0;
let currentStream = null;
let isSwitchingCamera = false; // Bloqueo para evitar doble toque

// ===================================================================
// INICIALIZACIÓN DE LA APP Y FACE-API.JS
// ===================================================================
document.addEventListener('DOMContentLoaded', () => {
  splashStatus.textContent = 'Cargando modelos de IA...';
  setTimeout(async () => {
    try {
      await loadModels();
      splashStatus.textContent = 'Conectando con la base de datos...';
      await loadUsersFromDB();
      splashScreen.classList.add('splash-hidden');
      appContainer.classList.add('app-visible');
      splashScreen.addEventListener('transitionend', () => splashScreen.remove());
      await startCamera();
      createKeyboard();
      resetUI();
    } catch (error) {
      splashStatus.textContent = 'Error al cargar la aplicación.';
      console.error("Error crítico en la inicialización:", error);
    }
  }, 1000); 
});

async function loadModels() {
  const MODEL_URL = './models';
  await Promise.all([
    faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
  ]);
}

// ===================================================================
// LÓGICA DE LA CÁMARA (CON CAMBIO DE CÁMARA Y ZOOM CORREGIDOS)
// ===================================================================
async function startCamera() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    videoDevices = devices.filter(device => device.kind === 'videoinput');
    if (videoDevices.length === 0) throw new Error('No se encontraron cámaras.');
    switchCameraBtn.classList.toggle('hidden', videoDevices.length <= 1);
    const userFacingCameraIndex = videoDevices.findIndex(d => d.label.toLowerCase().includes('front'));
    currentDeviceIndex = userFacingCameraIndex !== -1 ? userFacingCameraIndex : 0;
    await initializeStream();
  } catch (err) {
    console.error("Error al inicializar la cámara:", err);
    cameraPlaceholder.innerHTML = `<i class="fas fa-exclamation-triangle text-3xl text-red-400 mb-2"></i><p>No se pudo acceder a la cámara.</p>`;
    cameraPlaceholder.classList.add('placeholder-visible');
    switchCameraBtn.classList.add('hidden');
  }
}

async function initializeStream() {
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
  }
  if (videoDevices.length === 0) return;

  const currentDevice = videoDevices[currentDeviceIndex];
  const constraints = { video: { deviceId: { exact: currentDevice.deviceId } } };
  
  const isFrontCamera = currentDevice.label.toLowerCase().includes('front');
  video.style.transform = isFrontCamera ? 'scaleX(-1)' : 'scaleX(1)';

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    currentStream = stream;
    video.srcObject = stream;
    await video.play();
    video.classList.remove('hidden');
    cameraPlaceholder.classList.remove('placeholder-visible');
  } catch (err) {
    console.error(`Error al iniciar stream:`, err);
    alert('No se pudo iniciar la cámara seleccionada.');
  } finally {
    isSwitchingCamera = false; // Desbloquear
    switchCameraBtn.disabled = false;
  }
}

function switchCamera() {
  if (isSwitchingCamera) return; // Si ya se está cambiando, no hacer nada
  isSwitchingCamera = true; // Bloquear
  switchCameraBtn.disabled = true;
  currentDeviceIndex = (currentDeviceIndex + 1) % videoDevices.length;
  initializeStream();
}

// ===================================================================
// LÓGICA DE LOGIN, REGISTRO, API, GAMIFICACIÓN, ETC.
// ===================================================================
// (El resto del código desde aquí es idéntico a la versión anterior y no necesita cambios.)

loginBtn.addEventListener('click', async () => {
  if (activeUser) { logoutUser(); return; }
  loginBtn.disabled = true;
  loginBtn.innerHTML = '<div class="loading-spinner mx-auto"></div>';
  try {
    const detections = await faceapi.detectSingleFace(video).withFaceLandmarks().withFaceDescriptor();
    if (!detections) { alert("No se detectó ninguna cara. Por favor, mira directamente a la cámara."); return; }
    const faceCanvas = document.createElement('canvas');
    const ctx = faceCanvas.getContext('2d');
    const { x, y, width, height } = detections.detection.box;
    faceCanvas.width = width; faceCanvas.height = height;
    ctx.drawImage(video, x, y, width, height, 0, 0, width, height);
    if (faceMatcher) {
      const bestMatch = faceMatcher.findBestMatch(detections.descriptor);
      if (bestMatch.label !== 'unknown') { await loginUser(bestMatch.label); } 
      else { currentFaceDescriptor = detections.descriptor; showRegistrationModal(faceCanvas); }
    } else {
      currentFaceDescriptor = detections.descriptor;
      showRegistrationModal(faceCanvas);
    }
  } catch (error) {
    console.error("Error durante el reconocimiento:", error);
    alert("Ocurrió un error al reconocer la cara.");
  } finally {
    if (!activeUser) {
      loginBtn.disabled = false;
      loginBtn.innerHTML = '<i class="fas fa-sign-in-alt mr-2"></i> <span class="text-sm">Login</span>';
    }
  }
});
async function loginUser(name) {
  try {
    const response = await fetch('api.php', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ action: 'getUserData', name: name }) });
    const userDataFromDB = await response.json();
    if (userDataFromDB.error) throw new Error(userDataFromDB.error);
    activeUser = userDataFromDB;
    updateUserInterface();
    syncAchievementsUI();
    currentUserSpan.textContent = `Hola, ${name}`;
    loginBtn.innerHTML = '<i class="fas fa-sign-out-alt mr-2"></i> <span class="text-sm">Logout</span>';
    loginBtn.classList.replace('bg-green-600', 'bg-red-600');
    loginBtn.classList.replace('hover:bg-green-700', 'hover:bg-red-700');
    loginBtn.disabled = false;
    captureBtn.disabled = false;
  } catch(error) {
    console.error("Error al cargar datos del usuario:", error);
    alert("No se pudo cargar el perfil del usuario.");
  }
}
function logoutUser() {
  activeUser = null;
  resetUI();
  currentUserSpan.textContent = '';
  loginBtn.innerHTML = '<i class="fas fa-sign-in-alt mr-2"></i> <span class="text-sm">Login</span>';
  loginBtn.classList.replace('bg-red-600', 'bg-green-600');
  loginBtn.classList.replace('hover:bg-red-700', 'hover:bg-green-700');
  captureBtn.disabled = true;
  resultsSection.classList.add('hidden');
}
function showRegistrationModal(faceImage) {
  const ctx = registerFaceCanvas.getContext('2d');
  ctx.clearRect(0, 0, registerFaceCanvas.width, registerFaceCanvas.height);
  ctx.drawImage(faceImage, 0, 0, registerFaceCanvas.width, registerFaceCanvas.height);
  userNameInput.value = '';
  registrationModal.classList.remove('hidden');
}
function hideRegistrationModal() { registrationModal.classList.add('hidden'); }
registerBtn.addEventListener('click', async () => {
  const name = userNameInput.value.trim();
  if (!name || !currentFaceDescriptor) { alert("Por favor, ingresa un nombre o documento."); return; }
  try {
    const response = await fetch('api.php', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ action: 'register', name: name, descriptor: Array.from(currentFaceDescriptor) })
    });
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    alert(`¡Usuario ${name} registrado con éxito!`);
    await loadUsersFromDB();
    hideRegistrationModal();
    await loginUser(name);
  } catch (error) {
    console.error("Error al registrar:", error);
    alert("No se pudo completar el registro. Es posible que el nombre de usuario ya exista.");
  }
});
cancelRegisterBtn.addEventListener('click', hideRegistrationModal);
async function loadUsersFromDB() {
  try {
    const response = await fetch('api.php', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ action: 'loadUsers' }) });
    const usersFromDB = await response.json();
    if (usersFromDB.error) throw new Error(usersFromDB.error);
    if (usersFromDB.length > 0) {
      const labeledDescriptors = usersFromDB.map(user => 
        new faceapi.LabeledFaceDescriptors(user.label, user.descriptors.map(d => new Float32Array(d)))
      );
      faceMatcher = new faceapi.FaceMatcher(labeledDescriptors);
    } else { faceMatcher = null; }
  } catch(error) {
    console.error("Error al cargar usuarios desde la BD:", error);
    faceMatcher = null;
  }
}
async function saveProgressToDB() {
    if (!activeUser) return;
    try {
        await fetch('api.php', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                action: 'updateProgress', userId: activeUser.id,
                progress: {
                    totalPoints: activeUser.total_points, currentStreak: activeUser.current_streak,
                    lastUseDate: activeUser.last_use_date,
                    totalImpact: {
                        co2: activeUser.total_co2_saved, water: activeUser.total_water_saved,
                        trees: activeUser.total_trees_saved,
                    },
                    achievements: activeUser.achievements
                }
            })
        });
    } catch (error) { console.error("Error al guardar el progreso en la BD:", error); }
}
async function analyzeImage(imageData) {
  if (!activeUser) { alert("Por favor, inicia sesión para registrar un objeto."); captureBtn.disabled = false; return; }
  cameraPlaceholder.innerHTML = `<div class="loading-spinner"></div><p>Analizando objeto...</p>`;
  cameraPlaceholder.classList.add('placeholder-visible');
  const base64Data = imageData.split(',')[1];
  try {
    const response = await fetch('analyze.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64Data, userId: activeUser.id }),
    });
    cameraPlaceholder.classList.remove('placeholder-visible');
    if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || errorData.error || 'Error del servidor.');
    }
    const data = await response.json();
    const { aiResult, updatedUser, pointsEarned } = data;
    activeUser = updatedUser;
    displayResults(aiResult, pointsEarned);
    updateUserInterface();
    syncAchievementsUI();
    updateAchievements();
  } catch (error) {
    console.error("Error al analizar la imagen:", error);
    cameraPlaceholder.innerHTML = `<i class="fas fa-exclamation-triangle text-3xl text-red-400 mb-4"></i><p>${error.message}</p>`;
    cameraPlaceholder.classList.add('placeholder-visible');
    retryBtn.disabled = false;
  } finally {
    captureBtn.disabled = false;
  }
}
function displayResults(result, pointsEarned) {
  resultsSection.classList.remove('hidden');
  document.getElementById('object-name').textContent = result.nombre;
  document.getElementById('points-earned').textContent = pointsEarned;
  const categoryElement = document.getElementById('object-category');
  const binIndicator = document.getElementById('bin-indicator');
  if (result.categoria === 'Reciclable') {
    categoryElement.innerHTML = `<span class="inline-block px-2 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium">${result.material || 'Reciclable'}</span>`;
    binIndicator.textContent = 'Caneca Blanca';
    binIndicator.className = 'px-2 py-0.5 rounded-full font-medium text-xs bg-white text-gray-800 border';
  } else if (result.categoria === 'Orgánico') {
    categoryElement.innerHTML = `<span class="inline-block px-2 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-medium">Orgánico</span>`;
    binIndicator.textContent = 'Caneca Verde';
    binIndicator.className = 'px-2 py-0.5 rounded-full text-white font-medium bg-green-600 text-xs';
  } else {
    categoryElement.innerHTML = `<span class="inline-block px-2 py-1 bg-red-100 text-red-800 rounded-full text-xs font-medium">No Reciclable</span>`;
    binIndicator.textContent = 'Caneca Negra';
    binIndicator.className = 'px-2 py-0.5 rounded-full text-white font-medium bg-gray-800 text-xs';
  }
}
function resetUI() {
    document.getElementById('total-points').textContent = '0';
    document.getElementById('current-streak').textContent = '0';
    document.getElementById('progress-bar').style.width = '0%';
    document.getElementById('progress-text').textContent = 'Inicia sesión para ver tu progreso';
    document.getElementById('total-water-saved').textContent = '0 L';
    document.getElementById('total-co2-saved').textContent = '0 kg';
    if (document.getElementById('total-trees-saved')) document.getElementById('total-trees-saved').textContent = '0';
    for (let i = 1; i <= 5; i++) {
        const el = document.getElementById(`achievement-${i}`);
        if(el) syncAchievementAppearance(el, false, i-1);
    }
}
function updateUserInterface() {
  if (!activeUser) { resetUI(); return; }
  document.getElementById('total-points').textContent = activeUser.total_points;
  document.getElementById('current-streak').textContent = activeUser.current_streak;
  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');
  const points = activeUser.total_points;
  let progressPercentage = 0;
  if (points < 50) { progressPercentage = (points / 50) * 100; progressText.textContent = `${points} / 50 pts`; } 
  else if (points < 250) { progressPercentage = ((points - 50) / 200) * 100; progressText.textContent = `${points} / 250 pts`; } 
  else if (points < 1000) { progressPercentage = ((points - 250) / 750) * 100; progressText.textContent = `${points} / 1000 pts`; } 
  else if (points < 5000) { progressPercentage = ((points - 1000) / 4000) * 100; progressText.textContent = `${points} / 5000 pts`; } 
  else { progressPercentage = 100; progressText.textContent = "¡Nivel Máximo!"; }
  progressBar.style.width = `${progressPercentage}%`;
  document.getElementById('total-water-saved').textContent = `${parseFloat(activeUser.total_water_saved).toFixed(2)} L`;
  document.getElementById('total-co2-saved').textContent = `${parseFloat(activeUser.total_co2_saved).toFixed(3)} kg`;
  document.getElementById('total-trees-saved').textContent = parseFloat(activeUser.total_trees_saved).toFixed(5);
  updateAchievements();
}
function updateAchievements() {
  if (!activeUser) return;
  const points = activeUser.total_points;
  const achievements = activeUser.achievements;
  const newAchievementsState = [ points >= 1, points >= 50, points >= 250, points >= 1000, points >= 5000 ];
  newAchievementsState.forEach((isUnlocked, index) => {
      if (isUnlocked && !achievements[index]) {
          unlockAchievement(index);
      }
  });
}
function syncAchievementsUI() {
  if (!activeUser) return;
  activeUser.achievements.forEach((isUnlocked, index) => {
      const el = document.getElementById(`achievement-${index + 1}`);
      if (el) syncAchievementAppearance(el, isUnlocked, index);
  });
}
function syncAchievementAppearance(el, isUnlocked, index) {
  const iconColors = ['text-green-500', 'text-blue-500', 'text-amber-500', 'text-purple-500', 'text-yellow-500'];
  const circleColors = ['bg-green-200', 'bg-blue-200', 'bg-amber-200', 'bg-purple-200', 'bg-yellow-200'];
  const icon = el.querySelector('i'), circle = el.querySelector('.rounded-full');
  if (isUnlocked) {
      el.classList.remove('achievement-locked');
      if (icon) { icon.classList.remove('text-gray-600'); icon.classList.add(iconColors[index]); }
      if (circle) { circle.classList.remove('bg-gray-300'); circle.classList.add(circleColors[index]); }
  } else {
      el.classList.add('achievement-locked');
      if (icon) { icon.classList.add('text-gray-600'); icon.classList.remove(...iconColors); }
      if (circle) { circle.classList.add('bg-gray-300'); circle.classList.remove(...circleColors); }
  }
}
async function unlockAchievement(achievementIndex) {
  if (!activeUser) return;
  activeUser.achievements[achievementIndex] = true;
  const el = document.getElementById(`achievement-${achievementIndex + 1}`);
  if (el) { el.classList.add('achievement-unlocked'); syncAchievementAppearance(el, true, achievementIndex); }
  achievementSound.play().catch(error => console.error("Error al reproducir el sonido:", error));
  await saveProgressToDB();
  showAchievementNotification(achievementIndex);
}
function showAchievementNotification(idx) {
  const achievements = [ "Principiante Ecológico", "Reciclador Consciente", "Guardián del Planeta", "Héroe del Reciclaje", "Leyenda Ecológica" ];
  const notification = document.createElement('div');
  notification.className = 'fixed bottom-4 right-4 bg-white rounded-lg shadow-lg p-4 max-w-xs transform transition-transform duration-500 z-50';
  notification.innerHTML = `<div class="flex items-center"><div class="mr-3"><i class="fas fa-trophy text-yellow-500 text-2xl"></i></div><div><h4 class="font-bold">¡Logro Desbloqueado!</h4><p class="text-sm">${achievements[idx]}</p></div></div>`;
  document.body.appendChild(notification);
  setTimeout(() => {
    notification.classList.add('translate-y-20', 'opacity-0');
    setTimeout(() => { if (document.body.contains(notification)) document.body.removeChild(notification); }, 500);
  }, 3000);
}
function createKeyboard() {
  const keys = ['1','2','3','4','5','6','7','8','9','0','Q','W','E','R','T','Y','U','I','O','P','A','S','D','F','G','H','J','K','L','Ñ','Z','X','C','V','B','N','M', 'DEL'];
  keyboardContainer.innerHTML = '';
  keys.forEach(key => {
    const keyEl = document.createElement('button');
    keyEl.textContent = key; keyEl.classList.add('keyboard-key');
    if (key === 'DEL') {
      keyEl.classList.add('special');
      keyEl.addEventListener('click', () => { userNameInput.value = userNameInput.value.slice(0, -1); });
    } else {
      keyEl.addEventListener('click', () => { userNameInput.value += key; });
    }
    keyboardContainer.appendChild(keyEl);
  });
}
captureBtn.addEventListener('click', () => {
  const ctx = canvas.getContext('2d');
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const imageData = canvas.toDataURL('image/jpeg', 0.9);
  document.getElementById('result-image').innerHTML = `<img src="${imageData}" class="w-full h-full object-cover" />`;
  captureBtn.disabled = true; retryBtn.disabled = false;
  analyzeImage(imageData);
});
retryBtn.addEventListener('click', () => {
  resultsSection.classList.add('hidden');
  captureBtn.disabled = false; retryBtn.disabled = true;
});

// Event listener CORREGIDO para prevenir el zoom
switchCameraBtn.addEventListener('click', (event) => {
  event.preventDefault();
  switchCamera();
});

leaderboardBtn.addEventListener('click', async () => {
    try {
        const response = await fetch('api.php', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ action: 'getLeaderboard' }) });
        const users = await response.json();
        if (!response.ok) throw new Error(users.error || 'Error del servidor');
        leaderboardList.innerHTML = '';
        users.forEach((user, index) => {
            const li = document.createElement('li');
            li.className = 'flex items-center justify-between p-2 rounded-lg ' + (index < 3 ? 'bg-amber-50 font-semibold' : '');
            li.innerHTML = `<div><span class="font-bold text-gray-700 mr-2">${index + 1}.</span><span class="text-gray-800">${user.username}</span></div><span class="font-bold text-green-600">${user.total_points} pts</span>`;
            leaderboardList.appendChild(li);
        });
        leaderboardModal.classList.remove('hidden');
    } catch (error) {
        console.error("Error al cargar el leaderboard:", error);
        alert("No se pudo cargar la tabla de clasificación.");
    }
});
mapBtn.addEventListener('click', () => {
    mapModal.classList.remove('hidden');
    if (!map) {
        initializeMap();
    } else {
        setTimeout(() => map.invalidateSize(), 100);
    }
});
closeLeaderboardBtn.addEventListener('click', () => leaderboardModal.classList.add('hidden'));
closeMapBtn.addEventListener('click', () => mapModal.classList.add('hidden'));
[leaderboardModal, mapModal].forEach(modal => {
    modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
    });
});
async function initializeMap() {
    map = L.map('map-container').setView([4.60971, -74.08175], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(position => {
            const userLatLng = [position.coords.latitude, position.coords.longitude];
            map.setView(userLatLng, 13);
            L.marker(userLatLng, {
                icon: L.icon({
                    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
                    iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
                })
            }).addTo(map).bindPopup("<b>Tu ubicación</b>").openPopup();
        }, () => { console.log("No se pudo obtener la geolocalización."); });
    }
    try {
        const response = await fetch('api.php', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ action: 'getMapPoints' }) });
        const points = await response.json();
        if (!response.ok) throw new Error(points.error || 'Error del servidor');
        if (points && points.length > 0) {
            points.forEach(point => {
                const lat = parseFloat(point.latitude);
                const lng = parseFloat(point.longitude);
                if (!isNaN(lat) && !isNaN(lng)) {
                    L.marker([lat, lng]).addTo(map)
                        .bindPopup(`<b>${point.name}</b><br>${point.address || ''}<br><small>Acepta: ${point.accepted_materials || 'Varios'}</small>`);
                }
            });
        }
    } catch (error) {
        console.error("Error al cargar los puntos de reciclaje:", error);
    }
}
