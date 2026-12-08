import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import provisionedConfig from '../firebase-applet-config.json';
import {
  AUTHORIZED_ADMIN_NIPS,
  DEFAULT_PEGAWAI_DIRECTORY,
  isAuthorizedCrudAdmin,
  mergeDefaultPegawai,
} from './data/pegawaiDirectory';

/**
 * ============================================================================
 * KONFIGURASI FIREBASE FIRESTORE (MODULAR SDK v10+)
 * ============================================================================
 * Aplikasi secara otomatis membaca konfigurasi dari `firebase-applet-config.json`.
 * Jika Anda ingin memakai project Firebase lain secara manual, ganti nilai pada
 * objek `manualFirebaseConfig` di bawah ini (atau kosongkan untuk Mode Demo).
 */
const manualFirebaseConfig = {
  // apiKey: "MASUKKAN_API_KEY_ANDA",
  // authDomain: "project-anda.firebaseapp.com",
  // projectId: "project-anda",
  // storageBucket: "project-anda.firebasestorage.app",
  // messagingSenderId: "000000000000",
  // appId: "1:000000000000:web:xxxxxxxxxxxx",
  // firestoreDatabaseId: "(default)",
};

const activeConfig =
  manualFirebaseConfig && manualFirebaseConfig.apiKey
    ? manualFirebaseConfig
    : provisionedConfig;

const isPlaceholderValue = (value) => {
  if (!value || typeof value !== 'string') return true;
  const normalized = value.trim().toLowerCase();
  return (
    normalized === '' ||
    normalized.includes('masukkan_') ||
    normalized.includes('your_') ||
    normalized.includes('placeholder') ||
    normalized === 'remixed-project-id'
  );
};

export const isFirebaseConfigured = Boolean(
  activeConfig &&
    !isPlaceholderValue(activeConfig.apiKey) &&
    !isPlaceholderValue(activeConfig.projectId) &&
    !isPlaceholderValue(activeConfig.appId)
);

export const ADMIN_EMAIL = 'wsnu568@gmail.com';

export const UNIT_OPTIONS = [
  'Kesiswaan/SIS',
  'Kurikulum/KUR',
  'Humas/HUM',
  'Sarpras/SAR',
  'Logistik/LOG',
  'Umum/UM',
  'SDM/SDM',
];

export const UNIT_KLASIFIKASI_MAP = {
  'Kesiswaan/SIS': { kodeUnit: 'SIS', klasifikasi: 'KS.00' },
  'Kurikulum/KUR': { kodeUnit: 'KUR', klasifikasi: 'KR.00' },
  'Humas/HUM': { kodeUnit: 'HUM', klasifikasi: 'HM.00' },
  'Sarpras/SAR': { kodeUnit: 'SAR', klasifikasi: 'SR.00' },
  'Logistik/LOG': { kodeUnit: 'LOG', klasifikasi: 'LG.00' },
  'Umum/UM': { kodeUnit: 'UM', klasifikasi: 'UM.00' },
  'SDM/SDM': { kodeUnit: 'SDM', klasifikasi: 'SD.00' },
};

/**
 * Menghasilkan Nomor Surat resmi SMK Telkom Purwokerto secara otomatis
 * Format: SMKTEL.{NO_URUT}/{KODE_UNIT}/DOY/{KLASIFIKASI}/{BULAN}/{TAHUN}
 */
export function generateAutoNomorSurat(noUrut, unitPengirim, tglSurat) {
  const safeUrut = String(noUrut || '001').trim() || '001';
  const unitMeta = UNIT_KLASIFIKASI_MAP[unitPengirim] || {
    kodeUnit: (unitPengirim || 'UM').split('/')[1] || 'UM',
    klasifikasi: 'UM.00',
  };

  let month = String(new Date().getMonth() + 1).padStart(2, '0');
  let year = String(new Date().getFullYear());
  if (tglSurat && /^\d{4}-\d{2}-\d{2}$/.test(tglSurat)) {
    const [y, m] = tglSurat.split('-');
    year = y;
    month = m;
  }

  return `SMKTEL.${safeUrut}/${unitMeta.kodeUnit}/DOY/${unitMeta.klasifikasi}/${month}/${year}`;
}

/**
 * Menghasilkan Nomor Registrasi Agenda Masuk secara otomatis
 * Format: AM.{NO_URUT}/{KODE_UNIT}/SMKTEL/{BULAN}/{TAHUN}
 */
export function generateAutoNomorSuratMasuk(noUrut, unitPenerima, tglSurat) {
  const safeUrut = String(noUrut || '001').trim() || '001';
  const unitMeta = UNIT_KLASIFIKASI_MAP[unitPenerima] || {
    kodeUnit: (unitPenerima || 'UM').split('/')[1] || 'UM',
  };

  let month = String(new Date().getMonth() + 1).padStart(2, '0');
  let year = String(new Date().getFullYear());
  if (tglSurat && /^\d{4}-\d{2}-\d{2}$/.test(tglSurat)) {
    const [y, m] = tglSurat.split('-');
    year = y;
    month = m;
  }

  return `AM.${safeUrut}/${unitMeta.kodeUnit}/SMKTEL/${month}/${year}`;
}

export const SIFAT_SURAT_OPTIONS = ['Biasa', 'Penting', 'Segera', 'Rahasia'];

export const STATUS_KELUAR_OPTIONS = ['Draft', 'Menunggu TTD', 'Terkirim'];

export const STATUS_MASUK_OPTIONS = [
  'Diterima',
  'Diteruskan ke Kepsek',
  'Didisposisi',
  'Selesai',
];

export const STATUS_DISPOSISI_OPTIONS = ['Menunggu', 'Diproses', 'Selesai'];

export const FASILITAS_OPTIONS = [
  'Lapangan Utama / Olahraga',
  'Aula Serbaguna',
  'Lab Jaringan (Cisco/MikroTik)',
  'Lab Komputer / RPL',
  'Lab Robotik & IoT',
  'Ruang Rapat Pimpinan',
];

export const PIMPINAN_OPTIONS = [
  'Kepala Sekolah',
  'Waka Kurikulum',
  'Waka Kesiswaan',
  'Waka Humas',
  'Waka Sarpras',
  'Kepala Tata Usaha',
];

/**
 * Menghasilkan Nomor Surat Izin Booking Fasilitas secara otomatis
 * Format: IZIN.{NO_URUT}/SAR/SMKTEL/{BULAN}/{TAHUN}
 */
export function generateAutoNomorBooking(noUrut, tglPakai) {
  const safeUrut = String(noUrut || '001').trim() || '001';
  let month = String(new Date().getMonth() + 1).padStart(2, '0');
  let year = String(new Date().getFullYear());
  if (tglPakai && /^\d{4}-\d{2}-\d{2}$/.test(tglPakai)) {
    const [y, m] = tglPakai.split('-');
    year = y;
    month = m;
  }
  return `IZIN.${safeUrut}/SAR/SMKTEL/${month}/${year}`;
}

export const JENIS_LAYANAN_TAMU_OPTIONS = [
  'Pengiriman Surat Dinas',
  'Permohonan Kunjungan / Kerja Sama',
  'Permohonan Peminjaman Fasilitas',
  'Permohonan Informasi / Legalisir',
  'Lainnya',
];

export const STATUS_TIKET_TAMU_OPTIONS = ['Diajukan', 'Diproses', 'Disetujui', 'Ditolak'];

export const ADMIN_ROLE_OPTIONS = ['Super Admin', 'Admin TU', 'Kepala Sekolah', 'Staf Unit'];

/**
 * Menghasilkan Kode Tiket Pelacakan Tamu unik berformat TAMU-YYYYMMDD-XXXXXX
 */
export function generateGuestTicketCode() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TAMU-${yyyy}${mm}${dd}-${suffix}`;
}

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

let app = null;
let db = null;
let auth = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(activeConfig);
    db = activeConfig.firestoreDatabaseId
      ? getFirestore(app, activeConfig.firestoreDatabaseId)
      : getFirestore(app);
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });
  } catch (error) {
    console.error('Gagal menginisialisasi Firebase SDK, beralih ke Mode Demo:', error);
    app = null;
    db = null;
    auth = null;
    googleProvider = null;
  }
}

export { app, db, auth, googleProvider };

/**
 * Validasi konektivitas awal ke Firestore saat aplikasi dimuat.
 */
export async function testConnection() {
  if (!db) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi Firestore offline. Periksa konfigurasi Firebase Anda.');
    }
    return false;
  }
}

if (isFirebaseConfigured && db) {
  testConnection();
}

/**
 * Helper terstruktur untuk menangani dan melaporkan error operasi Firestore.
 */
export function handleFirestoreError(error, operationType, path) {
  const currentUser = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Data awal untuk Mode Demo (localStorage) agar aplikasi siap diuji tanpa error.
 */
export const DEMO_STORAGE_KEYS = {
  SESSION: 'smktelkom_surat_session_v1',
  SURAT_KELUAR: 'smktelkom_surat_keluar_v1',
  SURAT_MASUK: 'smktelkom_surat_masuk_v1',
  DISPOSISI: 'smktelkom_disposisi_v1',
  BOOKING_FASILITAS: 'smktelkom_booking_fasilitas_v1',
  PERMOHONAN_TAMU: 'smktelkom_permohonan_tamu_v1',
  PEGAWAI: 'smktelkom_pegawai_v1',
  DATA_SISWA: 'smktelkom_data_siswa_v1',
  DATA_GURU: 'smktelkom_data_guru_v1',
  SERTIFIKAT_GURU: 'smktelkom_sertifikat_guru_v1',
};

export { AUTHORIZED_ADMIN_NIPS, isAuthorizedCrudAdmin, mergeDefaultPegawai };
export const DEFAULT_DEMO_PEGAWAI = DEFAULT_PEGAWAI_DIRECTORY;

export const INITIAL_DEMO_PERMOHONAN_TAMU = [
  {
    id: 'TAMU-20261207-D4T1',
    kode_tiket: 'TAMU-20261207-D4T1',
    jenis_layanan: 'Permohonan Kunjungan / Kerja Sama',
    nama_pengirim: 'Budi Santoso',
    instansi: 'PT Telkom Akses Witel Purwokerto',
    kontak: '0812-2701-4455',
    unit_tujuan: 'Humas/HUM',
    nomor_surat_tamu: '045/TA-PWT/EXT/XII/2026',
    perihal: 'Permohonan audiensi program kelas industri dan sinkronisasi kurikulum TJKT tahun 2027.',
    fasilitas: null,
    tgl_pemakaian: null,
    jam_mulai: null,
    jam_selesai: null,
    status_tiket: 'Diajukan',
    catatan_admin: null,
    nomor_registrasi: null,
    created_at: '2026-12-07T08:30:00.000Z',
  },
  {
    id: 'TAMU-20261207-F4S2',
    kode_tiket: 'TAMU-20261207-F4S2',
    jenis_layanan: 'Permohonan Peminjaman Fasilitas',
    nama_pengirim: 'Rina Kusuma',
    instansi: 'Forum Komunitas Digital Banyumas',
    kontak: '0856-4782-9910',
    unit_tujuan: 'Sarpras/SAR',
    nomor_surat_tamu: '012/FKDB/UND/XII/2026',
    perihal: 'Pengajuan peminjaman Aula Serbaguna untuk Workshop Keamanan Siber Pelajar Banyumas.',
    fasilitas: 'Aula Serbaguna',
    tgl_pemakaian: '2027-01-15',
    jam_mulai: '08:30',
    jam_selesai: '12:00',
    status_tiket: 'Diproses',
    catatan_admin: 'Berkas permohonan telah diterima Tata Usaha dan sedang diverifikasi jadwal oleh Waka Sarpras.',
    nomor_registrasi: null,
    created_at: '2026-12-07T09:45:00.000Z',
  },
];

export const INITIAL_DEMO_SURAT = [
  {
    id: 'demo-surat-1',
    no_urut: '001',
    tgl_surat: new Date().toISOString().slice(0, 10),
    unit_pengirim: 'Kesiswaan/SIS',
    nomor_surat: 'SMKTEL.001/SIS/DOY/KS.00/01/2026',
    ditujukan_kepada: 'SMP Telkom Purwokerto',
    lampiran: '1 Berkas',
    perihal: 'Dispensasi tugas dan pendampingan lomba LKS Tingkat Kabupaten',
    sifat_surat: 'Penting',
    status_surat: 'Terkirim',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo-surat-2',
    no_urut: '002',
    tgl_surat: new Date().toISOString().slice(0, 10),
    unit_pengirim: 'Humas/HUM',
    nomor_surat: 'SMKTEL.002/HUM/DOY/HM.01/01/2026',
    ditujukan_kepada: 'PT Telkom Akses Witel Purwokerto',
    lampiran: '2 Lembar',
    perihal: 'Permohonan kunjungan industri dan sinkronisasi kurikulum TJKT',
    sifat_surat: 'Segera',
    status_surat: 'Menunggu TTD',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo-surat-3',
    no_urut: '003',
    tgl_surat: '2026-11-18',
    unit_pengirim: 'Kurikulum/KUR',
    nomor_surat: 'SMKTEL.003/KUR/DOY/KR.02/11/2026',
    ditujukan_kepada: 'Orang Tua / Wali Siswa Kelas XII',
    lampiran: '-',
    perihal: 'Pemberitahuan jadwal Uji Kompetensi Keahlian (UKK) Tahun Ajaran 2026/2027',
    sifat_surat: 'Biasa',
    status_surat: 'Terkirim',
    created_by: '123456',
    created_at: '2026-11-18T08:00:00.000Z',
  },
];

export const INITIAL_DEMO_SURAT_MASUK = [
  {
    id: 'demo-masuk-1',
    no_urut: '001',
    tgl_surat: new Date().toISOString().slice(0, 10),
    unit_pengirim: 'Kurikulum/KUR',
    nomor_surat: '421.5/108/DISDIK/2026',
    asal_surat: 'Dinas Pendidikan dan Kebudayaan Provinsi Jawa Tengah',
    lampiran: '1 Berkas',
    perihal: 'Undangan rapat koordinasi persiapan pelaksanaan LKS SMK tingkat provinsi',
    sifat_surat: 'Segera',
    status_surat: 'Didisposisi',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo-masuk-2',
    no_urut: '002',
    tgl_surat: new Date().toISOString().slice(0, 10),
    unit_pengirim: 'Humas/HUM',
    nomor_surat: 'TEL.042/YPT-DIV/XII/2026',
    asal_surat: 'Yayasan Pendidikan Telkom (YPT) Bandung',
    lampiran: '2 Lembar',
    perihal: 'Surat edaran pedoman tata naskah dinas dan kalender akademik Telkom Schools',
    sifat_surat: 'Penting',
    status_surat: 'Didisposisi',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo-masuk-3',
    no_urut: '003',
    tgl_surat: '2026-11-24',
    unit_pengirim: 'Kesiswaan/SIS',
    nomor_surat: '089/TA-PWT/XI/2026',
    asal_surat: 'PT Telkom Akses Witel Purwokerto',
    lampiran: '1 Lampiran',
    perihal: 'Konfirmasi penerimaan peserta Praktik Kerja Lapangan (PKL) program TJKT & PPLG',
    sifat_surat: 'Biasa',
    status_surat: 'Selesai',
    created_by: '123456',
    created_at: '2026-11-24T08:00:00.000Z',
  },
  {
    id: 'demo-masuk-4',
    no_urut: '004',
    tgl_surat: new Date().toISOString().slice(0, 10),
    unit_pengirim: 'Humas/HUM',
    nomor_surat: '052/DISKOMINFO-BMS/XII/2026',
    asal_surat: 'Dinas Komunikasi dan Informatika Kabupaten Banyumas',
    lampiran: '1 Berkas Proposal',
    perihal: 'Undangan kolaborasi program Smart School dan pendampingan keamanan siber pelajar Banyumas',
    sifat_surat: 'Segera',
    status_surat: 'Diteruskan ke Kepsek',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
];

export const INITIAL_DEMO_DISPOSISI = [
  {
    id: 'demo-disp-1',
    surat_masuk_id: 'demo-masuk-1',
    nomor_surat: '421.5/108/DISDIK/2026',
    asal_surat: 'Dinas Pendidikan dan Kebudayaan Provinsi Jawa Tengah',
    perihal: 'Undangan rapat koordinasi persiapan pelaksanaan LKS SMK tingkat provinsi',
    dari_pimpinan: 'Kepala Sekolah',
    tujuan_unit: 'Kurikulum/KUR',
    instruksi: 'Hadiri rapat koordinasi dan siapkan daftar peserta LKS dari jurusan PPLG & TJKT.',
    sifat_disposisi: 'Segera',
    tenggat_waktu: '2026-12-12',
    status_disposisi: 'Diproses',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo-disp-2',
    surat_masuk_id: 'demo-masuk-2',
    nomor_surat: 'TEL.042/YPT-DIV/XII/2026',
    asal_surat: 'Yayasan Pendidikan Telkom (YPT) Bandung',
    perihal: 'Surat edaran pedoman tata naskah dinas dan kalender akademik Telkom Schools',
    dari_pimpinan: 'Kepala Tata Usaha',
    tujuan_unit: 'Humas/HUM',
    instruksi: 'Sosialisasikan format tata naskah dinas terbaru ke seluruh koordinator unit.',
    sifat_disposisi: 'Penting',
    tenggat_waktu: '2026-12-15',
    status_disposisi: 'Menunggu',
    created_by: '123456',
    created_at: new Date().toISOString(),
  },
];

export const INITIAL_DEMO_BOOKING = [
  {
    id: 'demo-booking-1',
    no_urut: '001',
    nomor_surat: 'IZIN.001/SAR/SMKTEL/01/2027',
    fasilitas: 'Lapangan Utama / Olahraga',
    tgl_pengajuan: new Date().toISOString().slice(0, 10),
    tgl_pemakaian: '2027-01-08',
    jam_mulai: '08:00',
    jam_selesai: '11:00',
    pemohon: 'OSIS SMK Telkom Purwokerto',
    unit_pj: 'Kesiswaan/SIS',
    keperluan: 'Turnamen Futsal Antar Kelas & Pembukaan Classmeeting Semester Genap',
    status_booking: 'Disetujui',
    created_by: '123456',
    created_at: '2026-12-07T08:00:00.000Z',
  },
  {
    id: 'demo-booking-2',
    no_urut: '002',
    nomor_surat: 'IZIN.002/SAR/SMKTEL/01/2027',
    fasilitas: 'Lapangan Utama / Olahraga',
    tgl_pengajuan: new Date().toISOString().slice(0, 10),
    tgl_pemakaian: '2027-01-08',
    jam_mulai: '09:00',
    jam_selesai: '12:00',
    pemohon: 'Ekstrakurikuler Basket Stematel',
    unit_pj: 'Kesiswaan/SIS',
    keperluan: 'Latihan gabungan persiapan kejuaraan tingkat Kabupaten Banyumas',
    status_booking: 'Daftar Tunggu',
    created_by: '123456',
    created_at: '2026-12-07T09:15:00.000Z',
  },
  {
    id: 'demo-booking-3',
    no_urut: '003',
    nomor_surat: 'IZIN.003/SAR/SMKTEL/01/2027',
    fasilitas: 'Aula Serbaguna',
    tgl_pengajuan: new Date().toISOString().slice(0, 10),
    tgl_pemakaian: '2027-01-12',
    jam_mulai: '13:00',
    jam_selesai: '16:00',
    pemohon: 'Tim Humas & Kemitraan Industri',
    unit_pj: 'Humas/HUM',
    keperluan: 'Seminar Karier Digital & Penandatanganan MoU Mitra Industri',
    status_booking: 'Disetujui',
    created_by: '123456',
    created_at: '2026-12-07T10:00:00.000Z',
  },
];

export async function sha256Hex(text) {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return text;
}
