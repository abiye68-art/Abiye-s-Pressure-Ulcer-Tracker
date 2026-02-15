document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const form = document.getElementById('assessmentForm');
    const inputs = {
        patientId: document.getElementById('patientId'),
        patientList: document.getElementById('patientList'),
        newPatientBtn: document.getElementById('newPatientBtn'),
        date: document.getElementById('assessmentDate'),
        category: document.getElementById('woundCategory'),
        location: document.getElementById('woundLocation'), // New
        photo: document.getElementById('woundPhoto'), // New
        length: document.getElementById('length'),
        width: document.getElementById('width'),
        depth: document.getElementById('depth'),
        saveBtn: document.getElementById('saveBtn'),
        cancelEditBtn: document.getElementById('cancelEditBtn'),
        exportCsvBtn: document.getElementById('exportCsvBtn')
    };
    const display = {
        area: document.getElementById('calcArea'),
        volume: document.getElementById('calcVolume'),
        historyTable: document.getElementById('historyTableBody'),
        // Dashboard Elements
        dashboardSection: document.getElementById('clinicalDashboard'),
        dashPatientId: document.getElementById('dashPatientId'),
        dashStatusBadge: document.getElementById('dashStatusBadge'),
        advicePanel: document.getElementById('advicePanel'),
        dashPhotoContainer: document.getElementById('dashPhotoContainer'),
        dashLocationFilter: document.getElementById('dashLocationFilter') // New
    };

    const preview = {
        container: document.getElementById('imagePreviewContainer'),
        img: document.getElementById('imagePreview'),
        removeBtn: document.getElementById('removePhotoBtn')
    };

    const modal = {
        overlay: document.getElementById('imageModal'),
        img: document.getElementById('modalImage'),
        caption: document.getElementById('modalCaption'),
        closeBtn: document.getElementById('modalClose')
    };
    const searchInput = document.getElementById('searchPatient');

    // State
    const STORAGE_KEY = 'wound_healing_data';
    let assessments = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    let healingChart = null;
    let editingId = null; // Track if we are editing
    const clearAllBtn = document.getElementById('clearAllBtn');


    // Set default date to today
    inputs.date.valueAsDate = new Date();

    // Event Listeners
    form.addEventListener('submit', handleFormSubmit);
    ['length', 'width', 'depth'].forEach(id => {
        document.getElementById(id).addEventListener('input', updateRealTimeCalculations);
    });

    // Auto-load dashboard when typing Patient ID
    inputs.patientId.addEventListener('input', (e) => {
        const pid = e.target.value.trim().toUpperCase();
        if (pid) {
            updateDashboard(pid);
            // Also update the search box to keep them in sync? Optional, maybe just filter history
            loadHistory(pid);
            searchInput.value = pid;
        } else {
            display.dashboardSection.classList.add('hidden');
            loadHistory(); // Show all
        }
    });

    searchInput.addEventListener('input', (e) => {
        const pid = e.target.value.trim().toUpperCase();
        loadHistory(pid);
        if (pid) updateDashboard(pid);
        else display.dashboardSection.classList.add('hidden');
    });

    inputs.cancelEditBtn.addEventListener('click', cancelEdit);

    inputs.cancelEditBtn.addEventListener('click', cancelEdit);

    if (inputs.exportCsvBtn) {
        inputs.exportCsvBtn.addEventListener('click', () => {
            const patientId = display.dashPatientId.textContent.replace('(ID: ', '').replace(')', '').trim();
            exportToCSV(patientId);
        });
    }

    // Photo Preview Logic
    inputs.photo.addEventListener('change', handlePhotoSelect);
    preview.removeBtn.addEventListener('click', clearPhotoSelection);

    // Modal Close Logic
    modal.closeBtn.addEventListener('click', () => modal.overlay.classList.add('hidden'));
    modal.overlay.addEventListener('click', (e) => {
        if (e.target === modal.overlay) modal.overlay.classList.add('hidden');
    });

    // Dashboard Location Switcher
    display.dashLocationFilter.addEventListener('change', (e) => {
        const pid = display.dashPatientId.textContent.replace('(ID: ', '').replace(')', '').trim();
        const loc = e.target.value;
        if (pid) updateDashboard(pid, loc);
    });

    // Clear for New Patient
    inputs.newPatientBtn.addEventListener('click', () => {
        cancelEdit(); // Helper to reset form state
        inputs.patientId.value = '';
        display.dashboardSection.classList.add('hidden');
        loadHistory(); // Show empty/all history
        inputs.patientId.focus();
    });

    if (clearAllBtn) {
        clearAllBtn.addEventListener('click', clearAllData);
    }

    // Initial Load
    updateRealTimeCalculations();
    loadHistory();
    updatePatientList(); // Populate autocomplete

    // --- Core Functions ---

    function updateRealTimeCalculations() {
        const l = parseFloat(inputs.length.value) || 0;
        const w = parseFloat(inputs.width.value) || 0;
        const d = parseFloat(inputs.depth.value) || 0;

        const area = (l * w).toFixed(2);
        const volume = (l * w * d).toFixed(2);

        display.area.textContent = `${area} cm²`;
        display.volume.textContent = `${volume} cm³`;
    }

    async function handleFormSubmit(e) {
        e.preventDefault();

        const l = parseFloat(inputs.length.value);
        const w = parseFloat(inputs.width.value);
        const d = parseFloat(inputs.depth.value);
        const pid = inputs.patientId.value.trim().toUpperCase();

        let photoData = null;
        if (inputs.photo.files.length > 0) {
            try {
                photoData = await compressImage(inputs.photo.files[0]);
            } catch (err) {
                console.error("Image compression failed", err);
                alert("Failed to process image.");
            }
        } else if (editingId) {
            // Keep existing photo if editing and no new one selected
            const existing = assessments.find(a => a.id === editingId);
            if (existing) photoData = existing.photo;
        }

        const newAssessment = {
            id: editingId ? editingId : Date.now().toString(), // Use existing ID if editing
            patientId: pid,
            date: inputs.date.value,
            category: inputs.category.value,
            location: inputs.location.value.trim(), // New
            photo: photoData, // New
            dimensions: { l, w, d },
            area: (l * w).toFixed(2),
            volume: (l * w * d).toFixed(2),
            timestamp: new Date().toISOString()
        };

        if (editingId) {
            // Update existing
            const index = assessments.findIndex(a => a.id === editingId);
            if (index !== -1) {
                assessments[index] = newAssessment;
            }
            cancelEdit(); // Reset UI
        } else {
            // Create new
            assessments.push(newAssessment);
        }

        // Save to Local Storage
        saveToLocalStorage();

        // Update UI
        form.reset();
        inputs.date.valueAsDate = new Date();
        updateRealTimeCalculations();

        // Auto-select the patient to show dashboard
        if (!editingId) searchInput.value = pid; // Keep search focused on patient
        loadHistory(pid);
        updateDashboard(pid);
        updatePatientList();
    }

    function editAssessment(id) {
        const item = assessments.find(a => a.id === id);
        if (!item) return;

        // Populate Form
        inputs.patientId.value = item.patientId;
        inputs.date.value = item.date;
        inputs.category.value = item.category;
        inputs.location.value = item.location || '';
        inputs.length.value = item.dimensions.l;
        inputs.width.value = item.dimensions.w;
        inputs.depth.value = item.dimensions.d;

        // Show existing photo in preview if available
        if (item.photo) {
            preview.img.src = item.photo;
            preview.container.classList.remove('hidden');
        } else {
            preview.container.classList.add('hidden');
        }

        // Update UI State
        editingId = id;
        inputs.saveBtn.textContent = 'Update Assessment';
        inputs.cancelEditBtn.classList.remove('hidden');
        updateRealTimeCalculations();

        // Scroll to form
        document.querySelector('.input-section').scrollIntoView({ behavior: 'smooth' });
    }

    function cancelEdit() {
        editingId = null;
        form.reset();
        clearPhotoSelection();
        inputs.date.valueAsDate = new Date();
        inputs.saveBtn.textContent = 'Save Assessment';
        inputs.cancelEditBtn.classList.add('hidden');
        updateRealTimeCalculations();
    }

    function updatePatientList() {
        // Get unique Patient IDs
        const uniqueIds = [...new Set(assessments.map(a => a.patientId))].sort();
        inputs.patientList.innerHTML = uniqueIds.map(id => `<option value="${id}">`).join('');
    }

    function loadHistory(filterPatientId = '') {
        display.historyTable.innerHTML = '';

        let filteredData = assessments.sort((a, b) => new Date(b.date) - new Date(a.date));

        if (filterPatientId) {
            filteredData = filteredData.filter(a => a.patientId.includes(filterPatientId));
        }

        if (filteredData.length === 0) {
            display.historyTable.innerHTML = `<tr class="empty-state"><td colspan="8">No records found.</td></tr>`;
            return;
        }

        filteredData.forEach(item => {
            const row = document.createElement('tr');
            const location = item.location || '-';
            const photoHtml = item.photo
                ? `<img src="${item.photo}" style="height:40px; border-radius:4px; cursor:pointer;" onclick="window.openWithImage(this.src)" title="View Photo">`
                : '<span style="color:#ccc;">No Photo</span>';

            row.innerHTML = `
                <td>${item.date}</td>
                <td><small><strong>${location}</strong></small></td>
                <td><span class="badge cat-${item.category}">Cat ${item.category}</span></td>
                <td>${item.dimensions.l} x ${item.dimensions.w} x ${item.dimensions.d}</td>
                <td>${item.area}</td>
                <td>${item.volume}</td>
                <td>${photoHtml}</td>
                <td>
                    ${getStatusLabel(item)}
                    <button class="btn-icon btn-edit" onclick="window.editApp.edit('${item.id}')" title="Edit">✎</button>
                    <button class="btn-icon btn-delete" onclick="window.editApp.delete('${item.id}')" title="Delete">🗑</button>
                </td>
            `;
            display.historyTable.appendChild(row);
        });
    }

    // Helper for photo viewing (Lightbox Modal)
    window.openWithImage = (src, caption = '') => {
        modal.img.src = src;
        modal.caption.textContent = caption;
        modal.overlay.classList.remove('hidden');
    };

    // Expose functions to global scope for onclick handlers
    window.editApp = {
        edit: editAssessment,
        delete: deleteAssessment
    };

    function updateDashboard(patientId, specificLocation = '') {
        const patientData = assessments.filter(a => a.patientId === patientId);

        if (patientData.length === 0) {
            display.dashboardSection.classList.add('hidden');
            return;
        }

        display.dashboardSection.classList.remove('hidden');
        display.dashPatientId.textContent = `(ID: ${patientId})`;

        // Populate Location Selector
        const locations = [...new Set(patientData.map(a => a.location || 'Unknown'))].sort();
        const currentLoc = specificLocation || (locations.length > 0 ? locations[0] : '');

        display.dashLocationFilter.innerHTML = locations.map(loc =>
            `<option value="${loc}" ${loc === currentLoc ? 'selected' : ''}>Wound: ${loc}</option>`
        ).join('');

        // Filter data for the specific wound
        const filteredData = patientData
            .filter(a => (a.location || 'Unknown') === currentLoc)
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        if (filteredData.length === 0) {
            // Should not happen with current logic but handle just in case
            return;
        }

        // 1. Render Chart
        renderChart(filteredData);

        // 2. Clinical Advice & Status
        generateClinicalAdvice(filteredData);

        // 3. Show Latest Photo
        updateLatestPhoto(filteredData);
    }

    function updateLatestPhoto(data) {
        // Find latest record with a photo
        const latestWithPhoto = [...data].reverse().find(a => a.photo);
        display.dashPhotoContainer.innerHTML = '';

        if (latestWithPhoto) {
            const img = document.createElement('img');
            img.src = latestWithPhoto.photo;
            img.alt = `Wound at ${latestWithPhoto.location}`;
            img.title = "Click to enlarge";
            img.onclick = () => window.openWithImage(latestWithPhoto.photo, `Patient ID: ${latestWithPhoto.patientId} - ${latestWithPhoto.location} (${latestWithPhoto.date})`);
            display.dashPhotoContainer.appendChild(img);
        } else {
            display.dashPhotoContainer.innerHTML = '<p class="empty-state">No photo available for this patient</p>';
        }
    }

    function renderChart(data) {
        const ctx = document.getElementById('healingChart').getContext('2d');
        const labels = data.map(d => d.date);
        const areas = data.map(d => parseFloat(d.area));
        const volumes = data.map(d => parseFloat(d.volume));

        if (healingChart) {
            healingChart.destroy();
        }

        healingChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Surface Area (Size)',
                        data: areas,
                        borderColor: '#00A896', // Medical Teal
                        backgroundColor: 'rgba(0, 168, 150, 0.2)',
                        pointBackgroundColor: '#00A896',
                        pointRadius: 6, // Larger points
                        pointHoverRadius: 8,
                        tension: 0.3,
                        fill: true
                    },
                    {
                        label: 'Volume (Depth Impact)',
                        data: volumes,
                        borderColor: '#2F3E46', // Dark Slate
                        backgroundColor: 'rgba(47, 62, 70, 0)',
                        pointBackgroundColor: '#2F3E46',
                        borderDash: [5, 5], // Dashed line to distinguish
                        pointRadius: 6,
                        pointHoverRadius: 8,
                        tension: 0.3,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            font: { size: 14 }
                        }
                    },
                    title: {
                        display: true,
                        text: 'Wound Healing Progress (Lower Value = Better)',
                        font: {
                            size: 16,
                            weight: 'bold'
                        },
                        padding: {
                            bottom: 20
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function (context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += context.parsed.y + (context.datasetIndex === 0 ? ' cm²' : ' cm³');
                                }
                                return label;
                            },
                            footer: function (tooltipItems) {
                                return '↓ Downward line means healing';
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: 'Size (cm2) / Volume (cm3)',
                            font: { weight: 'bold' }
                        },
                        grid: {
                            color: '#f0f0f0'
                        }
                    },
                    x: {
                        title: {
                            display: true,
                            text: 'Assessment Date'
                        },
                        grid: {
                            display: false
                        }
                    }
                }
            }
        });
    }

    function generateClinicalAdvice(data) {
        if (data.length < 2) {
            display.dashStatusBadge.className = 'status-badge';
            display.dashStatusBadge.textContent = 'Initial Assessment';
            display.advicePanel.className = 'advice-panel';
            display.advicePanel.innerHTML = `<strong>Status:</strong> New Patient. Establish baseline.<br>Please re-assess in 7 days to track progress.`;
            return;
        }

        const current = data[data.length - 1]; // Latest
        const previous = data[data.length - 2]; // Previous

        const currArea = parseFloat(current.area);
        const prevArea = parseFloat(previous.area);
        let percentChange = 0;

        if (prevArea > 0) {
            // (Previous - Current) / Previous * 100. Positive = shrank (good). Negative = grew (bad).
            percentChange = ((prevArea - currArea) / prevArea) * 100;
        }

        const isHealing = percentChange > 0;
        const isDeteriorating = percentChange < 0;
        const isHighRisk = parseInt(current.category) >= 3;

        // Status Badge
        if (isHealing) {
            display.dashStatusBadge.className = 'status-badge status-healing';
            display.dashStatusBadge.textContent = `Healing (+${percentChange.toFixed(1)}%)`;
        } else if (isDeteriorating) {
            display.dashStatusBadge.className = 'status-badge status-deteriorating';
            display.dashStatusBadge.textContent = `Deteriorating (${percentChange.toFixed(1)}%)`;
        } else {
            display.dashStatusBadge.className = 'status-badge status-stable';
            display.dashStatusBadge.textContent = 'Stable (No Change)';
        }

        // Advice Logic
        let title = '';
        let message = '';
        let styleClass = 'advice-panel';

        if (isDeteriorating) {
            styleClass = 'advice-panel advice-critical';
            title = '⚠️ ALERT: DETERIORATION DETECTED';
            message = `Wound has increased in size by ${Math.abs(percentChange).toFixed(1)}%.<br>`;

            if (isHighRisk) {
                message += `<strong>CRITICAL ACTION:</strong> Patient is in High Risk Category (${current.category}).<br>
                1. Review treatment plan immediately.<br>
                2. Consider infection escalation protocol.<br>
                3. Schedule follow-up within 48 hours.`;
            } else {
                message += `Consider reviewing dressing type or checking for underlying infection.`;
            }
        } else if (isHealing) {
            styleClass = 'advice-panel advice-positive';
            title = '✓ POSITIVE PROGRESS';
            message = `Wound area improved by ${percentChange.toFixed(1)}%.<br>Current treatment plan appears effective. Continue monitoring.`;
        } else {
            // Stable
            if (isHighRisk) {
                styleClass = 'advice-panel advice-critical';
                title = '⚠ ACTION REQUIRED: STAGNATION';
                message = `High risk wound (Category ${current.category}) is not improving. <br>
                1. Review nutrition and offloading.<br>
                2. If no improvement by next visit, escalate to Tissue Viability Nurse.`;
            } else {
                title = 'Status: Stable';
                message = 'No significant change in wound area. Modify treatment if no improvement seen in 2 weeks.';
            }
        }

        display.advicePanel.className = styleClass;
        display.advicePanel.innerHTML = `<h3>${title}</h3><p>${message}</p>`;
    }

    function getStatusLabel(item) {
        if (parseInt(item.category) >= 3) return '<span style="color:var(--accent-color); font-weight:bold;">High Risk</span>';
        return '<span style="color:var(--primary-color);">Monitor</span>';
    }

    function saveToLocalStorage() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(assessments));
        } catch (e) {
            console.error("Storage failed", e);
            if (e.name === 'QuotaExceededError') {
                alert("⚠️ STORAGE FULL: The last assessment was saved but some data (possibly the photo) could not be stored in browser memory. Please try deleting old assessments or clearing storage.");
            } else {
                alert("Error saving data to browser memory.");
            }
        }
    }

    function deleteAssessment(id) {
        if (!confirm("Are you sure you want to delete this specific clinical entry? This cannot be undone.")) return;

        assessments = assessments.filter(a => a.id !== id);
        saveToLocalStorage();

        // Refresh UI
        const pid = inputs.patientId.value.trim().toUpperCase() || searchInput.value.trim().toUpperCase();
        loadHistory(pid);
        updatePatientList();

        // Refresh dashboard if it was showing this patient
        if (pid) updateDashboard(pid);
        else display.dashboardSection.classList.add('hidden');
    }

    function clearAllData() {
        if (!confirm("⚠️ CRITICAL: This will delete ALL patient records, photos, and history from this device forever. Continue?")) return;
        if (!confirm("Are you absolutely sure? There is NO backup.")) return;

        assessments = [];
        localStorage.removeItem(STORAGE_KEY);

        // Reset App State
        cancelEdit();
        inputs.patientId.value = '';
        searchInput.value = '';
        display.dashboardSection.classList.add('hidden');
        loadHistory();
        updatePatientList();

        alert("System Reset: All data cleared.");
    }

    // --- New Features ---

    // 1. Image Compression (Max 300px width/height)
    function compressImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target.result;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const MAX_SIZE = 300;
                    let width = img.width;
                    let height = img.height;

                    if (width > height) {
                        if (width > MAX_SIZE) {
                            height *= MAX_SIZE / width;
                            width = MAX_SIZE;
                        }
                    } else {
                        if (height > MAX_SIZE) {
                            width *= MAX_SIZE / height;
                            height = MAX_SIZE;
                        }
                    }

                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', 0.7)); // Compress to JPEG 70%
                };
            };
            reader.onerror = error => reject(error);
        });
    }

    // 2b. Export CSV (For Excel/Word)
    function exportToCSV(patientId) {
        const patientData = assessments.filter(a => a.patientId === patientId)
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        if (patientData.length === 0) {
            alert("No data to export for this patient.");
            return;
        }

        // CSV Header
        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Date,Location,Category,Length(cm),Width(cm),Depth(cm),Area(cm2),Volume(cm3),Advice\n";

        // CSV Rows
        patientData.forEach(item => {
            const row = [
                item.date,
                `"${item.location || '-'}"`,
                item.category,
                item.dimensions.l,
                item.dimensions.w,
                item.dimensions.d,
                item.area,
                item.volume,
                `"Assessment for patient ${item.patientId}"`
            ].join(",");
            csvContent += row + "\n";
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `wound_report_${patientId}_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    // --- Photo Helper Functions ---

    async function handlePhotoSelect(e) {
        const file = e.target.files[0];
        if (!file) {
            clearPhotoSelection();
            return;
        }

        try {
            const compressed = await compressImage(file);
            preview.img.src = compressed;
            preview.container.classList.remove('hidden');
        } catch (err) {
            console.error(err);
            alert("Error processing image.");
            clearPhotoSelection();
        }
    }

    function clearPhotoSelection() {
        inputs.photo.value = '';
        if (preview.img) preview.img.src = '';
        if (preview.container) preview.container.classList.add('hidden');
    }
});
