// admin/dashboard.js
let chartTopUsers = null, chartCategories = null, chartImpact = null;
let adminStream = null, modelsLoaded = false;
let adminMap = null, newPointMarker = null;
let geocodeMap = null, geocodeMarker = null;

document.addEventListener('DOMContentLoaded', () => {
    // --- Elementos DOM ---
    const loginForm = document.getElementById('login-form');
    const navItems = document.querySelectorAll('.sidebar-item');
    const views = document.querySelectorAll('.view-section');
    const userModal = document.getElementById('user-modal');
    const mainOverlay = document.getElementById('main-overlay');
    
    // --- INICIALIZACIÓN ---
    if (typeof isLoggedIn !== 'undefined' && isLoggedIn) {
        initDashboard();
    }

    // --- LÓGICA DE LOGIN ---
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = document.getElementById('username').value;
        const p = document.getElementById('password').value;
        const err = document.getElementById('login-error');
        err.textContent = '';
        try {
            const res = await fetch('login.php', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ username: u, password: p })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Error de autenticación.');
            if (data.success) window.location.reload();
        } catch (e) {
            err.textContent = e.message;
        }
    });

    document.getElementById('logout-btn').addEventListener('click', async () => {
        await fetch('logout.php');
        window.location.reload();
    });

    // --- NAVEGACIÓN ---
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetId = item.dataset.target;
            navItems.forEach(n => n.classList.remove('active'));
            item.classList.add('active');
            views.forEach(v => v.classList.remove('active-view'));
            document.getElementById(targetId).classList.add('active-view');
            
            stopRegisterCamera();
            
            if (targetId === 'view-dashboard') loadDashboardStats();
            if (targetId === 'view-users') loadUsersTable();
            if (targetId === 'view-rewards') loadRewards();
            if (targetId === 'view-recycling-points') initRecyclingPointsView();
            if (targetId === 'view-register') initRegisterCamera();
        });
    });

    const btnFilter = document.getElementById('btn-filter');
    btnFilter.addEventListener('click', loadDashboardStats);

    function initDashboard() {
        loadDashboardStats();
        loadAdminModels();
    }

    async function loadDashboardStats() {
        const startDate = document.getElementById('start-date').value;
        const endDate = document.getElementById('end-date').value;
        let url = `admin_api.php?action=getGeneralStats&startDate=${startDate}&endDate=${endDate}`;
        
        try {
            const res = await fetch(url);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            
            document.getElementById('dash-total-users').textContent = data.totalUsers;
            document.getElementById('dash-total-items').textContent = data.totalItems;
            document.getElementById('dash-total-co2').textContent = parseFloat(data.totals.total_co2 || 0).toFixed(2) + ' kg';
            document.getElementById('dash-total-water').textContent = parseFloat(data.totals.total_water || 0).toFixed(1) + ' L';
            renderTopUsersChart(data.topUsers);
            renderCategoriesChart(data.categories);
            renderImpactChart(data.totals);
        } catch(e) { console.error("Error cargando estadísticas del dashboard:", e); }
    }
    function renderTopUsersChart(users) {
        const ctx = document.getElementById('chart-top-users').getContext('2d');
        if(chartTopUsers) chartTopUsers.destroy();
        chartTopUsers = new Chart(ctx, { type: 'bar', data: { labels: users.map(u => u.username), datasets: [{ label: 'Puntos', data: users.map(u => u.total_points), backgroundColor: '#3b82f6' }] }, options: { indexAxis: 'y', responsive: true } });
    }
    function renderCategoriesChart(cats) {
        const ctx = document.getElementById('chart-categories').getContext('2d');
        if(chartCategories) chartCategories.destroy();
        chartCategories = new Chart(ctx, { type: 'doughnut', data: { labels: cats.map(c => c.category), datasets: [{ data: cats.map(c => c.count), backgroundColor: ['#22c55e', '#ef4444', '#eab308'] }] }, options: { responsive: true, maintainAspectRatio: false } });
    }
    function renderImpactChart(totals) {
        const ctx = document.getElementById('chart-impact').getContext('2d');
        if(chartImpact) chartImpact.destroy();
        chartImpact = new Chart(ctx, { type: 'bar', data: { labels: ['CO2 (kg)', 'Agua (L / 10)', 'Árboles'], datasets: [{ label: 'Impacto Total', data: [totals.total_co2, (totals.total_water || 0) / 10, totals.total_trees], backgroundColor: ['#64748b', '#06b6d4', '#22c55e'] }] }, options: { responsive: true } });
    }

    async function loadUsersTable() {
        const res = await fetch('admin_api.php?action=getAllUsers');
        const users = await res.json();
        const tbody = document.getElementById('users-table-body');
        tbody.innerHTML = '';
        users.forEach(u => {
            const tr = document.createElement('tr');
            tr.className = "hover:bg-gray-50 border-b";
            tr.innerHTML = `<td class="px-5 py-3 flex items-center"><div class="flex-shrink-0 w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-500 font-bold">${u.username.charAt(0).toUpperCase()}</div><div class="ml-3"><p class="text-gray-900 whitespace-no-wrap font-semibold">${u.username}</p></div></td><td class="px-5 py-3"><span class="bg-green-100 text-green-800 py-1 px-3 rounded-full text-xs font-bold">${u.total_points} pts</span></td><td class="px-5 py-3 text-sm text-gray-500">${u.last_use_date || 'Nunca'}</td><td class="px-5 py-3 text-right flex gap-2 justify-end"><button onclick="openUserDetails(${u.id})" class="bg-blue-500 hover:bg-blue-600 text-white py-1 px-3 rounded text-xs">Detalles</button><button onclick="deleteUser(${u.id}, '${u.username}')" class="bg-red-500 hover:bg-red-600 text-white py-1 px-3 rounded text-xs">Eliminar</button></td>`;
            tbody.appendChild(tr);
        });
    }

    window.openUserDetails = async (userId) => {
        const res = await fetch(`admin_api.php?action=getUserDetails&userId=${userId}`);
        const data = await res.json();
        const u = data.user;
        document.getElementById('modal-username').textContent = u.username;
        document.getElementById('modal-points').textContent = u.total_points;
        document.getElementById('modal-co2').textContent = parseFloat(u.total_co2_saved).toFixed(3) + ' kg';
        document.getElementById('modal-water').textContent = parseFloat(u.total_water_saved).toFixed(2) + ' L';
        document.getElementById('modal-trees').textContent = parseFloat(u.total_trees_saved).toFixed(5);
        const achContainer = document.getElementById('modal-achievements');
        achContainer.innerHTML = '';
        const achIcons = ['seedling', 'recycle', 'leaf', 'globe-americas', 'crown'], achColors = ['green', 'blue', 'amber', 'purple', 'yellow'];
        u.achievements.forEach((unlocked, i) => {
            const badge = document.createElement('span');
            badge.className = `px-2 py-1 rounded text-xs flex items-center gap-1 ${unlocked ? `bg-${achColors[i]}-100 text-${achColors[i]}-800` : 'bg-gray-100 text-gray-400'}`;
            badge.innerHTML = `<i class="fas fa-${achIcons[i]}"></i> Nivel ${i+1}`;
            achContainer.appendChild(badge);
        });
        const histBody = document.getElementById('modal-history-body');
        histBody.innerHTML = '';
        data.history.forEach(h => { histBody.innerHTML += `<tr class="border-b"><td class="px-2 py-1">${h.created_at}</td><td class="px-2 py-1 font-medium text-gray-800">${h.item_name}</td><td class="px-2 py-1"><span class="text-xs px-2 py-0.5 rounded ${h.category==='Reciclable'?'bg-green-100 text-green-800':(h.category==='Orgánico'?'bg-amber-100 text-amber-800':'bg-red-100 text-red-800')}">${h.category}</span></td><td class="px-2 py-1 text-right font-bold text-green-600">+${h.points_earned}</td></tr>`; });
        
        const rewardsRes = await fetch('admin_api.php?action=getRewards');
        const rewards = await rewardsRes.json();
        const rewardSelect = document.getElementById('redeem-reward-select');
        rewardSelect.innerHTML = '<option value="">-- Selecciona recompensa --</option>';
        rewards.forEach(r => rewardSelect.innerHTML += `<option value="${r.id}">${r.name} (${r.cost_in_points} pts)</option>`);

        document.getElementById('btn-redeem').onclick = () => redeemPoints(u.id);
        document.getElementById('btn-user-pdf').onclick = () => generatePDF('user-report-content', `Reporte_${u.username}`);
        document.getElementById('btn-delete-user').onclick = () => deleteUser(u.id, u.username);
        mainOverlay.classList.add('active');
        userModal.classList.remove('hidden');
    };
    window.closeUserModal = () => {
        mainOverlay.classList.remove('active');
        userModal.classList.add('hidden');
    };
    
    async function redeemPoints(userId) {
        const rewardId = document.getElementById('redeem-reward-select').value;
        if(!rewardId) return alert("Selecciona una recompensa.");
        if(!confirm(`¿Redimir esta recompensa? La acción no se puede deshacer.`)) return;
        const res = await fetch('admin_api.php', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({action: 'redeemPoints', userId, rewardId}) });
        const data = await res.json();
        if(res.ok && data.success) {
            alert("Puntos redimidos con éxito.");
            document.getElementById('modal-points').textContent = data.new_points;
            loadUsersTable();
        } else alert("Error: " + data.error);
    }

    window.generatePDF = async (elementId, filename) => {
        const element = document.getElementById(elementId);
        window.scrollTo(0,0); 
        html2canvas(element, { scale: 2 }).then(canvas => {
            const imgData = canvas.toDataURL('image/png');
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth(), pdfHeight = pdf.internal.pageSize.getHeight();
            const imgWidth = canvas.width, imgHeight = canvas.height;
            const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
            const imgX = (pdfWidth - imgWidth * ratio) / 2, imgY = 10;
            pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
            pdf.save(`${filename}_${new Date().toISOString().slice(0,10)}.pdf`);
        });
    };
    window.deleteUser = async (userId, username) => {
        if (!confirm(`¿Estás SEGURO de que deseas eliminar al usuario "${username}"? Esta acción es irreversible.`)) return;
        try {
            const response = await fetch('admin_api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'deleteUser', userId }) });
            const result = await response.json();
            if (!response.ok || result.error) throw new Error(result.error || 'Error del servidor');
            alert(`Usuario "${username}" eliminado.`);
            closeUserModal(); loadUsersTable(); loadDashboardStats();
        } catch (error) { alert(`Error: ${error.message}`); }
    };
    document.getElementById('create-admin-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = document.getElementById('new-admin-user').value;
        const p = document.getElementById('new-admin-pass').value;
        const res = await fetch('admin_api.php', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({action: 'createAdmin', username: u, password: p}) });
        const data = await res.json();
        if(data.success) { alert("Administrador creado."); e.target.reset(); }
        else alert("Error: " + data.error);
    });

    const adminVideo = document.getElementById('admin-video'), btnRegFace = document.getElementById('btn-register-face'), modelStatus = document.getElementById('model-status');
    async function loadAdminModels() {
        try {
            await Promise.all([ faceapi.nets.ssdMobilenetv1.loadFromUri('../models'), faceapi.nets.faceLandmark68Net.loadFromUri('../models'), faceapi.nets.faceRecognitionNet.loadFromUri('../models') ]);
            modelsLoaded = true;
            if(document.getElementById('view-register').classList.contains('active-view')) {
                btnRegFace.disabled = false; modelStatus.textContent = "Sistema listo.";
            }
        } catch(e) { console.error(e); modelStatus.textContent = "Error cargando IA."; }
    }
    async function initRegisterCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: {} });
            adminVideo.srcObject = stream; adminStream = stream;
            if(modelsLoaded) { btnRegFace.disabled = false; modelStatus.textContent = "Sistema listo. Encuadre al usuario."; }
            else modelStatus.textContent = "Cargando IA... Espere.";
        } catch(e) { alert("Error de cámara."); }
    }
    function stopRegisterCamera() { if(adminStream) adminStream.getTracks().forEach(track => track.stop()); }
    btnRegFace.addEventListener('click', async () => {
        const name = document.getElementById('reg-username').value.trim();
        if(!name) return alert("Ingrese un nombre.");
        btnRegFace.disabled = true;
        document.getElementById('camera-overlay').classList.remove('hidden');
        const detection = await faceapi.detectSingleFace(adminVideo).withFaceLandmarks().withFaceDescriptor();
        if(detection) {
            const descriptorObj = {...detection.descriptor};
            const res = await fetch('admin_api.php', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({action: 'registerUserFromAdmin', name, descriptor: descriptorObj}) });
            const data = await res.json();
            document.getElementById('camera-overlay').classList.add('hidden');
            btnRegFace.disabled = false;
            if(data.success) { alert("Usuario registrado."); document.getElementById('reg-username').value = ''; }
            else alert("Error: " + data.error);
        } else {
            document.getElementById('camera-overlay').classList.add('hidden');
            btnRegFace.disabled = false;
            alert("No se detectó rostro.");
        }
    });
    
    const rewardsTbody = document.getElementById('rewards-table-body');
    const rewardForm = document.getElementById('reward-form');
    const rewardFormTitle = document.getElementById('reward-form-title');
    const rewardIdInput = document.getElementById('reward-id');
    async function loadRewards() {
        const res = await fetch('admin_api.php?action=getRewards');
        const rewards = await res.json();
        rewardsTbody.innerHTML = '';
        rewards.forEach(r => { rewardsTbody.innerHTML += `<tr class="border-b"><td class="p-3">${r.name}</td><td class="p-3">${r.cost_in_points}</td><td class="p-3">${r.stock_available === null ? 'Ilimitado' : r.stock_available}</td><td class="p-3 text-right"><button onclick='editReward(${JSON.stringify(r)})' class="text-blue-500 hover:underline text-sm">Editar</button><button onclick='deleteReward(${r.id})' class="text-red-500 hover:underline text-sm ml-4">Eliminar</button></td></tr>`; });
    }
    rewardForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = rewardIdInput.value;
        const action = id ? 'updateReward' : 'addReward';
        const formData = {
            action, id, name: document.getElementById('reward-name').value, desc: document.getElementById('reward-desc').value,
            cost: document.getElementById('reward-cost').value, stock: document.getElementById('reward-stock').value,
        };
        const res = await fetch('admin_api.php', { method: 'POST', body: JSON.stringify(formData) });
        if(res.ok) { loadRewards(); rewardForm.reset(); rewardIdInput.value = ''; rewardFormTitle.textContent = 'Añadir Nueva Recompensa'; }
    });
    window.editReward = (reward) => {
        rewardFormTitle.textContent = 'Editar Recompensa';
        rewardIdInput.value = reward.id;
        document.getElementById('reward-name').value = reward.name;
        document.getElementById('reward-desc').value = reward.description;
        document.getElementById('reward-cost').value = reward.cost_in_points;
        document.getElementById('reward-stock').value = reward.stock_available;
    }
    window.deleteReward = async (id) => {
        if(!confirm("¿Eliminar esta recompensa?")) return;
        const res = await fetch('admin_api.php', { method: 'POST', body: JSON.stringify({ action: 'deleteReward', id }) });
        if(res.ok) loadRewards();
    }
    
    const pointForm = document.getElementById('recycling-point-form');
    const pointsList = document.getElementById('recycling-points-list');
    function initRecyclingPointsView() {
        if (!adminMap) {
            adminMap = L.map('admin-map-container').setView([4.60971, -74.08175], 5);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(adminMap);
            adminMap.on('click', (e) => {
                const { lat, lng } = e.latlng;
                document.getElementById('point-lat').value = lat.toFixed(6);
                document.getElementById('point-lng').value = lng.toFixed(6);
                if (newPointMarker) newPointMarker.setLatLng(e.latlng);
                else {
                    newPointMarker = L.marker(e.latlng, { draggable: true }).addTo(adminMap);
                    newPointMarker.on('dragend', (event) => {
                        const { lat, lng } = event.target.getLatLng();
                        document.getElementById('point-lat').value = lat.toFixed(6);
                        document.getElementById('point-lng').value = lng.toFixed(6);
                    });
                }
            });
        }
        setTimeout(() => adminMap.invalidateSize(), 100);
        loadRecyclingPoints();
    }
    async function loadRecyclingPoints() {
        const res = await fetch('admin_api.php?action=getRecyclingPoints');
        const points = await res.json();
        pointsList.innerHTML = '';
        adminMap.eachLayer(layer => { if (layer instanceof L.Marker && layer !== newPointMarker) adminMap.removeLayer(layer); });
        points.forEach(p => {
            pointsList.innerHTML += `<div class="flex justify-between items-center bg-gray-50 p-2 rounded"><div><p class="font-semibold">${p.name}</p><p class="text-xs text-gray-500">${p.accepted_materials || ''}</p></div><button onclick="deleteRecyclingPoint(${p.id})" class="text-red-500 hover:text-red-700 text-sm"><i class="fas fa-trash"></i></button></div>`;
            L.marker([p.latitude, p.longitude]).addTo(adminMap).bindPopup(`<b>${p.name}</b><br>${p.address}`);
        });
    }
    pointForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const formData = {
            action: 'addRecyclingPoint', name: document.getElementById('point-name').value,
            address: document.getElementById('point-address').value, lat: document.getElementById('point-lat').value,
            lng: document.getElementById('point-lng').value, materials: document.getElementById('point-materials').value
        };
        const res = await fetch('admin_api.php', { method: 'POST', body: JSON.stringify(formData) });
        if(res.ok) {
            loadRecyclingPoints(); pointForm.reset();
            if(newPointMarker) { adminMap.removeLayer(newPointMarker); newPointMarker = null; }
        } else alert("Error al guardar el punto.");
    });
    window.deleteRecyclingPoint = async (id) => {
        if(!confirm("¿Eliminar este punto de reciclaje?")) return;
        const res = await fetch('admin_api.php', { method: 'POST', body: JSON.stringify({ action: 'deleteRecyclingPoint', id }) });
        if(res.ok) loadRecyclingPoints();
    };

    const geocodeBtn = document.getElementById('geocode-btn');
    const geocodeModal = document.getElementById('geocode-modal');
    const closeGeocodeModalBtn = document.getElementById('close-geocode-modal');
    const cancelGeocodeBtn = document.getElementById('cancel-geocode-btn');
    const acceptCoordsBtn = document.getElementById('accept-coords-btn');

    geocodeBtn.addEventListener('click', async () => {
        const address = document.getElementById('point-address').value;
        if (!address) { alert("Por favor, ingresa una dirección para buscar."); return; }
        geocodeBtn.disabled = true; geocodeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        try {
            const response = await fetch(`admin_api.php?action=geocodeAddress&address=${encodeURIComponent(address)}`);
            const data = await response.json();
            if (data && data.length > 0) {
                const { lat, lon } = data[0];
                showGeocodeMap(parseFloat(lat), parseFloat(lon));
            } else { alert("Dirección no encontrada."); }
        } catch (error) {
            console.error("Error de geocodificación:", error);
            alert("Ocurrió un error al buscar la dirección.");
        } finally {
            geocodeBtn.disabled = false;
            geocodeBtn.innerHTML = '<i class="fas fa-search"></i>';
        }
    });
    function showGeocodeMap(lat, lng) {
        mainOverlay.classList.add('active');
        geocodeModal.classList.remove('hidden');
        setTimeout(() => {
            if (!geocodeMap) {
                geocodeMap = L.map('geocode-map').setView([lat, lng], 16);
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(geocodeMap);
            } else { geocodeMap.setView([lat, lng], 16); }
            if (geocodeMarker) { geocodeMarker.setLatLng([lat, lng]); } 
            else { geocodeMarker = L.marker([lat, lng], { draggable: true }).addTo(geocodeMap); }
            geocodeMap.invalidateSize();
        }, 10);
    }
    function closeGeocodeModal() {
        mainOverlay.classList.remove('active');
        geocodeModal.classList.add('hidden');
    }
    acceptCoordsBtn.addEventListener('click', () => {
        const { lat, lng } = geocodeMarker.getLatLng();
        document.getElementById('point-lat').value = lat.toFixed(6);
        document.getElementById('point-lng').value = lng.toFixed(6);
        closeGeocodeModal();
    });
    closeGeocodeModalBtn.addEventListener('click', closeGeocodeModal);
    cancelGeocodeBtn.addEventListener('click', closeGeocodeModal);
});