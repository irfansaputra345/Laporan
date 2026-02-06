const SPREADSHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1pY15mUsF04lzio8nsDK1Eva50r8BKfkV/export?format=csv';

// Status Aplikasi
let komoditasData = []; // Akan diisi dari CSV
let currentPrices = {};
let previousPrices = {};
let priceChanges = {};
let showOnlyChanges = false;
let savedData = JSON.parse(localStorage.getItem('pasarData')) || [];
let events = JSON.parse(localStorage.getItem('pasarEvents')) || [];
let uploadedImages = [];

// Inisialisasi
document.addEventListener('DOMContentLoaded', async () => {
    // 1. Pemuatan Awal dari Penyimpanan Lokal (untuk kecepatan)
    loadPreviousPrices();
    updateSummary();
    renderRiwayat();
    renderEvents();

    // 2. Ambil data dari Spreadsheet
    await fetchSpreadsheetData();

    // 3. Hubungkan ke Firebase jika tersedia
    if (typeof firebase !== 'undefined' && db) {
        syncWithFirebase();
    } else {
        console.warn('Firebase belum dikonfigurasi. Menggunakan mode Lokal.');
    }
});

// Sinkronisasi waktu nyata dengan Firebase
function syncWithFirebase() {
    // SINKRONISASI DATA HARGA
    db.collection("savedData").onSnapshot((querySnapshot) => {
        const firestoreData = [];
        querySnapshot.forEach((doc) => {
            firestoreData.push(doc.data());
        });

        if (firestoreData.length > 0) {
            // GABUNGKAN: Simpan catatan terbaru untuk setiap item/tanggal
            const merged = [...savedData];
            firestoreData.forEach(fItem => {
                const index = merged.findIndex(lItem =>
                    lItem.tanggal === fItem.tanggal &&
                    lItem.kode === fItem.kode &&
                    lItem.kualitas === fItem.kualitas &&
                    lItem.pedagang === fItem.pedagang
                );

                if (index > -1) {
                    // Perbarui jika data Firestore berbeda (disederhanakan: langsung timpa)
                    merged[index] = fItem;
                } else {
                    merged.push(fItem);
                }
            });
            savedData = merged;
            localStorage.setItem('pasarData', JSON.stringify(savedData));
            loadPreviousPrices(); // Render ulang dengan data baru
            renderRiwayat();
        }
    });

    // SINKRONISASI KEJADIAN
    db.collection("events").onSnapshot((querySnapshot) => {
        const firestoreEvents = [];
        querySnapshot.forEach((doc) => {
            firestoreEvents.push(doc.data());
        });

        if (firestoreEvents.length > 0) {
            events = firestoreEvents;
            localStorage.setItem('pasarEvents', JSON.stringify(events));
            renderEvents();
        }
    });
}

// Ambil dan uraikan CSV Spreadsheet
async function fetchSpreadsheetData() {
    try {
        const response = await fetch(SPREADSHEET_CSV_URL);
        const csvText = await response.text();
        const allRecords = parseCSV(csvText);

        // 1. Map all records to include a proper sortable tanggal
        const mappedRecords = allRecords.map(item => ({
            ...item,
            tanggal: `${item.tahun}-${item.bulan}-${item.hari}`
        }));

        // 2. Sort records descending to get the LATEST structure for deduplication
        const sortedRecords = [...mappedRecords].sort((a, b) => b.tanggal.localeCompare(a.tanggal));

        // 3. Populate Komoditas List (Unique items for the form)
        const uniqueItems = [];
        const seen = new Set();
        sortedRecords.forEach(item => {
            const key = `${item.kode}-${item.kualitas}-${item.pedagang}`;
            if (!seen.has(key)) {
                seen.add(key);
                uniqueItems.push(item);
            }
        });
        // Sort items by name for consistent grouping
        komoditasData = uniqueItems.sort((a, b) => a.nama.localeCompare(b.nama));

        // 4. Import all historical data into savedData
        mappedRecords.forEach(item => {
            const tanggal = item.tanggal;

            // Overwrite existing record from spreadsheet to ensure source of truth
            savedData = savedData.filter(d =>
                !(d.tanggal === tanggal &&
                    d.kode === item.kode &&
                    d.kualitas === item.kualitas &&
                    d.pedagang === item.pedagang)
            );

            savedData.push({
                id: Date.now() + Math.random(),
                tanggal: tanggal,
                tahun: item.tahun,
                bulan: item.bulan,
                hari: item.hari,
                kode: item.kode,
                komoditas: item.nama,
                kode_1: item.kode_1 || '',
                kualitas: item.kualitas,
                merk: item.merk,
                kode_2: item.kode_2 || '',
                pedagang: item.pedagang,
                harga: parseInt(item.hargaDefault) || 0,
                hargaLama: null,
                isChanged: false
            });
        });

        localStorage.setItem('pasarData', JSON.stringify(savedData));
        showNotification('Data harga berhasil disinkronisasi dari spreadsheet!', 'success');

        // Final refresh of current UI state
        loadPreviousPrices();
    } catch (error) {
        console.error('Error fetching spreadsheet data:', error);
        showNotification('Gagal memuat data dari Google Sheets. Menggunakan data cadangan.', 'error');
        // Fallback to initial data if fetch fails
        komoditasData = [
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Medium I', merk: 'C4', pedagang: 'Ibu Novi' },
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Medium II', merk: 'C4', pedagang: 'Ibu Novi' },
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Super I', merk: 'Rojolele', pedagang: 'Ibu Novi' },
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Super II', merk: 'Mentik', pedagang: 'Ibu Novi' },
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Bawah I', merk: 'Gilingan', pedagang: 'Ibu Novi' },
            { kode: '101001', nama: 'BERAS', kualitas: 'Beras Kualitas Bawah II', merk: 'No Merk', pedagang: 'Ibu Novi' },
            { kode: '102009', nama: 'DAGING AYAM RAS', kualitas: 'Segar', merk: 'No Merk', pedagang: 'Ibu Ika Puspita' },
            { kode: '102016', nama: 'DAGING SAPI', kualitas: 'Kualitas 1', merk: 'Bistik', pedagang: 'Ibu Hj. Asmudi' },
            { kode: '102016', nama: 'DAGING SAPI', kualitas: 'Kualitas 2', merk: 'Has', pedagang: 'Ibu Hj. Asmudi' },
            { kode: '105015', nama: 'TELUR AYAM RAS', kualitas: 'Segar', merk: 'No Merk', pedagang: 'Ibu Novi' },
            { kode: '109003', nama: 'BAWANG MERAH', kualitas: 'Ukuran Sedang', merk: 'No Merk', pedagang: 'Ibu Paiyem' },
            { kode: '109004', nama: 'BAWANG PUTIH', kualitas: 'Ukuran Sedang', merk: 'No Merk', pedagang: 'Ibu Paiyem' },
            { kode: '109029', nama: 'CABAI MERAH', kualitas: 'Besar - Segar', merk: 'TM', pedagang: 'Ibu Hj. Hadi Suparto' },
            { kode: '109029', nama: 'CABAI MERAH', kualitas: 'Keriting - Segar', merk: 'No Merk', pedagang: 'Ibu Hj. Hadi Suparto' },
            { kode: '109030', nama: 'CABAI RAWIT', kualitas: 'Hijau - Segar', merk: 'No Merk', pedagang: 'Ibu Hj. Hadi Suparto' },
            { kode: '109030', nama: 'CABAI RAWIT', kualitas: 'Merah - Segar', merk: 'No Merk', pedagang: 'Ibu Hj. Hadi Suparto' },
            { kode: '110004', nama: 'MINYAK GORENG', kualitas: 'Curah', merk: 'No Merk', pedagang: 'Ibu Wastuti' },
            { kode: '110004', nama: 'MINYAK GORENG', kualitas: 'Kemasan Bermerk 1', merk: 'Bimoli', pedagang: 'Ibu Wastuti' },
            { kode: '110004', nama: 'MINYAK GORENG', kualitas: 'Kemasan Bermerk 2', merk: 'Sania', pedagang: 'Ibu Wastuti' },
            { kode: '202006', nama: 'GULA PASIR', kualitas: 'Lokal', merk: 'No Merk', pedagang: 'Ibu Sulis' },
            { kode: '202006', nama: 'GULA PASIR', kualitas: 'Kualitas Premium', merk: 'Gulaku', pedagang: 'Ibu Sulis' }
        ];
    }
}

function parseCSV(csvText) {
    const lines = csvText.split('\n');
    const result = [];
    if (lines.length === 0) return result;

    const headers = lines[0].split(',');

    for (let i = 1; i < lines.length; i++) {
        if (!lines[i]) continue;
        const currentline = lines[i].split(',');
        const obj = {};
        for (let j = 0; j < headers.length; j++) {
            obj[headers[j].trim()] = currentline[j] ? currentline[j].trim() : '';
        }

        // Map to internal format, ensuring padStart for bulan/hari
        result.push({
            tahun: obj.TAHUN || '2026',
            bulan: String(obj.BULAN || '2').padStart(2, '0'),
            hari: String(obj.HARI || '01').padStart(2, '0'),
            kode: obj.KODE_0 || '',
            nama: obj.KOMODITAS || '',
            kode_1: obj.KODE_1 || '',
            kualitas: obj.KUALITAS || '',
            merk: obj.MERK || '',
            kode_2: obj.KODE_2 || '',
            pedagang: obj.PEDAGANG || '',
            hargaDefault: obj.HARGA || '0'
        });
    }

    return result;
}

// Get yesterday's date
function getYesterday() {
    const tahun = parseInt(document.getElementById('tahun').value);
    const bulan = parseInt(document.getElementById('bulan').value);
    const hari = parseInt(document.getElementById('hari').value);

    // Create date object (bulan - 1 because January is 0)
    const date = new Date(tahun, bulan - 1, hari);

    // Subtract one day
    date.setDate(date.getDate() - 1);

    return {
        tahun: date.getFullYear(),
        bulan: String(date.getMonth() + 1).padStart(2, '0'),
        hari: String(date.getDate()).padStart(2, '0')
    };
}

// Load previous prices (Latest available before selected date)
function loadPreviousPrices() {
    const tahun = document.getElementById('tahun').value;
    const bulan = String(document.getElementById('bulan').value).padStart(2, '0');
    const hari = String(document.getElementById('hari').value).padStart(2, '0');
    const selectedDate = `${tahun}-${bulan}-${hari}`;

    previousPrices = {};
    const savedTodayPrices = {};

    // Sort savedData by date descending to find newest ones easily
    const sortedData = [...savedData].sort((a, b) => b.tanggal.localeCompare(a.tanggal));

    komoditasData.forEach(item => {
        const key = `${item.kode}-${item.kualitas}-${item.pedagang}`;

        // Find price for TODAY
        const todayEntry = sortedData.find(d => d.tanggal === selectedDate && `${d.kode}-${d.kualitas}-${d.pedagang}` === key);
        if (todayEntry) {
            savedTodayPrices[key] = todayEntry.harga;
        }

        // Find LATEST price strictly BEFORE today
        const historicalEntry = sortedData.find(d => d.tanggal < selectedDate && `${d.kode}-${d.kualitas}-${d.pedagang}` === key);
        if (historicalEntry) {
            previousPrices[key] = historicalEntry.harga;
        }
    });

    // Reset current UI session state
    priceChanges = {};
    currentPrices = {};

    // Store savedTodayPrices in a global or pass it to generateCards
    window.savedTodayPrices = savedTodayPrices;

    generateCards();
    updateChangeSummary();

    const historicalCount = Object.keys(previousPrices).length;
    showNotification(`Siap! ${historicalCount} referensi harga terbaru ditemukan dari riwayat.`, 'info');
}

// Generate price cards
function generateCards(filter = '') {
    const container = document.getElementById('priceCards');
    if (!container) return;

    container.innerHTML = '';

    const filtered = filter
        ? komoditasData.filter(k => k.nama.includes(filter))
        : komoditasData;

    // Group by Category (nama)
    const groups = {};
    filtered.forEach((item, index) => {
        if (!groups[item.nama]) groups[item.nama] = [];
        groups[item.nama].push({ ...item, originalIndex: index });
    });

    let changedCount = 0;
    let sameCount = 0;

    Object.keys(groups).forEach(categoryName => {
        // Create Category Header
        const header = document.createElement('div');
        header.className = 'category-header';
        header.textContent = categoryName.charAt(0).toUpperCase() + categoryName.slice(1).toLowerCase();
        container.appendChild(header);

        groups[categoryName].forEach(item => {
            const index = item.originalIndex;
            const key = `${item.kode}-${item.kualitas}-${item.pedagang}`;

            const histPrice = previousPrices[key] || '';
            const savedToday = window.savedTodayPrices ? window.savedTodayPrices[key] : null;
            const isChanged = priceChanges[index] === true;

            // Value priority: Unsaved change > Saved today > Historical reference
            let displayPrice = '';
            if (isChanged) displayPrice = currentPrices[index];
            else if (savedToday) displayPrice = savedToday;
            else if (histPrice) displayPrice = histPrice;

            if (isChanged) changedCount++;
            else if (savedToday || histPrice) sameCount++;

            // Skip if only showing changes and this hasn't changed
            if (showOnlyChanges && !isChanged) return;

            const card = document.createElement('div');
            card.className = `price-card ${isChanged ? 'changed' : (savedToday || histPrice ? 'unchanged' : '')}`;
            card.id = `card-${index}`;

            card.innerHTML = `
                <div class="price-input-row">
                    <div class="price-label-text">${item.kualitas} Rp</div>
                    <div class="compact-input-group">
                        <input type="number" 
                               id="price_${index}" 
                               class="compact-input"
                               placeholder="0" 
                               value="${displayPrice}"
                               onchange="handlePriceChange(${index}, this.value, ${histPrice || savedToday || 0})"
                               style="${isChanged ? 'color: var(--primary) !important;' : (savedToday ? 'color: var(--success) !important;' : '')}">
                        <span class="unit-suffix">/kg</span>
                    </div>
                </div>
            `;
            container.appendChild(card);
        });
    });

    // Update stats
    const statTotal = document.getElementById('statTotal');
    const statChanged = document.getElementById('statChanged');
    const statSame = document.getElementById('statSame');
    const statsBar = document.getElementById('statsBar');

    if (statTotal) statTotal.textContent = filtered.length;
    if (statChanged) statChanged.textContent = changedCount;
    if (statSame) statSame.textContent = sameCount;
    if (statsBar) statsBar.style.display = 'flex';
}

function handlePriceChange(index, newValue, oldPrice) {
    const numValue = parseInt(newValue) || 0;
    currentPrices[index] = numValue;

    // Mark as changed if different from old price or if no old price
    if (numValue !== parseInt(oldPrice) || !oldPrice) {
        priceChanges[index] = true;
    } else {
        priceChanges[index] = false;
    }

    generateCards(document.getElementById('filterKomoditas').value);
    updateChangeSummary();
}

function updateChangeSummary() {
    const changed = Object.keys(priceChanges).filter(k => priceChanges[k]).length;
    const total = komoditasData.length;
    const usingYesterday = total - changed;

    const summary = document.getElementById('changeSummary');
    if (!summary) return;

    if (changed === 0) {
        summary.innerHTML = `
            <p>📋 <strong>Semua komoditas</strong> akan menggunakan harga kemarin.</p>
            <p style="color: var(--text-muted); margin-top: 5px;">Ubah harga pada item yang berbeda saja.</p>
        `;
    } else {
        summary.innerHTML = `
            <p>✏️ <strong>${changed} komoditas</strong> akan diupdate dengan harga baru</p>
            <p>📋 <strong>${usingYesterday} komoditas</strong> tetap menggunakan harga kemarin</p>
            <p style="color: var(--success); margin-top: 10px; font-weight: bold;">
                Total yang akan disimpan: ${total} data
            </p>
        `;
    }
}

function showOnlyChanged() {
    showOnlyChanges = true;
    generateCards(document.getElementById('filterKomoditas').value);
    showNotification('Menampilkan hanya komoditas yang diubah', 'info');
}

function showAll() {
    showOnlyChanges = false;
    generateCards(document.getElementById('filterKomoditas').value);
    showNotification('Menampilkan semua komoditas', 'info');
}

function copyAllFromYesterday() {
    komoditasData.forEach((item, index) => {
        const key = `${item.kode}-${item.kualitas}-${item.pedagang}`;
        if (previousPrices[key] && currentPrices[index] === undefined) {
            currentPrices[index] = previousPrices[key];
            priceChanges[index] = false;
        }
    });
    generateCards(document.getElementById('filterKomoditas').value);
    updateChangeSummary();
    showNotification('Semua harga kemarin disalin!', 'success');
}

function filterCards() {
    const filter = document.getElementById('filterKomoditas').value;
    generateCards(filter);
}

// Tab navigation
function showTab(tabName) {
    document.querySelectorAll('.section').forEach(s => {
        s.classList.remove('active');
        s.style.display = 'none';
    });

    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));

    const target = document.getElementById(tabName);
    if (target) {
        target.style.display = 'block';
        setTimeout(() => target.classList.add('active'), 10);
    }

    // Find button with specific onclick
    const buttons = document.querySelectorAll('.tab');
    buttons.forEach(btn => {
        if (btn.getAttribute('onclick').includes(tabName)) {
            btn.classList.add('active');
        }
    });
}

// Save all prices
function saveAllPrices() {
    const tahun = document.getElementById('tahun').value;
    const bulan = String(document.getElementById('bulan').value).padStart(2, '0');
    const hari = String(document.getElementById('hari').value).padStart(2, '0');
    const tanggal = `${tahun}-${bulan}-${hari}`;

    let countNew = 0;
    let countCopied = 0;
    const exportDataRows = [];

    komoditasData.forEach((item, index) => {
        const key = `${item.kode}-${item.kualitas}-${item.pedagang}`;
        let harga;
        let isNewPrice = false;

        if (priceChanges[index] === true) {
            harga = currentPrices[index];
            isNewPrice = true;
            countNew++;
        } else if (window.savedTodayPrices && window.savedTodayPrices[key]) {
            harga = window.savedTodayPrices[key];
            countCopied++;
        } else if (previousPrices[key]) {
            harga = previousPrices[key];
            countCopied++;
        } else {
            return;
        }

        // Collect data for Excel Export
        exportDataRows.push([
            tahun, bulan, hari, item.kode, item.nama,
            item.kode_1 || '', item.kualitas, item.merk, item.kode_2 || '', item.pedagang, parseInt(harga)
        ]);

        // Remove old data for this item on this date if exists
        savedData = savedData.filter(d =>
            !(d.tanggal === tanggal &&
                d.kode === item.kode &&
                d.kualitas === item.kualitas &&
                d.pedagang === item.pedagang)
        );

        savedData.push({
            id: Date.now() + index,
            tanggal: tanggal,
            tahun: tahun,
            bulan: bulan,
            hari: hari,
            kode: item.kode,
            komoditas: item.nama,
            kode_1: item.kode_1 || '',
            kualitas: item.kualitas,
            merk: item.merk,
            kode_2: item.kode_2 || '',
            pedagang: item.pedagang,
            harga: parseInt(harga),
            hargaLama: previousPrices[key] || null,
            isChanged: isNewPrice
        });
    });

    if (exportDataRows.length === 0) {
        showNotification('Tidak ada data harga yang diisi!', 'warning');
        return;
    }

    // Save to LocalStorage
    localStorage.setItem('pasarData', JSON.stringify(savedData));

    // SAVE TO FIREBASE
    if (typeof db !== 'undefined') {
        exportDataRows.forEach((row, i) => {
            // We use a specific ID to avoid duplicates: TANGGAL_KODE_KUALITAS_PEDAGANG
            const item = komoditasData.find(k => k.kode === row[3] && k.kualitas === row[6] && k.pedagang === row[9]);
            if (item) {
                const docId = `${tanggal}_${item.kode}_${item.kualitas}_${item.pedagang}`.replace(/\s+/g, '_');
                const dataToSave = savedData.find(d =>
                    d.tanggal === tanggal &&
                    d.kode === item.kode &&
                    d.kualitas === item.kualitas &&
                    d.pedagang === item.pedagang
                );

                if (dataToSave) {
                    db.collection("savedData").doc(docId).set(dataToSave)
                        .catch(err => console.error("Firebase Save Error:", err));
                }
            }
        });
    }

    // TRIGGER EXCEL DOWNLOAD
    if (typeof XLSX !== 'undefined') {
        const wb = XLSX.utils.book_new();
        const headers = ['TAHUN', 'BULAN', 'HARI', 'KODE_0', 'KOMODITAS', 'KODE_1', 'KUALITAS', 'MERK', 'KODE_2', 'PEDAGANG', 'HARGA'];
        const wsData = [headers, ...exportDataRows];
        const ws = XLSX.utils.aoa_to_sheet(wsData);
        XLSX.utils.book_append_sheet(wb, ws, 'Data Harga');
        XLSX.writeFile(wb, `Pasar_Kranggan_${tanggal}.xlsx`);
    }

    currentPrices = {};
    priceChanges = {};

    loadPreviousPrices(); // Reload to update state
    renderRiwayat();
    updateSummary();
    showNotification(`✓ Berhasil! Data disimpan dan Excel diunduh (${tanggal}).`, 'success');
}

// Image handling
function handleImages(event) {
    const files = event.target.files;
    for (let file of files) {
        const reader = new FileReader();
        reader.onload = function (e) {
            uploadedImages.push(e.target.result);
            renderImages();
        };
        reader.readAsDataURL(file);
    }
}

function renderImages() {
    const container = document.getElementById('imagePreview');
    container.innerHTML = uploadedImages.map((img, i) => `
        <div class="image-item">
            <img src="${img}" alt="Uploaded">
            <button class="remove-img" onclick="removeImage(${i})">×</button>
        </div>
    `).join('');
}

function removeImage(index) {
    uploadedImages.splice(index, 1);
    renderImages();
}

// Save event
function saveEvent() {
    const tahun = document.getElementById('tahun').value;
    const bulan = document.getElementById('bulan').value;
    const hari = document.getElementById('hari').value;
    const deskripsi = document.getElementById('deskripsiKejadian').value;

    if (!deskripsi) {
        showNotification('Mohon isi deskripsi kejadian', 'warning');
        return;
    }

    const eventData = {
        id: Date.now(),
        tanggal: `${tahun}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}`,
        jenis: document.getElementById('jenisKejadian').value,
        komoditas: document.getElementById('komoditasKejadian').value,
        deskripsi: deskripsi,
        dampak: document.getElementById('dampakHarga').value,
        gambar: [...uploadedImages]
    };

    events.push(newEvent);
    localStorage.setItem('pasarEvents', JSON.stringify(events));

    // SAVE TO FIREBASE
    if (typeof db !== 'undefined') {
        const docId = `event_${Date.now()}`;
        db.collection("events").doc(docId).set(newEvent)
            .catch(err => console.error("Firebase Event Save Error:", err));
    }

    // Reset form
    document.getElementById('deskripsiKejadian').value = '';
    document.getElementById('dampakHarga').value = '';
    uploadedImages = [];
    renderImages();
    renderEvents();

    showNotification('Kejadian berhasil disimpan!', 'success');
}

function renderEvents() {
    const container = document.getElementById('eventsList');
    if (events.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Belum ada kejadian tercatat</p></div>';
        return;
    }

    container.innerHTML = events.slice().reverse().map(e => `
        <div class="event-section-inner" style="border-left: 4px solid var(--warning);">
            <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
                <strong>${e.tanggal}</strong>
                <span class="badge" style="background:var(--warning); color:black;">${e.jenis}</span>
            </div>
            <p><strong>Komoditas:</strong> ${e.komoditas || '-'}</p>
            <p style="margin: 10px 0;">${e.deskripsi}</p>
            ${e.dampak ? `<p style="color: var(--danger); font-weight:500;">Dampak: ${e.dampak}</p>` : ''}
            ${e.gambar.length > 0 ? `<p style="color: var(--info); margin-top:10px;">📷 ${e.gambar.length} gambar</p>` : ''}
            <button onclick="deleteEvent(${e.id})" class="btn btn-danger" style="margin-top:10px; padding:0.5rem;">Hapus</button>
        </div>
    `).join('');
}

function deleteEvent(id) {
    if (confirm('Hapus kejadian ini?')) {
        events = events.filter(e => e.id !== id);
        localStorage.setItem('pasarEvents', JSON.stringify(events));
        renderEvents();
        showNotification('Kejadian dihapus!', 'info');
    }
}

// Render riwayat
function renderRiwayat() {
    const tbody = document.getElementById('riwayatTable');
    if (!tbody) return;

    if (savedData.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="empty-state">
                    Belum ada data tersimpan
                </td>
            </tr>`;
        return;
    }

    tbody.innerHTML = savedData.slice().reverse().map(d => {
        const changeText = d.hargaLama ?
            (d.harga > d.hargaLama ? `↗️ +Rp ${(d.harga - d.hargaLama).toLocaleString()}` :
                d.harga < d.hargaLama ? `↘️ -Rp ${(d.hargaLama - d.harga).toLocaleString()}` :
                    '➡️ Sama') : 'Baru';

        const changeStyle = d.hargaLama ?
            (d.harga > d.hargaLama ? 'color: var(--danger);' :
                d.harga < d.hargaLama ? 'color: var(--success);' :
                    'color: var(--text-muted);') : 'color: var(--primary);';

        return `
        <tr>
            <td>${d.tanggal}</td>
            <td><span class="badge badge-${getBadgeClass(d.komoditas)}">${d.komoditas}</span></td>
            <td>${d.kualitas}</td>
            <td>${d.merk}</td>
            <td>${d.pedagang}</td>
            <td>${d.hargaLama ? 'Rp ' + parseInt(d.hargaLama).toLocaleString() : '-'}</td>
            <td style="font-weight: bold; color: var(--text);">Rp ${parseInt(d.harga).toLocaleString()}</td>
            <td style="font-weight: 500; ${changeStyle}">${changeText}</td>
            <td><button onclick="deleteData(${d.id})" class="btn btn-danger" style="padding: 0.5rem;">Hapus</button></td>
        </tr>
    `}).join('');
}

function getBadgeClass(komoditas) {
    if (komoditas.includes('BERAS')) return 'beras';
    if (komoditas.includes('DAGING')) return 'daging';
    if (komoditas.includes('TELUR')) return 'telur';
    if (komoditas.includes('CABAI') || komoditas.includes('BAWANG')) return 'sayur';
    if (komoditas.includes('MINYAK') || komoditas.includes('GULA')) return 'minyak';
    return 'secondary';
}

function deleteData(id) {
    if (confirm('Hapus data ini?')) {
        savedData = savedData.filter(d => d.id !== id);
        localStorage.setItem('pasarData', JSON.stringify(savedData));
        renderRiwayat();
        updateSummary();
        showNotification('Data dihapus!', 'info');
    }
}

// Update summary
function updateSummary() {
    document.getElementById('totalKomoditas').textContent = savedData.length;

    const uniquePedagang = new Set(savedData.map(d => d.pedagang));
    document.getElementById('totalPedagang').textContent = uniquePedagang.size;

    const avg = savedData.length > 0
        ? savedData.reduce((a, b) => a + b.harga, 0) / savedData.length
        : 0;
    document.getElementById('avgHarga').textContent = 'Rp ' + Math.round(avg).toLocaleString();
}

// Export to Excel
function exportToExcel() {
    if (typeof XLSX === 'undefined') {
        showNotification('Library Excel belum siap', 'error');
        return;
    }

    const wb = XLSX.utils.book_new();

    // Data Harga
    const data = [
        ['TAHUN', 'BULAN', 'HARI', 'KODE_0', 'KOMODITAS', 'KODE_1', 'KUALITAS', 'MERK', 'KODE_2', 'PEDAGANG', 'HARGA']
    ];

    savedData.forEach(d => {
        data.push([
            d.tahun, d.bulan, d.hari, d.kode, d.komoditas,
            d.kode_1 || '', d.kualitas, d.merk, d.kode_2 || '', d.pedagang, d.harga
        ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Data Harga');

    // Download
    const date = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Pasar_Kranggan_${date}.xlsx`);
    showNotification('File Excel berhasil diunduh!', 'success');
}

function exportEventsToExcel() {
    const wb = XLSX.utils.book_new();

    const data = [
        ['TANGGAL', 'JENIS_KEJADIAN', 'KOMODITAS', 'DESKRIPSI', 'DAMPAK_HARGA', 'JUMLAH_GAMBAR']
    ];

    events.forEach(e => {
        data.push([
            e.tanggal, e.jenis, e.komoditas, e.deskripsi, e.dampak, e.gambar.length
        ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Kejadian Khusus');

    XLSX.writeFile(wb, `Kejadian_Pasar_Kranggan_${new Date().toISOString().split('T')[0]}.xlsx`);
    showNotification('Data kejadian berhasil diunduh!', 'success');
}

function exportComparisonExcel() {
    if (typeof XLSX === 'undefined') {
        showNotification('Library Excel belum siap', 'error');
        return;
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: Perbandingan Harga
    const comparisonData = [
        ['TANGGAL', 'KOMODITAS', 'KUALITAS', 'PEDAGANG', 'HARGA_KEMARIN', 'HARGA_HARI_INI', 'STATUS', 'SELISIH']
    ];

    savedData.filter(d => d.hargaLama).forEach(d => {
        const selisih = d.harga - d.hargaLama;
        const status = selisih > 0 ? 'NAIK' : selisih < 0 ? 'TURUN' : 'TETAP';
        comparisonData.push([
            d.tanggal, d.komoditas, d.kualitas, d.pedagang,
            d.hargaLama, d.harga, status, selisih
        ]);
    });

    const ws1 = XLSX.utils.aoa_to_sheet(comparisonData);
    XLSX.utils.book_append_sheet(wb, ws1, 'Perbandingan Harga');

    // Sheet 2: Ringkasan Perubahan
    const summary = {};
    savedData.forEach(d => {
        if (d.hargaLama) {
            const key = d.komoditas;
            if (!summary[key]) summary[key] = { naik: 0, turun: 0, tetap: 0 };
            const selisih = d.harga - d.hargaLama;
            if (selisih > 0) summary[key].naik++;
            else if (selisih < 0) summary[key].turun++;
            else summary[key].tetap++;
        }
    });

    const summaryData = [['KOMODITAS', 'JUMLAH_NAIK', 'JUMLAH_TURUN', 'JUMLAH_TETAP']];
    Object.entries(summary).forEach(([kom, stat]) => {
        summaryData.push([kom, stat.naik, stat.turun, stat.tetap]);
    });

    const ws2 = XLSX.utils.aoa_to_sheet(summaryData);
    XLSX.utils.book_append_sheet(wb, ws2, 'Ringkasan Perubahan');

    XLSX.writeFile(wb, `Analisis_Perubahan_Harga_${new Date().toISOString().split('T')[0]}.xlsx`);
    showNotification('File perbandingan berhasil diunduh!', 'success');
}

// Utility
function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    const bgColor = type === 'success' ? 'var(--success)' :
        type === 'warning' ? 'var(--warning)' :
            type === 'info' ? 'var(--info)' : 'var(--danger)';

    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${bgColor};
        color: white;
        padding: 1rem 1.5rem;
        border-radius: 12px;
        box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
        z-index: 1000;
        animation: slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        font-weight: 600;
    `;

    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.transition = 'all 0.3s ease';
        notification.style.transform = 'translateX(100%)';
        notification.style.opacity = '0';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

function loadData() {
    const hari = document.getElementById('hari').value;
    const bulan = document.getElementById('bulan').value;
    showNotification(`Memuat data untuk tanggal ${hari}/${bulan}...`, 'info');
    // In a real app this might fetch from server, here we rely on localStorage
    generateCards();
}

function clearAll() {
    if (confirm('Yakin ingin menghapus SEMUA data yang tersimpan?')) {
        localStorage.removeItem('pasarData');
        localStorage.removeItem('pasarEvents');
        savedData = [];
        events = [];
        currentPrices = {};
        previousPrices = {};
        priceChanges = {};
        loadPreviousPrices();
        renderRiwayat();
        renderEvents();
        updateSummary();
        showNotification('Semua data dibersihkan!', 'warning');
    }
}

// Global exposure
window.loadPreviousPrices = loadPreviousPrices;
window.saveAllPrices = saveAllPrices;
window.handleImages = handleImages;
window.removeImage = removeImage;
window.saveEvent = saveEvent;
window.deleteEvent = deleteEvent;
window.deleteData = deleteData;
window.exportToExcel = exportToExcel;
window.exportEventsToExcel = exportEventsToExcel;
window.exportComparisonExcel = exportComparisonExcel;
window.clearAll = clearAll;
window.showTab = showTab;
window.filterCards = filterCards;
window.handlePriceChange = handlePriceChange;
window.showOnlyChanged = showOnlyChanged;
window.showAll = showAll;
window.copyAllFromYesterday = copyAllFromYesterday;
