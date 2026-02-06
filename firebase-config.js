// Konfigurasi Firebase - GANTI DENGAN KONFIGURASI ASLI ANDA
// Anda bisa mendapatkan ini dari Konsol Firebase (Project Settings -> General -> Your apps)
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_AUTH_DOMAIN",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_STORAGE_BUCKET",
    messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
    appId: "YOUR_APP_ID"
};

// Inisialisasi Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// Aktifkan persistensi offline
db.enablePersistence()
    .catch((err) => {
        if (err.code == 'failed-precondition') {
            // Beberapa tab terbuka, persistensi hanya bisa diaktifkan di satu tab pada satu waktu.
            console.warn('Persistensi Firebase gagal: Banyak tab terbuka');
        } else if (err.code == 'unimplemented') {
            // Browser saat ini tidak mendukung semua fitur yang diperlukan untuk mengaktifkan persistensi
            console.warn('Persistensi Firebase gagal: Browser tidak didukung');
        }
    });
