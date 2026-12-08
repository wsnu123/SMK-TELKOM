import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Archive,
  ArrowRight,
  Award,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  Cloud,
  Copy,
  Eye,
  FileCheck2,
  FilePlus2,
  Folder,
  GraduationCap,
  Home,
  Inbox,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  MessageSquareText,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  SendHorizontal,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ADMIN_EMAIL,
  db,
  DEFAULT_DEMO_PEGAWAI,
  DEMO_STORAGE_KEYS,
  generateAutoNomorBooking,
  generateAutoNomorSurat,
  generateAutoNomorSuratMasuk,
  generateGuestTicketCode,
  handleFirestoreError,
  INITIAL_DEMO_BOOKING,
  INITIAL_DEMO_DISPOSISI,
  INITIAL_DEMO_PERMOHONAN_TAMU,
  INITIAL_DEMO_SURAT,
  INITIAL_DEMO_SURAT_MASUK,
  isAuthorizedCrudAdmin,
  mergeDefaultPegawai,
  OperationType,
  sha256Hex,
  SIFAT_SURAT_OPTIONS,
  STATUS_KELUAR_OPTIONS,
  STATUS_MASUK_OPTIONS,
  UNIT_OPTIONS,
} from '../firebase';
import SuratModal from '../components/SuratModal';
import AttachmentPreviewModal from '../components/AttachmentPreviewModal';
import ChangePasswordModal from '../components/ChangePasswordModal';
import BookingFasilitasView, { timesOverlap } from '../components/BookingFasilitasView';
import DisposisiView, { getSifatBadgeClass } from '../components/DisposisiView';
import PermohonanTamuAdminView from '../components/PermohonanTamuAdminView';
import KelolaAdminView from '../components/KelolaAdminView';
import KepalaSekolahDeskView from '../components/KepalaSekolahDeskView';
import StafUnitInboxView from '../components/StafUnitInboxView';
import DataSiswaView from '../components/DataSiswaView';
import DataGuruView from '../components/DataGuruView';
import PengajuanSuratGuruView from '../components/PengajuanSuratGuruView';
import SertifikatGuruTpaView from '../components/SertifikatGuruTpaView';
import { INITIAL_DATA_SISWA } from '../data/dataSiswaSeed';
import { INITIAL_DATA_GURU } from '../data/dataGuruSeed';
import { INITIAL_SERTIFIKAT_GURU } from '../data/sertifikatGuruSeed';

function readDemoList(storageKey, initialFallback) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      localStorage.setItem(storageKey, JSON.stringify(initialFallback));
      return initialFallback;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    let changed = false;
    const normalized = parsed.map((item) => {
      if (item && typeof item.nomor_surat === 'string') {
        const fixed = item.nomor_surat
          .replace(/^SNKTel\./i, 'SMKTEL.')
          .replace(/\/SMKTel\//g, '/SMKTEL/');
        if (fixed !== item.nomor_surat) {
          changed = true;
          return { ...item, nomor_surat: fixed };
        }
      }
      return item;
    });
    if (changed) {
      localStorage.setItem(storageKey, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return initialFallback;
  }
}

function writeDemoList(storageKey, list) {
  localStorage.setItem(storageKey, JSON.stringify(list));
}

function sortSuratList(items) {
  return [...items].sort((a, b) => {
    const dateCompare = String(b.tgl_surat || '').localeCompare(String(a.tgl_surat || ''));
    if (dateCompare !== 0) return dateCompare;
    return String(b.no_urut || '').localeCompare(String(a.no_urut || ''), undefined, {
      numeric: true,
    });
  });
}

function getCreatedMillis(item) {
  if (!item?.created_at) return 0;
  if (typeof item.created_at === 'string') return new Date(item.created_at).getTime() || 0;
  if (typeof item.created_at?.toMillis === 'function') return item.created_at.toMillis();
  if (typeof item.created_at?.seconds === 'number') return item.created_at.seconds * 1000;
  return 0;
}

function sortBookingList(items) {
  return [...items].sort((a, b) => {
    const dateCompare = String(a.tgl_pemakaian || '').localeCompare(String(b.tgl_pemakaian || ''));
    if (dateCompare !== 0) return dateCompare;
    const timeCompare = String(a.jam_mulai || '').localeCompare(String(b.jam_mulai || ''));
    if (timeCompare !== 0) return timeCompare;
    return getCreatedMillis(a) - getCreatedMillis(b);
  });
}

function sortDisposisiList(items) {
  const rank = { Menunggu: 0, Diproses: 1, Selesai: 2 };
  return [...items].sort((a, b) => {
    const statusDiff = (rank[a.status_disposisi] ?? 1) - (rank[b.status_disposisi] ?? 1);
    if (statusDiff !== 0) return statusDiff;
    return String(a.tenggat_waktu || '').localeCompare(String(b.tenggat_waktu || ''));
  });
}

function getStatusSuratBadgeClass(status) {
  switch (status) {
    case 'Terkirim':
    case 'Selesai':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100';
    case 'Diteruskan ke Kepsek':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100';
    case 'Menunggu TTD':
    case 'Didisposisi':
      return 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100';
    default:
      return 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200/80';
  }
}

function findWaitingListPromotionCandidate(remainingList, freedBooking) {
  if (!freedBooking || freedBooking.status_booking !== 'Disetujui') return null;

  const activeApprovedSameSlot = remainingList.filter(
    (b) =>
      b.status_booking === 'Disetujui' &&
      b.fasilitas === freedBooking.fasilitas &&
      b.tgl_pemakaian === freedBooking.tgl_pemakaian
  );

  const waitingCandidates = remainingList
    .filter(
      (b) =>
        b.status_booking === 'Daftar Tunggu' &&
        b.fasilitas === freedBooking.fasilitas &&
        b.tgl_pemakaian === freedBooking.tgl_pemakaian
    )
    .sort((a, b) => getCreatedMillis(a) - getCreatedMillis(b));

  for (const candidate of waitingCandidates) {
    const stillBlocked = activeApprovedSameSlot.some((ap) =>
      timesOverlap(candidate.jam_mulai, candidate.jam_selesai, ap.jam_mulai, ap.jam_selesai)
    );
    if (!stillBlocked) {
      return candidate;
    }
  }
  return null;
}

function getNextNoUrut(items) {
  let maxNum = 0;
  items.forEach((item) => {
    const numeric = parseInt(String(item.no_urut || '').replace(/\D/g, ''), 10);
    if (!Number.isNaN(numeric) && numeric > maxNum) {
      maxNum = numeric;
    }
  });
  return String(maxNum + 1).padStart(3, '0');
}

function formatTanggalIndo(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [year, month, day] = isoDate.split('-');
  const bulan = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const monthLabel = bulan[Number(month) - 1] || month;
  return `${day} ${monthLabel} ${year}`;
}

function getUserInitials(name) {
  if (!name) return 'TU';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function Dashboard({ onGoToLobby, onGoToPublic }) {
  const {
    user,
    isDemoMode,
    isFirebaseConfigured,
    demoBadgeLabel,
    loginWithGoogle,
    changePassword,
    logout,
  } = useAuth();

  const isKepsek = user?.role === 'Kepala Sekolah';
  const isStafUnit = user?.role === 'Staf Unit';
  const isAdminTU = !isKepsek && !isStafUnit;
  const canManageCrud = !isKepsek && !isStafUnit && isAuthorizedCrudAdmin(user);
  const canManageAdmin = canManageCrud;
  const defaultHomeView = isKepsek
    ? 'meja-kepsek'
    : isStafUnit
    ? 'pengajuan-surat'
    : 'dashboard';

  // 'dashboard' | 'meja-kepsek' | 'pengajuan-surat' | 'sertifikat-guru-tpa' | 'disposisi-unit' | 'agenda-masuk' | 'agenda-keluar' | 'disposisi' | 'booking-fasilitas' | 'permohonan-tamu' | 'data-siswa' | 'data-guru' | 'kelola-admin'
  const [activeView, setActiveView] = useState(defaultHomeView);
  const [dashboardBookTab, setDashboardBookTab] = useState('keluar'); // 'keluar' | 'masuk'
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  useEffect(() => {
    setActiveView(defaultHomeView);
  }, [defaultHomeView, user?.nip]);

  // Data Agenda Keluar, Agenda Masuk, Disposisi, Booking Fasilitas, Layanan Tamu & Kelola Admin
  const [suratKeluarList, setSuratKeluarList] = useState([]);
  const [suratMasukList, setSuratMasukList] = useState([]);
  const [disposisiList, setDisposisiList] = useState([]);
  const [bookingList, setBookingList] = useState([]);
  const [guestTickets, setGuestTickets] = useState([]);
  const [adminList, setAdminList] = useState([]);
  const [dataSiswaList, setDataSiswaList] = useState(() =>
    readDemoList(DEMO_STORAGE_KEYS.DATA_SISWA, INITIAL_DATA_SISWA)
  );
  const [dataGuruList, setDataGuruList] = useState(() =>
    readDemoList(DEMO_STORAGE_KEYS.DATA_GURU, INITIAL_DATA_GURU)
  );
  const [sertifikatList, setSertifikatList] = useState(() =>
    readDemoList(DEMO_STORAGE_KEYS.SERTIFIKAT_GURU, INITIAL_SERTIFIKAT_GURU)
  );
  const [loading, setLoading] = useState(true);

  // Pencarian & Filter
  const [dashboardCategorySearch, setDashboardCategorySearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [sifatFilter, setSifatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [copiedId, setCopiedId] = useState(null);

  // Pratinjau lampiran scan & prefill disposisi
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [disposisiPrefill, setDisposisiPrefill] = useState(null);

  // Modal tambah/edit
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('keluar');
  const [editingSurat, setEditingSurat] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modal konfirmasi hapus
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Toast notifikasi
  const [toast, setToast] = useState(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Memuat seluruh data persuratan, disposisi, dan booking fasilitas
  const fetchAllAgendas = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode || !db) {
        const localKeluar = readDemoList(DEMO_STORAGE_KEYS.SURAT_KELUAR, INITIAL_DEMO_SURAT);
        const localMasuk = readDemoList(
          DEMO_STORAGE_KEYS.SURAT_MASUK,
          INITIAL_DEMO_SURAT_MASUK
        );
        const localDisposisi = readDemoList(
          DEMO_STORAGE_KEYS.DISPOSISI,
          INITIAL_DEMO_DISPOSISI
        );
        const localBooking = readDemoList(
          DEMO_STORAGE_KEYS.BOOKING_FASILITAS,
          INITIAL_DEMO_BOOKING
        );
        const localTamu = readDemoList(
          DEMO_STORAGE_KEYS.PERMOHONAN_TAMU,
          INITIAL_DEMO_PERMOHONAN_TAMU
        );
        const rawPegawai = readDemoList(DEMO_STORAGE_KEYS.PEGAWAI, DEFAULT_DEMO_PEGAWAI);
        const { list: localPegawai, changed: pegawaiChanged } = mergeDefaultPegawai(rawPegawai);
        if (pegawaiChanged) {
          writeDemoList(DEMO_STORAGE_KEYS.PEGAWAI, localPegawai);
        }
        setSuratKeluarList(sortSuratList(localKeluar));
        setSuratMasukList(sortSuratList(localMasuk));
        setDisposisiList(sortDisposisiList(localDisposisi));
        setBookingList(sortBookingList(localBooking));
        setGuestTickets(
          [...localTamu].sort((a, b) => getCreatedMillis(b) - getCreatedMillis(a))
        );
        setAdminList(localPegawai);
        return;
      }

      const fetchCol = async (colName, sorter) => {
        try {
          const baseRef = collection(db, colName);
          const q = user?.isAdmin
            ? query(baseRef, limit(100))
            : query(baseRef, where('ownerUid', '==', user.uid), limit(100));
          const snapshot = await getDocs(q);
          return sorter(
            snapshot.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            }))
          );
        } catch (firestoreError) {
          handleFirestoreError(firestoreError, OperationType.LIST, colName);
          return [];
        }
      };

      const fetchAdminOnlyCol = async (colName) => {
        if (!user?.isAdmin) return [];
        try {
          const snapshot = await getDocs(query(collection(db, colName), limit(100)));
          return snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          }));
        } catch (err) {
          console.warn(`Gagal memuat koleksi ${colName}:`, err);
          return [];
        }
      };

      const [keluarRows, masukRows, disposisiRows, bookingRows, tamuRows, cloudAdminRows] =
        await Promise.all([
          fetchCol('surat_keluar', sortSuratList),
          fetchCol('surat_masuk', sortSuratList),
          fetchCol('disposisi', sortDisposisiList),
          fetchCol('booking_fasilitas', sortBookingList),
          fetchAdminOnlyCol('permohonan_tamu'),
          fetchAdminOnlyCol('admins'),
        ]);
      setSuratKeluarList(keluarRows);
      setSuratMasukList(masukRows);
      setDisposisiList(disposisiRows);
      setBookingList(bookingRows);
      setGuestTickets(
        [...tamuRows].sort((a, b) => getCreatedMillis(b) - getCreatedMillis(a))
      );

      // Pastikan akun Super Admin utama selalu terlihat di daftar Kelola Admin
      const hasPrimary = cloudAdminRows.some(
        (a) => String(a.email || a.id || '').toLowerCase() === ADMIN_EMAIL
      );
      const normalizedAdmins = hasPrimary
        ? cloudAdminRows
        : [
            {
              id: ADMIN_EMAIL,
              email: ADMIN_EMAIL,
              nip: '123456',
              nama: 'Super Admin Tata Usaha',
              unit: 'Umum/UM',
              role: 'Super Admin',
              aktif: true,
            },
            ...cloudAdminRows,
          ];
      setAdminList(normalizedAdmins);
    } catch (error) {
      console.error('Gagal mengambil data persuratan:', error);
      showToast('error', 'Gagal memuat data agenda persuratan. Silakan coba muat ulang.');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, user?.isAdmin, user?.uid, showToast]);

  useEffect(() => {
    fetchAllAgendas();
  }, [fetchAllAgendas]);

  // Nomor urut otomatis masing-masing buku agenda
  const suggestedNoUrutKeluar = useMemo(
    () => getNextNoUrut(suratKeluarList),
    [suratKeluarList]
  );
  const suggestedNoUrutMasuk = useMemo(
    () => getNextNoUrut(suratMasukList),
    [suratMasukList]
  );

  // Pratinjau nomor surat otomatis berikutnya
  const nextAutoNomorKeluar = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const previewUnit = unitFilter !== 'ALL' ? unitFilter : UNIT_OPTIONS[0];
    return generateAutoNomorSurat(suggestedNoUrutKeluar, previewUnit, today);
  }, [suggestedNoUrutKeluar, unitFilter]);

  const nextAutoNomorMasuk = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const previewUnit = unitFilter !== 'ALL' ? unitFilter : UNIT_OPTIONS[0];
    return generateAutoNomorSuratMasuk(suggestedNoUrutMasuk, previewUnit, today);
  }, [suggestedNoUrutMasuk, unitFilter]);

  // Statistik global & distribusi unit untuk Agenda Keluar DAN Agenda Masuk
  const stats = useMemo(() => {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthNames = [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ];

    const keluarBulanIni = suratKeluarList.filter((item) =>
      String(item.tgl_surat || '').startsWith(yearMonth)
    ).length;
    const masukBulanIni = suratMasukList.filter((item) =>
      String(item.tgl_surat || '').startsWith(yearMonth)
    ).length;

    const keluarUnitCounts = {};
    const masukUnitCounts = {};
    UNIT_OPTIONS.forEach((u) => {
      keluarUnitCounts[u] = 0;
      masukUnitCounts[u] = 0;
    });
    suratKeluarList.forEach((item) => {
      if (item.unit_pengirim && keluarUnitCounts[item.unit_pengirim] !== undefined) {
        keluarUnitCounts[item.unit_pengirim] += 1;
      }
    });
    suratMasukList.forEach((item) => {
      if (item.unit_pengirim && masukUnitCounts[item.unit_pengirim] !== undefined) {
        masukUnitCounts[item.unit_pengirim] += 1;
      }
    });

    return {
      totalKeluar: suratKeluarList.length,
      totalMasuk: suratMasukList.length,
      totalSemua: suratKeluarList.length + suratMasukList.length,
      keluarBulanIni,
      masukBulanIni,
      totalBulanIni: keluarBulanIni + masukBulanIni,
      currentMonthLabel: `${monthNames[now.getMonth()]} ${now.getFullYear()}`,
      keluarUnitCounts,
      masukUnitCounts,
    };
  }, [suratKeluarList, suratMasukList]);

  // Daftar kategori folder unit pada Dashboard (mengikuti tab Agenda Keluar / Agenda Masuk)
  const dashboardUnitFolders = useMemo(() => {
    const isTabMasuk = dashboardBookTab === 'masuk';
    const countsMap = isTabMasuk ? stats.masukUnitCounts : stats.keluarUnitCounts;
    const totalCount = isTabMasuk ? stats.totalMasuk : stats.totalKeluar;

    const allItems = [
      {
        id: 'ALL',
        name: 'Semua Unit',
        code: 'ALL',
        count: totalCount,
        highlighted: true,
      },
      ...UNIT_OPTIONS.map((unit) => {
        const [name, code] = unit.split('/');
        return {
          id: unit,
          name,
          code,
          count: countsMap[unit] || 0,
          highlighted: false,
        };
      }),
    ];

    const q = dashboardCategorySearch.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (folder) =>
        folder.name.toLowerCase().includes(q) || folder.code.toLowerCase().includes(q)
    );
  }, [
    dashboardBookTab,
    stats.totalKeluar,
    stats.totalMasuk,
    stats.keluarUnitCounts,
    stats.masukUnitCounts,
    dashboardCategorySearch,
  ]);

  const isMasukView = activeView === 'agenda-masuk';
  const activeBookList = isMasukView ? suratMasukList : suratKeluarList;
  const activeStatusOptions = isMasukView ? STATUS_MASUK_OPTIONS : STATUS_KELUAR_OPTIONS;

  const filteredActiveList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeBookList.filter((item) => {
      const matchesUnit = unitFilter === 'ALL' || item.unit_pengirim === unitFilter;
      if (!matchesUnit) return false;
      const itemSifat = item.sifat_surat || 'Biasa';
      const matchesSifat = sifatFilter === 'ALL' || itemSifat === sifatFilter;
      if (!matchesSifat) return false;
      const itemStatus = item.status_surat || (isMasukView ? 'Diterima' : 'Draft');
      const matchesStatus = statusFilter === 'ALL' || itemStatus === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      const pihakText = isMasukView ? item.asal_surat : item.ditujukan_kepada;
      return (
        String(item.nomor_surat || '').toLowerCase().includes(q) ||
        String(item.perihal || '').toLowerCase().includes(q) ||
        String(pihakText || '').toLowerCase().includes(q) ||
        String(item.no_urut || '').toLowerCase().includes(q)
      );
    });
  }, [activeBookList, searchQuery, unitFilter, sifatFilter, statusFilter, isMasukView]);

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    unitFilter !== 'ALL' ||
    sifatFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  // Navigasi terstruktur
  const handleNavigate = (view, nextUnit = 'ALL') => {
    if (view === 'kelola-admin' && !canManageAdmin) {
      showToast(
        'error',
        'Akses Kelola Admin terbatas untuk Super Admin resmi (Bu Sutri, Bu Annisa Rosita, Bu Yuli Opiasari, Bu Sri Mulani).'
      );
      return;
    }
    setActiveView(view);
    setSearchQuery('');
    setUnitFilter(nextUnit);
    setSifatFilter('ALL');
    setStatusFilter('ALL');
    setMobileNavOpen(false);
  };

  const handleOpenBookUnit = (bookView, unit) => {
    setActiveView(bookView);
    setUnitFilter(unit);
    setSearchQuery('');
    setSifatFilter('ALL');
    setStatusFilter('ALL');
    setMobileNavOpen(false);
  };

  const handleOpenAdd = (mode) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat menambah data agenda.');
      return;
    }
    setModalMode(mode);
    setEditingSurat(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (mode, surat) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat mengubah data agenda.');
      return;
    }
    setModalMode(mode);
    setEditingSurat(surat);
    setModalOpen(true);
  };

  const handleSelfChangePassword = async (currentPw, newPw) => {
    const res = await changePassword(currentPw, newPw);
    if (res?.success) {
      if (Array.isArray(res.updatedList)) {
        setAdminList(res.updatedList);
      }
      showToast('success', res.message || 'Password akun berhasil diperbarui.');
    }
    return res;
  };

  const handleCopyNomor = async (surat) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(surat.nomor_surat);
      }
      setCopiedId(surat.id);
      showToast('success', `Nomor surat ${surat.nomor_surat} disalin.`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === surat.id ? null : prev));
      }, 1800);
    } catch {
      showToast('error', 'Gagal menyalin nomor surat.');
    }
  };

  const handleSaveSurat = async (payload) => {
    setIsSubmitting(true);
    const isMasuk = modalMode === 'masuk';
    const colName = isMasuk ? 'surat_masuk' : 'surat_keluar';
    const storageKey = isMasuk
      ? DEMO_STORAGE_KEYS.SURAT_MASUK
      : DEMO_STORAGE_KEYS.SURAT_KELUAR;
    const currentList = isMasuk ? suratMasukList : suratKeluarList;
    const setList = isMasuk ? setSuratMasukList : setSuratKeluarList;
    const labelBuku = isMasuk ? 'agenda masuk' : 'agenda keluar';

    try {
      if (isDemoMode || !db) {
        if (editingSurat) {
          const updated = currentList.map((item) =>
            item.id === editingSurat.id
              ? { ...item, ...payload, updated_at: new Date().toISOString() }
              : item
          );
          writeDemoList(storageKey, updated);
          setList(sortSuratList(updated));
          showToast('success', `Data ${labelBuku} berhasil diperbarui.`);
        } else {
          const newEntry = {
            id: `demo-${modalMode}-${Date.now()}`,
            ...payload,
            created_by: user?.nip || '123456',
            created_at: new Date().toISOString(),
          };
          const nextList = [newEntry, ...currentList];
          writeDemoList(storageKey, nextList);
          setList(sortSuratList(nextList));
          setActiveView(isMasuk ? 'agenda-masuk' : 'agenda-keluar');
          showToast(
            'success',
            `${isMasuk ? 'Agenda masuk' : 'Agenda keluar'} ${payload.nomor_surat} berhasil dicatat.`
          );
        }
        setModalOpen(false);
        setEditingSurat(null);
        return;
      }

      if (editingSurat) {
        const docPath = `${colName}/${editingSurat.id}`;
        try {
          await updateDoc(doc(db, colName, editingSurat.id), {
            ...payload,
            updated_at: serverTimestamp(),
          });
        } catch (firestoreError) {
          handleFirestoreError(firestoreError, OperationType.UPDATE, docPath);
        }
        await fetchAllAgendas();
        showToast('success', `Perubahan ${labelBuku} tersimpan di Firestore.`);
      } else {
        try {
          await addDoc(collection(db, colName), {
            ...payload,
            created_by: user?.nip || '123456',
            ownerUid: user.uid,
            created_at: serverTimestamp(),
          });
        } catch (firestoreError) {
          handleFirestoreError(firestoreError, OperationType.CREATE, colName);
        }
        await fetchAllAgendas();
        setActiveView(isMasuk ? 'agenda-masuk' : 'agenda-keluar');
        showToast('success', `Data ${labelBuku} ${payload.nomor_surat} tersimpan ke Firestore.`);
      }

      setModalOpen(false);
      setEditingSurat(null);
    } catch (error) {
      console.error(`Gagal menyimpan ${labelBuku}:`, error);
      showToast('error', `Gagal menyimpan ${labelBuku}. Pastikan data valid dan koneksi aktif.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);

    const isMasuk = deleteTarget.mode === 'masuk';
    const colName = isMasuk ? 'surat_masuk' : 'surat_keluar';
    const storageKey = isMasuk
      ? DEMO_STORAGE_KEYS.SURAT_MASUK
      : DEMO_STORAGE_KEYS.SURAT_KELUAR;
    const currentList = isMasuk ? suratMasukList : suratKeluarList;
    const setList = isMasuk ? setSuratMasukList : setSuratKeluarList;

    try {
      if (isDemoMode || !db) {
        const remaining = currentList.filter((item) => item.id !== deleteTarget.item.id);
        writeDemoList(storageKey, remaining);
        setList(sortSuratList(remaining));
        showToast('success', `Agenda ${deleteTarget.item.nomor_surat} berhasil dihapus.`);
        setDeleteTarget(null);
        return;
      }

      const docPath = `${colName}/${deleteTarget.item.id}`;
      try {
        await deleteDoc(doc(db, colName, deleteTarget.item.id));
      } catch (firestoreError) {
        handleFirestoreError(firestoreError, OperationType.DELETE, docPath);
      }

      setList((prev) => prev.filter((item) => item.id !== deleteTarget.item.id));
      showToast('success', `Agenda ${deleteTarget.item.nomor_surat} dihapus dari Firestore.`);
      setDeleteTarget(null);
    } catch (error) {
      console.error('Gagal menghapus agenda:', error);
      showToast('error', 'Gagal menghapus data agenda.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Ubah status surat cepat 1-klik di tabel Agenda Masuk / Keluar
  const handleQuickCycleStatus = async (mode, surat) => {
    const isMasuk = mode === 'masuk';
    const options = isMasuk ? STATUS_MASUK_OPTIONS : STATUS_KELUAR_OPTIONS;
    const currentStatus = surat.status_surat || options[0];
    const currentIdx = options.indexOf(currentStatus);
    const nextStatus = options[(currentIdx + 1) % options.length];
    const colName = isMasuk ? 'surat_masuk' : 'surat_keluar';
    const storageKey = isMasuk
      ? DEMO_STORAGE_KEYS.SURAT_MASUK
      : DEMO_STORAGE_KEYS.SURAT_KELUAR;
    const currentList = isMasuk ? suratMasukList : suratKeluarList;
    const setList = isMasuk ? setSuratMasukList : setSuratKeluarList;

    try {
      if (isDemoMode || !db) {
        const updated = currentList.map((item) =>
          item.id === surat.id
            ? { ...item, status_surat: nextStatus, updated_at: new Date().toISOString() }
            : item
        );
        writeDemoList(storageKey, updated);
        setList(sortSuratList(updated));
        showToast('success', `Status ${surat.nomor_surat} diubah menjadi "${nextStatus}".`);
        return;
      }

      await updateDoc(doc(db, colName, surat.id), {
        status_surat: nextStatus,
        updated_at: serverTimestamp(),
      });
      setList((prev) =>
        prev.map((item) => (item.id === surat.id ? { ...item, status_surat: nextStatus } : item))
      );
      showToast('success', `Status ${surat.nomor_surat} diperbarui ke "${nextStatus}".`);
    } catch (error) {
      console.error('Gagal memperbarui status surat:', error);
      showToast('error', 'Gagal memperbarui status surat.');
    }
  };

  // Teruskan surat masuk 1-klik dari Admin TU ke Meja Kepala Sekolah
  const handleForwardToKepsek = async (surat) => {
    try {
      if (isDemoMode || !db) {
        const updated = suratMasukList.map((item) =>
          item.id === surat.id
            ? {
                ...item,
                status_surat: 'Diteruskan ke Kepsek',
                updated_at: new Date().toISOString(),
              }
            : item
        );
        writeDemoList(DEMO_STORAGE_KEYS.SURAT_MASUK, updated);
        setSuratMasukList(sortSuratList(updated));
        showToast(
          'success',
          `Surat ${surat.nomor_surat} diteruskan ke Meja Kepala Sekolah.`
        );
        return;
      }

      await updateDoc(doc(db, 'surat_masuk', surat.id), {
        status_surat: 'Diteruskan ke Kepsek',
        updated_at: serverTimestamp(),
      });
      setSuratMasukList((prev) =>
        prev.map((item) =>
          item.id === surat.id ? { ...item, status_surat: 'Diteruskan ke Kepsek' } : item
        )
      );
      showToast(
        'success',
        `Surat ${surat.nomor_surat} diteruskan ke Meja Kepala Sekolah.`
      );
    } catch (error) {
      console.error('Gagal meneruskan surat ke Kepala Sekolah:', error);
      showToast('error', 'Gagal meneruskan surat ke Kepala Sekolah.');
    }
  };

  // Disposisi Eksekutif Multi-Unit dari Meja Kepala Sekolah
  const handleSubmitMultiDisposisi = async (surat, payload) => {
    const units = Array.isArray(payload?.tujuan_units) ? payload.tujuan_units : [];
    if (units.length === 0) return;

    try {
      if (isDemoMode || !db) {
        const nowIso = new Date().toISOString();
        const baseTs = Date.now();
        const newEntries = units.map((unit, idx) => ({
          id: `demo-disp-${baseTs}-${idx}`,
          surat_masuk_id: surat.id || null,
          nomor_surat: surat.nomor_surat,
          asal_surat: surat.asal_surat,
          perihal: surat.perihal,
          dari_pimpinan: payload.dari_pimpinan || 'Kepala Sekolah',
          tujuan_unit: unit,
          instruksi: payload.instruksi,
          sifat_disposisi: payload.sifat_disposisi || 'Penting',
          tenggat_waktu: payload.tenggat_waktu,
          status_disposisi: 'Menunggu',
          created_by: user?.nip || '07790022',
          created_at: nowIso,
        }));

        const nextDisp = sortDisposisiList([...newEntries, ...disposisiList]);
        writeDemoList(DEMO_STORAGE_KEYS.DISPOSISI, nextDisp);
        setDisposisiList(nextDisp);

        const updatedMasuk = suratMasukList.map((sm) =>
          sm.id === surat.id
            ? { ...sm, status_surat: 'Didisposisi', updated_at: nowIso }
            : sm
        );
        writeDemoList(DEMO_STORAGE_KEYS.SURAT_MASUK, updatedMasuk);
        setSuratMasukList(sortSuratList(updatedMasuk));

        showToast(
          'success',
          `Disposisi berhasil dikirim ke ${units.length} unit kerja.`
        );
        return;
      }

      const batch = writeBatch(db);
      units.forEach((unit) => {
        const dispRef = doc(collection(db, 'disposisi'));
        batch.set(dispRef, {
          surat_masuk_id: surat.id || null,
          nomor_surat: surat.nomor_surat,
          asal_surat: surat.asal_surat,
          perihal: surat.perihal,
          dari_pimpinan: payload.dari_pimpinan || 'Kepala Sekolah',
          tujuan_unit: unit,
          instruksi: payload.instruksi,
          sifat_disposisi: payload.sifat_disposisi || 'Penting',
          tenggat_waktu: payload.tenggat_waktu,
          status_disposisi: 'Menunggu',
          created_by: user?.nip || '07790022',
          ownerUid: user.uid,
          created_at: serverTimestamp(),
        });
      });

      if (surat.id) {
        batch.update(doc(db, 'surat_masuk', surat.id), {
          status_surat: 'Didisposisi',
          updated_at: serverTimestamp(),
        });
      }

      await batch.commit();
      await fetchAllAgendas();
      showToast(
        'success',
        `Disposisi berhasil dikirim ke ${units.length} unit kerja.`
      );
    } catch (error) {
      console.error('Gagal mengirim disposisi multi-unit:', error);
      showToast('error', 'Gagal mengirim disposisi ke unit tujuan.');
      throw error;
    }
  };

  // ==================== CRUD DISPOSISI SURAT MASUK ====================
  const handleCreateDisposisi = async (payload) => {
    try {
      const cleanPayload = {
        ...payload,
        surat_masuk_id: payload.surat_masuk_id || null,
      };

      if (isDemoMode || !db) {
        const newEntry = {
          id: `demo-disp-${Date.now()}`,
          ...cleanPayload,
          created_by: user?.nip || '123456',
          created_at: new Date().toISOString(),
        };
        const nextDisp = sortDisposisiList([newEntry, ...disposisiList]);
        writeDemoList(DEMO_STORAGE_KEYS.DISPOSISI, nextDisp);
        setDisposisiList(nextDisp);

        // Otomatis tandai surat masuk terkait sebagai "Didisposisi"
        if (cleanPayload.surat_masuk_id) {
          const updatedMasuk = suratMasukList.map((sm) =>
            sm.id === cleanPayload.surat_masuk_id &&
            (!sm.status_surat ||
              sm.status_surat === 'Diterima' ||
              sm.status_surat === 'Diteruskan ke Kepsek')
              ? { ...sm, status_surat: 'Didisposisi', updated_at: new Date().toISOString() }
              : sm
          );
          writeDemoList(DEMO_STORAGE_KEYS.SURAT_MASUK, updatedMasuk);
          setSuratMasukList(sortSuratList(updatedMasuk));
        }

        showToast('success', `Disposisi untuk ${cleanPayload.tujuan_unit.split('/')[0]} berhasil dibuat.`);
        return;
      }

      await addDoc(collection(db, 'disposisi'), {
        ...cleanPayload,
        created_by: user?.nip || '123456',
        ownerUid: user.uid,
        created_at: serverTimestamp(),
      });

      if (cleanPayload.surat_masuk_id) {
        const linkedSurat = suratMasukList.find((sm) => sm.id === cleanPayload.surat_masuk_id);
        if (
          linkedSurat &&
          (!linkedSurat.status_surat ||
            linkedSurat.status_surat === 'Diterima' ||
            linkedSurat.status_surat === 'Diteruskan ke Kepsek')
        ) {
          try {
            await updateDoc(doc(db, 'surat_masuk', cleanPayload.surat_masuk_id), {
              status_surat: 'Didisposisi',
              updated_at: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Gagal sinkron status surat masuk:', err);
          }
        }
      }

      await fetchAllAgendas();
      showToast('success', `Disposisi surat ${cleanPayload.nomor_surat} tersimpan di Firestore.`);
    } catch (error) {
      console.error('Gagal membuat disposisi:', error);
      showToast('error', 'Gagal menyimpan disposisi surat.');
      throw error;
    }
  };

  const handleUpdateDisposisiStatus = async (item, nextStatus) => {
    try {
      if (isDemoMode || !db) {
        const updated = sortDisposisiList(
          disposisiList.map((d) =>
            d.id === item.id
              ? { ...d, status_disposisi: nextStatus, updated_at: new Date().toISOString() }
              : d
          )
        );
        writeDemoList(DEMO_STORAGE_KEYS.DISPOSISI, updated);
        setDisposisiList(updated);
        showToast('success', `Status disposisi diubah menjadi "${nextStatus}".`);
        return;
      }

      await updateDoc(doc(db, 'disposisi', item.id), {
        status_disposisi: nextStatus,
        updated_at: serverTimestamp(),
      });
      setDisposisiList((prev) =>
        sortDisposisiList(
          prev.map((d) => (d.id === item.id ? { ...d, status_disposisi: nextStatus } : d))
        )
      );
      showToast('success', `Disposisi diperbarui ke "${nextStatus}".`);
    } catch (error) {
      console.error('Gagal memperbarui disposisi:', error);
      showToast('error', 'Gagal memperbarui status disposisi.');
    }
  };

  const handleDeleteDisposisi = async (item) => {
    try {
      if (isDemoMode || !db) {
        const remaining = disposisiList.filter((d) => d.id !== item.id);
        writeDemoList(DEMO_STORAGE_KEYS.DISPOSISI, remaining);
        setDisposisiList(sortDisposisiList(remaining));
        showToast('success', `Disposisi ${item.nomor_surat} berhasil dihapus.`);
        return;
      }

      await deleteDoc(doc(db, 'disposisi', item.id));
      setDisposisiList((prev) => prev.filter((d) => d.id !== item.id));
      showToast('success', `Disposisi ${item.nomor_surat} dihapus dari Firestore.`);
    } catch (error) {
      console.error('Gagal menghapus disposisi:', error);
      showToast('error', 'Gagal menghapus data disposisi.');
    }
  };

  // Sinkronisasi cermin jadwal bebas PII ke koleksi publik `jadwal_publik` saat Admin mengelola booking
  const syncPublicScheduleMirror = useCallback(
    async (bookingId, bookingData) => {
      if (isDemoMode || !db || !user?.isAdmin || !bookingId) return;
      try {
        if (
          bookingData &&
          (bookingData.status_booking === 'Disetujui' ||
            bookingData.status_booking === 'Daftar Tunggu')
        ) {
          await setDoc(doc(db, 'jadwal_publik', bookingId), {
            fasilitas: bookingData.fasilitas,
            tgl_pemakaian: bookingData.tgl_pemakaian,
            jam_mulai: bookingData.jam_mulai,
            jam_selesai: bookingData.jam_selesai,
            kegiatan_singkat: String(bookingData.keperluan || 'Kegiatan Terjadwal').slice(0, 140),
            status_booking: bookingData.status_booking,
            updated_at: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'jadwal_publik', bookingId));
        }
      } catch (err) {
        console.warn('Sinkronisasi jadwal publik dilewati:', err);
      }
    },
    [isDemoMode, user?.isAdmin]
  );

  // ==================== CRUD BOOKING FASILITAS & ANTRIAN OTOMATIS ====================
  const handleCreateBooking = async (payload) => {
    try {
      if (isDemoMode || !db) {
        const newEntry = {
          id: `demo-book-${Date.now()}`,
          ...payload,
          created_by: user?.nip || '123456',
          created_at: new Date().toISOString(),
        };
        const nextList = sortBookingList([newEntry, ...bookingList]);
        writeDemoList(DEMO_STORAGE_KEYS.BOOKING_FASILITAS, nextList);
        setBookingList(nextList);
        showToast(
          'success',
          payload.status_booking === 'Daftar Tunggu'
            ? `Slot sudah dipakai — ${payload.pemohon} masuk Daftar Tunggu otomatis.`
            : `Booking ${payload.fasilitas} (${payload.nomor_surat}) langsung Disetujui.`
        );
        return;
      }

      const createdRef = await addDoc(collection(db, 'booking_fasilitas'), {
        ...payload,
        created_by: user?.nip || '123456',
        ownerUid: user.uid,
        created_at: serverTimestamp(),
      });
      await syncPublicScheduleMirror(createdRef.id, payload);
      await fetchAllAgendas();
      showToast(
        'success',
        payload.status_booking === 'Daftar Tunggu'
          ? `Slot terisi — ${payload.pemohon} dicatat ke Daftar Tunggu.`
          : `Booking ${payload.fasilitas} (${payload.nomor_surat}) Disetujui & tersimpan.`
      );
    } catch (error) {
      console.error('Gagal menyimpan booking fasilitas:', error);
      showToast('error', 'Gagal menyimpan pengajuan booking fasilitas.');
      throw error;
    }
  };

  const handleUpdateBookingStatus = async (item, nextStatus) => {
    try {
      const listAfterStatus = bookingList.map((b) =>
        b.id === item.id
          ? { ...b, status_booking: nextStatus, updated_at: new Date().toISOString() }
          : b
      );
      const promoted =
        nextStatus === 'Dibatalkan'
          ? findWaitingListPromotionCandidate(listAfterStatus, item)
          : null;

      if (isDemoMode || !db) {
        const finalList = sortBookingList(
          listAfterStatus.map((b) =>
            promoted && b.id === promoted.id
              ? { ...b, status_booking: 'Disetujui', updated_at: new Date().toISOString() }
              : b
          )
        );
        writeDemoList(DEMO_STORAGE_KEYS.BOOKING_FASILITAS, finalList);
        setBookingList(finalList);
        if (promoted) {
          showToast(
            'success',
            `Booking dibatalkan. Antrian #1 (${promoted.pemohon}) otomatis naik menjadi Disetujui!`
          );
        } else {
          showToast('success', `Status booking ${item.nomor_surat} diubah menjadi "${nextStatus}".`);
        }
        return;
      }

      await updateDoc(doc(db, 'booking_fasilitas', item.id), {
        status_booking: nextStatus,
        updated_at: serverTimestamp(),
      });
      await syncPublicScheduleMirror(item.id, { ...item, status_booking: nextStatus });

      if (promoted) {
        await updateDoc(doc(db, 'booking_fasilitas', promoted.id), {
          status_booking: 'Disetujui',
          updated_at: serverTimestamp(),
        });
        await syncPublicScheduleMirror(promoted.id, { ...promoted, status_booking: 'Disetujui' });
      }

      await fetchAllAgendas();
      if (promoted) {
        showToast(
          'success',
          `Booking dibatalkan. Antrian #1 (${promoted.pemohon}) otomatis dipromosikan ke Disetujui!`
        );
      } else {
        showToast('success', `Status booking ${item.nomor_surat} diperbarui ke "${nextStatus}".`);
      }
    } catch (error) {
      console.error('Gagal memperbarui status booking:', error);
      showToast('error', 'Gagal memperbarui status booking fasilitas.');
    }
  };

  const handleDeleteBooking = async (item) => {
    try {
      const remaining = bookingList.filter((b) => b.id !== item.id);
      const promoted = findWaitingListPromotionCandidate(remaining, item);

      if (isDemoMode || !db) {
        const finalList = sortBookingList(
          remaining.map((b) =>
            promoted && b.id === promoted.id
              ? { ...b, status_booking: 'Disetujui', updated_at: new Date().toISOString() }
              : b
          )
        );
        writeDemoList(DEMO_STORAGE_KEYS.BOOKING_FASILITAS, finalList);
        setBookingList(finalList);
        if (promoted) {
          showToast(
            'success',
            `Booking dihapus. Antrian #1 (${promoted.pemohon}) otomatis naik menjadi Disetujui!`
          );
        } else {
          showToast('success', `Booking ${item.nomor_surat} berhasil dihapus.`);
        }
        return;
      }

      await deleteDoc(doc(db, 'booking_fasilitas', item.id));
      await syncPublicScheduleMirror(item.id, null);
      if (promoted) {
        await updateDoc(doc(db, 'booking_fasilitas', promoted.id), {
          status_booking: 'Disetujui',
          updated_at: serverTimestamp(),
        });
        await syncPublicScheduleMirror(promoted.id, { ...promoted, status_booking: 'Disetujui' });
      }
      await fetchAllAgendas();
      if (promoted) {
        showToast(
          'success',
          `Booking dihapus. Antrian #1 (${promoted.pemohon}) otomatis naik menjadi Disetujui!`
        );
      } else {
        showToast('success', `Booking ${item.nomor_surat} dihapus dari Firestore.`);
      }
    } catch (error) {
      console.error('Gagal menghapus booking:', error);
      showToast('error', 'Gagal menghapus booking fasilitas.');
    }
  };

  // ==================== LAYANAN TAMU / UMUM (ADMIN INBOX) ====================
  const handleUpdateGuestTicket = async (ticket, updates) => {
    const cleanUpdates = {
      status_tiket: updates.status_tiket,
      catatan_admin: updates.catatan_admin ?? null,
      ...(updates.nomor_registrasi !== undefined
        ? { nomor_registrasi: updates.nomor_registrasi }
        : {}),
    };

    try {
      if (isDemoMode || !db) {
        const updated = guestTickets.map((t) =>
          t.kode_tiket === ticket.kode_tiket
            ? { ...t, ...cleanUpdates, updated_at: new Date().toISOString() }
            : t
        );
        writeDemoList(DEMO_STORAGE_KEYS.PERMOHONAN_TAMU, updated);
        setGuestTickets(updated);
        showToast('success', `Status tiket ${ticket.kode_tiket} diperbarui.`);
        return;
      }

      const batch = writeBatch(db);
      const privateRef = doc(db, 'permohonan_tamu', ticket.kode_tiket);
      const publicRef = doc(db, 'status_tiket_publik', ticket.kode_tiket);
      const cloudPatch = { ...cleanUpdates, updated_at: serverTimestamp() };
      batch.update(privateRef, cloudPatch);
      batch.update(publicRef, cloudPatch);
      await batch.commit();

      setGuestTickets((prev) =>
        prev.map((t) =>
          t.kode_tiket === ticket.kode_tiket ? { ...t, ...cleanUpdates } : t
        )
      );
      showToast('success', `Status tiket ${ticket.kode_tiket} tersinkron ke pelacakan publik.`);
    } catch (error) {
      console.error('Gagal memperbarui tiket tamu:', error);
      showToast('error', 'Gagal memperbarui status tiket tamu.');
    }
  };

  const handleConvertGuestToSuratMasuk = async (ticket) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextUrut = getNextNoUrut(suratMasukList);
    const nomorSurat =
      ticket.nomor_surat_tamu?.trim() ||
      generateAutoNomorSuratMasuk(nextUrut, ticket.unit_tujuan, today);

    const masukPayload = {
      no_urut: nextUrut,
      tgl_surat: today,
      unit_pengirim: ticket.unit_tujuan,
      nomor_surat: nomorSurat,
      asal_surat: `${ticket.instansi} (${ticket.nama_pengirim})`.slice(0, 150),
      lampiran: `Tiket ${ticket.kode_tiket}`,
      perihal: ticket.perihal,
      sifat_surat: 'Biasa',
      status_surat: 'Diterima',
    };

    try {
      if (isDemoMode || !db) {
        const newEntry = {
          id: `demo-masuk-${Date.now()}`,
          ...masukPayload,
          created_by: user?.nip || '123456',
          created_at: new Date().toISOString(),
        };
        const nextMasuk = sortSuratList([newEntry, ...suratMasukList]);
        writeDemoList(DEMO_STORAGE_KEYS.SURAT_MASUK, nextMasuk);
        setSuratMasukList(nextMasuk);
      } else {
        await addDoc(collection(db, 'surat_masuk'), {
          ...masukPayload,
          created_by: user?.nip || '123456',
          ownerUid: user.uid,
          created_at: serverTimestamp(),
        });
      }

      await handleUpdateGuestTicket(ticket, {
        status_tiket: 'Disetujui',
        nomor_registrasi: nomorSurat,
        catatan_admin:
          ticket.catatan_admin ||
          `Permohonan telah diverifikasi dan dicatat resmi ke Buku Agenda Masuk (${nomorSurat}).`,
      });
      if (!isDemoMode && db) {
        await fetchAllAgendas();
      }
      showToast('success', `Tiket ${ticket.kode_tiket} dicatat ke Agenda Masuk (${nomorSurat}).`);
    } catch (error) {
      console.error('Gagal mencatat tiket tamu ke Agenda Masuk:', error);
      showToast('error', 'Gagal memindahkan tiket ke Agenda Masuk.');
    }
  };

  const handleConvertGuestToSuratKeluar = async (ticket) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextUrut = getNextNoUrut(suratKeluarList);
    const nomorSurat = generateAutoNomorSurat(nextUrut, ticket.unit_tujuan, today);

    const keluarPayload = {
      no_urut: nextUrut,
      tgl_surat: today,
      unit_pengirim: ticket.unit_tujuan,
      nomor_surat: nomorSurat,
      ditujukan_kepada: `${ticket.nama_pengirim} (${ticket.instansi})`.slice(0, 150),
      lampiran: `Tiket ${ticket.kode_tiket}`,
      perihal: ticket.perihal,
      sifat_surat: 'Biasa',
      status_surat: 'Menunggu TTD',
      berkas_nama: ticket.berkas_nama || null,
      berkas_tipe: ticket.berkas_tipe || null,
      berkas_url: ticket.berkas_url || null,
    };

    try {
      if (isDemoMode || !db) {
        const newEntry = {
          id: `demo-keluar-${Date.now()}`,
          ...keluarPayload,
          created_by: user?.nip || '123456',
          created_at: new Date().toISOString(),
        };
        const nextKeluar = sortSuratList([newEntry, ...suratKeluarList]);
        writeDemoList(DEMO_STORAGE_KEYS.SURAT_KELUAR, nextKeluar);
        setSuratKeluarList(nextKeluar);
      } else {
        await addDoc(collection(db, 'surat_keluar'), {
          ...keluarPayload,
          created_by: user?.nip || '123456',
          ownerUid: user.uid,
          created_at: serverTimestamp(),
        });
      }

      await handleUpdateGuestTicket(ticket, {
        status_tiket: 'Disetujui',
        nomor_registrasi: nomorSurat,
        catatan_admin:
          ticket.catatan_admin ||
          `Surat keterangan telah diterbitkan ke Agenda Keluar resmi dengan nomor ${nomorSurat}. Silakan ambil di Tata Usaha.`,
      });
      if (!isDemoMode && db) {
        await fetchAllAgendas();
      }
      showToast('success', `Tiket ${ticket.kode_tiket} diterbitkan ke Agenda Keluar (${nomorSurat}).`);
    } catch (error) {
      console.error('Gagal menerbitkan tiket ke Agenda Keluar:', error);
      showToast('error', 'Gagal menerbitkan surat ke Agenda Keluar.');
    }
  };

  const handleConvertGuestToBooking = async (ticket) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextUrut = getNextNoUrut(bookingList);
    const tglPakai = ticket.tgl_pemakaian || today;
    const jamMulai = ticket.jam_mulai || '08:00';
    const jamSelesai = ticket.jam_selesai || '11:00';
    const nomorIzin = generateAutoNomorBooking(nextUrut, tglPakai);

    const hasConflict = bookingList.some(
      (b) =>
        b.status_booking === 'Disetujui' &&
        b.fasilitas === ticket.fasilitas &&
        b.tgl_pemakaian === tglPakai &&
        timesOverlap(jamMulai, jamSelesai, b.jam_mulai, b.jam_selesai)
    );
    const resolvedStatus = hasConflict ? 'Daftar Tunggu' : 'Disetujui';

    const bookingPayload = {
      no_urut: nextUrut,
      nomor_surat: nomorIzin,
      fasilitas: ticket.fasilitas,
      tgl_pengajuan: today,
      tgl_pemakaian: tglPakai,
      jam_mulai: jamMulai,
      jam_selesai: jamSelesai,
      pemohon: `${ticket.instansi} — ${ticket.nama_pengirim}`.slice(0, 150),
      unit_pj: ticket.unit_tujuan || 'Sarpras/SAR',
      keperluan: String(ticket.perihal || '').slice(0, 400),
      status_booking: resolvedStatus,
    };

    try {
      await handleCreateBooking(bookingPayload);
      await handleUpdateGuestTicket(ticket, {
        status_tiket: 'Disetujui',
        nomor_registrasi: nomorIzin,
        catatan_admin:
          ticket.catatan_admin ||
          (resolvedStatus === 'Disetujui'
            ? `Pengajuan peminjaman ${ticket.fasilitas} DISETUJUI dengan nomor izin ${nomorIzin}.`
            : `Slot jadwal sedang terisi; pengajuan Anda masuk Daftar Tunggu resmi (${nomorIzin}).`),
      });
    } catch (error) {
      console.error('Gagal mengonversi tiket ke Booking Fasilitas:', error);
      showToast('error', 'Gagal memindahkan tiket ke Booking Fasilitas.');
    }
  };

  const handleDeleteGuestTicket = async (ticket) => {
    try {
      if (isDemoMode || !db) {
        const remaining = guestTickets.filter((t) => t.kode_tiket !== ticket.kode_tiket);
        writeDemoList(DEMO_STORAGE_KEYS.PERMOHONAN_TAMU, remaining);
        setGuestTickets(remaining);
        showToast('success', `Tiket ${ticket.kode_tiket} dihapus.`);
        return;
      }

      const batch = writeBatch(db);
      batch.delete(doc(db, 'permohonan_tamu', ticket.kode_tiket));
      batch.delete(doc(db, 'status_tiket_publik', ticket.kode_tiket));
      await batch.commit();
      setGuestTickets((prev) => prev.filter((t) => t.kode_tiket !== ticket.kode_tiket));
      showToast('success', `Tiket ${ticket.kode_tiket} dihapus dari Firestore.`);
    } catch (error) {
      console.error('Gagal menghapus tiket tamu:', error);
      showToast('error', 'Gagal menghapus tiket tamu.');
    }
  };

  // ==================== KELOLA ADMIN & STAF (RBAC) ====================
  const handleCreateAdmin = async (payload) => {
    if (!canManageAdmin) {
      showToast('error', 'Akses ditolak. Hanya Super Admin resmi yang dapat menambah akun.');
      return;
    }
    if (isDemoMode || !db) {
      const passwordHash = await sha256Hex(payload.password);
      const newAdmin = {
        id: `pegawai-${Date.now()}`,
        nip: payload.nip,
        nama: payload.nama,
        unit: payload.unit,
        email: payload.email || '',
        role: payload.role,
        aktif: payload.aktif !== false,
        passwordHash,
        created_at: new Date().toISOString(),
      };
      const nextList = [...adminList, newAdmin];
      writeDemoList(DEMO_STORAGE_KEYS.PEGAWAI, nextList);
      setAdminList(nextList);
      showToast('success', `Akun admin "${payload.nama}" (NIP ${payload.nip}) berhasil ditambahkan.`);
      return;
    }

    const emailKey = payload.email.toLowerCase();
    await setDoc(doc(db, 'admins', emailKey), {
      email: emailKey,
      nip: payload.nip,
      nama: payload.nama,
      unit: payload.unit,
      role: payload.role,
      aktif: payload.aktif !== false,
      created_by: user?.nip || '123456',
      created_at: serverTimestamp(),
    });
    await fetchAllAgendas();
    showToast('success', `Admin "${payload.nama}" (${emailKey}) aktif di Cloud RBAC.`);
  };

  const handleUpdateAdmin = async (adminItem, payload) => {
    if (!canManageAdmin) {
      showToast('error', 'Akses ditolak. Hanya Super Admin resmi yang dapat mengubah akun.');
      return;
    }
    if (isDemoMode || !db) {
      const nextHash = payload.password ? await sha256Hex(payload.password) : adminItem.passwordHash;
      const updated = adminList.map((a) =>
        a.id === adminItem.id
          ? {
              ...a,
              nama: payload.nama,
              nip: payload.nip,
              email: payload.email || '',
              unit: payload.unit,
              role: payload.role,
              aktif: payload.aktif !== false,
              passwordHash: nextHash,
              updated_at: new Date().toISOString(),
            }
          : a
      );
      writeDemoList(DEMO_STORAGE_KEYS.PEGAWAI, updated);
      setAdminList(updated);
      showToast('success', `Data admin "${payload.nama}" diperbarui.`);
      return;
    }

    const emailKey = String(adminItem.email || adminItem.id).toLowerCase();
    await updateDoc(doc(db, 'admins', emailKey), {
      nip: payload.nip,
      nama: payload.nama,
      unit: payload.unit,
      role: payload.role,
      aktif: payload.aktif !== false,
      updated_at: serverTimestamp(),
    });
    await fetchAllAgendas();
    showToast('success', `Perubahan admin "${payload.nama}" tersimpan.`);
  };

  const handleToggleAdminActive = async (adminItem) => {
    if (!canManageAdmin) {
      showToast('error', 'Akses ditolak. Hanya Super Admin resmi yang dapat mengubah status akun.');
      return;
    }
    const nextAktif = adminItem.aktif === false;
    try {
      await handleUpdateAdmin(adminItem, {
        nama: adminItem.nama,
        nip: adminItem.nip,
        email: adminItem.email || '',
        unit: adminItem.unit,
        role: adminItem.role || 'Admin TU',
        aktif: nextAktif,
        password: '',
      });
    } catch (error) {
      console.error('Gagal mengubah status admin:', error);
      showToast('error', 'Gagal mengubah status aktif akun admin.');
    }
  };

  const handleDeleteAdmin = async (adminItem) => {
    if (!canManageAdmin) {
      showToast('error', 'Akses ditolak. Hanya Super Admin resmi yang dapat menghapus akun.');
      return;
    }
    try {
      if (isDemoMode || !db) {
        const remaining = adminList.filter((a) => a.id !== adminItem.id);
        writeDemoList(DEMO_STORAGE_KEYS.PEGAWAI, remaining);
        setAdminList(remaining);
        showToast('success', `Akun admin "${adminItem.nama}" dihapus.`);
        return;
      }

      const emailKey = String(adminItem.email || adminItem.id).toLowerCase();
      await deleteDoc(doc(db, 'admins', emailKey));
      setAdminList((prev) => prev.filter((a) => a.id !== adminItem.id));
      showToast('success', `Admin "${adminItem.nama}" dicabut dari daftar akses.`);
    } catch (error) {
      console.error('Gagal menghapus akun admin:', error);
      showToast('error', 'Gagal menghapus akun admin.');
    }
  };

  const handleOpenDisposisiFromSurat = (surat) => {
    setDisposisiPrefill(surat);
    setActiveView('disposisi');
    setMobileNavOpen(false);
  };

  const handleUpgradeToCloud = async () => {
    const res = await loginWithGoogle();
    if (!res.success && res.message) {
      showToast('error', res.message);
    } else if (res.success) {
      showToast('success', 'Berhasil terhubung ke database Firebase Firestore.');
    }
  };

  const pendingGuestCount = useMemo(
    () => guestTickets.filter((t) => (t.status_tiket || 'Diajukan') === 'Diajukan').length,
    [guestTickets]
  );

  const pendingKepsekCount = useMemo(
    () => suratMasukList.filter((s) => s.status_surat === 'Diteruskan ke Kepsek').length,
    [suratMasukList]
  );

  const activeUnitDisposisiCount = useMemo(
    () =>
      disposisiList.filter(
        (d) => d.tujuan_unit === user?.unit && d.status_disposisi !== 'Selesai'
      ).length,
    [disposisiList, user?.unit]
  );

  // ==================== DATA SISWA & DATA GURU (MASTER SEKOLAH) ====================
  const totalSiswaCount = useMemo(
    () =>
      dataSiswaList.reduce(
        (acc, r) => acc + (Number(r.jumlah_l) || 0) + (Number(r.jumlah_p) || 0),
        0
      ),
    [dataSiswaList]
  );

  const handleCreateRombel = (payload) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat menambah data rombel siswa.');
      return;
    }
    const newItem = {
      id: `rombel-${Date.now()}`,
      ...payload,
      created_at: new Date().toISOString(),
    };
    const nextList = [...dataSiswaList, newItem];
    writeDemoList(DEMO_STORAGE_KEYS.DATA_SISWA, nextList);
    setDataSiswaList(nextList);
    showToast('success', `Rombel ${payload.kelas} berhasil ditambahkan.`);
  };

  const handleUpdateRombel = (target, payload) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat mengubah data rombel siswa.');
      return;
    }
    const nextList = dataSiswaList.map((r) =>
      r.id === target.id ? { ...r, ...payload, updated_at: new Date().toISOString() } : r
    );
    writeDemoList(DEMO_STORAGE_KEYS.DATA_SISWA, nextList);
    setDataSiswaList(nextList);
    showToast('success', `Data rombel ${payload.kelas} berhasil diperbarui.`);
  };

  const handleDeleteRombel = (target) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat menghapus data rombel siswa.');
      return;
    }
    const nextList = dataSiswaList.filter((r) => r.id !== target.id);
    writeDemoList(DEMO_STORAGE_KEYS.DATA_SISWA, nextList);
    setDataSiswaList(nextList);
    showToast('success', `Rombel ${target.kelas} telah dihapus.`);
  };

  const handleCreateGuru = (payload) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat menambah data guru.');
      return;
    }
    const newItem = {
      id: `guru-${Date.now()}`,
      no: dataGuruList.length + 1,
      ...payload,
      created_at: new Date().toISOString(),
    };
    const nextList = [...dataGuruList, newItem];
    writeDemoList(DEMO_STORAGE_KEYS.DATA_GURU, nextList);
    setDataGuruList(nextList);
    showToast('success', `Data guru "${payload.nama}" berhasil ditambahkan.`);
  };

  const handleUpdateGuru = (target, payload) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat mengubah data guru.');
      return;
    }
    const nextList = dataGuruList.map((g) =>
      g.id === target.id ? { ...g, ...payload, updated_at: new Date().toISOString() } : g
    );
    writeDemoList(DEMO_STORAGE_KEYS.DATA_GURU, nextList);
    setDataGuruList(nextList);
    showToast('success', `Data guru "${payload.nama}" berhasil diperbarui.`);
  };

  const handleDeleteGuru = (target) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat menghapus data guru.');
      return;
    }
    const nextList = dataGuruList.filter((g) => g.id !== target.id);
    writeDemoList(DEMO_STORAGE_KEYS.DATA_GURU, nextList);
    setDataGuruList(nextList);
    showToast('success', `Data guru "${target.nama}" telah dihapus.`);
  };

  // ==================== HANDLER PENGAJUAN SURAT INTERNAL GURU ====================
  const handleSubmitInternalSurat = async (payload) => {
    const kodeTiket = generateGuestTicketCode();
    const newTicket = {
      id: kodeTiket,
      kode_tiket: kodeTiket,
      kategori_pemohon: payload.kategori_pemohon || 'guru',
      kode_formulir: payload.kode_formulir || null,
      jenis_layanan: payload.jenis_layanan,
      nama_pengirim: payload.nama_pengirim || user?.nama || 'Guru SMK Telkom',
      instansi: payload.instansi || `Guru/Pegawai (${user?.nip || '-'}) · SMK Telkom Purwokerto`,
      kontak: payload.kontak || 'Konfirmasi Loket TU',
      unit_tujuan: payload.unit_tujuan || 'Umum/UM',
      nomor_surat_tamu: payload.nomor_surat_tamu || null,
      perihal: payload.perihal,
      detail_isian: payload.detail_isian || null,
      berkas_nama: payload.berkas_nama || null,
      berkas_tipe: payload.berkas_tipe || null,
      berkas_url: payload.berkas_url || null,
      fasilitas: null,
      tgl_pemakaian: null,
      jam_mulai: null,
      jam_selesai: null,
      status_tiket: 'Diajukan',
      catatan_admin: null,
      nomor_registrasi: null,
      submitted_by_nip: user?.nip || '',
      created_at: new Date().toISOString(),
    };

    try {
      if (!isDemoMode && db) {
        await setDoc(doc(db, 'permohonan_tamu', kodeTiket), {
          ...newTicket,
          created_at: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error('Gagal menyimpan pengajuan surat ke Firestore, menyimpan secara lokal:', err);
    }

    const nextTickets = [newTicket, ...guestTickets];
    writeDemoList(DEMO_STORAGE_KEYS.PERMOHONAN_TAMU, nextTickets);
    setGuestTickets(nextTickets);
    showToast('success', `Pengajuan "${newTicket.jenis_layanan}" berhasil dikirim (${kodeTiket}).`);
    return newTicket;
  };

  // ==================== HANDLER SERTIFIKAT GURU & TPA ====================
  const mySertifikatCount = useMemo(() => {
    const myNip = String(user?.nip || '').trim().toLowerCase();
    const myName = String(user?.nama || '').trim().toLowerCase();
    return sertifikatList.filter(
      (s) =>
        (myNip && String(s.nip || '').trim().toLowerCase() === myNip) ||
        (myNip && String(s.created_by_nip || '').trim().toLowerCase() === myNip) ||
        (myName && String(s.nama_pegawai || '').trim().toLowerCase() === myName)
    ).length;
  }, [sertifikatList, user?.nip, user?.nama]);

  const myPendingSuratCount = useMemo(() => {
    const myNip = String(user?.nip || '').trim().toLowerCase();
    const myName = String(user?.nama || '').trim().toLowerCase();
    return guestTickets.filter((t) => {
      const owned =
        (myNip && String(t.submitted_by_nip || '').trim().toLowerCase() === myNip) ||
        (t.kategori_pemohon === 'guru' &&
          myName &&
          String(t.nama_pengirim || '').trim().toLowerCase() === myName);
      const activeStatus =
        (t.status_tiket || 'Diajukan') === 'Diajukan' || t.status_tiket === 'Diproses';
      return owned && activeStatus;
    }).length;
  }, [guestTickets, user?.nip, user?.nama]);

  const handleCreateSertifikat = (payload) => {
    const newItem = {
      id: `sertif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      status_verifikasi: canManageCrud ? 'Terverifikasi' : 'Menunggu Verifikasi',
      catatan_verifikasi: canManageCrud ? 'Diinput langsung oleh Super Admin.' : '',
      created_by_nip: user?.nip || '',
      created_at: new Date().toISOString(),
    };
    const nextList = [newItem, ...sertifikatList];
    writeDemoList(DEMO_STORAGE_KEYS.SERTIFIKAT_GURU, nextList);
    setSertifikatList(nextList);
    showToast('success', `Sertifikat "${payload.nama_pelatihan}" berhasil disimpan.`);
  };

  const handleUpdateSertifikat = (id, payload) => {
    const existing = sertifikatList.find((s) => s.id === id);
    if (!existing) return;
    const myNip = String(user?.nip || '').trim().toLowerCase();
    const isOwner =
      myNip &&
      (String(existing.nip || '').trim().toLowerCase() === myNip ||
        String(existing.created_by_nip || '').trim().toLowerCase() === myNip);

    if (!canManageCrud && !(isOwner && existing.status_verifikasi !== 'Terverifikasi')) {
      showToast('error', 'Anda tidak memiliki izin mengubah sertifikat yang sudah terverifikasi.');
      return;
    }

    const nextList = sertifikatList.map((s) =>
      s.id === id
        ? {
            ...s,
            ...payload,
            status_verifikasi: canManageCrud ? s.status_verifikasi : 'Menunggu Verifikasi',
            updated_at: new Date().toISOString(),
          }
        : s
    );
    writeDemoList(DEMO_STORAGE_KEYS.SERTIFIKAT_GURU, nextList);
    setSertifikatList(nextList);
    showToast('success', `Data sertifikat "${payload.nama_pelatihan}" berhasil diperbarui.`);
  };

  const handleVerifySertifikat = (id, { status_verifikasi, catatan_verifikasi }) => {
    if (!canManageCrud) {
      showToast('error', 'Hanya Super Admin resmi yang dapat memverifikasi sertifikat.');
      return;
    }
    const nextList = sertifikatList.map((s) =>
      s.id === id
        ? {
            ...s,
            status_verifikasi,
            catatan_verifikasi,
            verified_by: user?.nama || 'Super Admin',
            verified_at: new Date().toISOString(),
          }
        : s
    );
    writeDemoList(DEMO_STORAGE_KEYS.SERTIFIKAT_GURU, nextList);
    setSertifikatList(nextList);
    showToast('success', `Status sertifikat diperbarui menjadi "${status_verifikasi}".`);
  };

  const handleDeleteSertifikat = (target) => {
    const myNip = String(user?.nip || '').trim().toLowerCase();
    const isOwner =
      myNip &&
      (String(target.nip || '').trim().toLowerCase() === myNip ||
        String(target.created_by_nip || '').trim().toLowerCase() === myNip);

    if (!canManageCrud && !(isOwner && target.status_verifikasi !== 'Terverifikasi')) {
      showToast('error', 'Anda tidak memiliki izin menghapus sertifikat ini.');
      return;
    }
    const nextList = sertifikatList.filter((s) => s.id !== target.id);
    writeDemoList(DEMO_STORAGE_KEYS.SERTIFIKAT_GURU, nextList);
    setSertifikatList(nextList);
    showToast('success', `Sertifikat "${target.nama_pelatihan}" telah dihapus.`);
  };

  const currentBreadcrumbLabel =
    activeView === 'meja-kepsek'
      ? 'Meja Kepala Sekolah'
      : activeView === 'pengajuan-surat'
      ? 'Pengajuan Surat'
      : activeView === 'sertifikat-guru-tpa'
      ? 'Sertifikat Guru & TPA'
      : activeView === 'disposisi-unit'
      ? 'Disposisi Unit Saya'
      : activeView === 'dashboard'
      ? 'Dashboard'
      : activeView === 'agenda-masuk'
      ? 'Agenda Masuk'
      : activeView === 'agenda-keluar'
      ? 'Agenda Keluar'
      : activeView === 'disposisi'
      ? 'Disposisi'
      : activeView === 'booking-fasilitas'
      ? 'Booking Fasilitas'
      : activeView === 'permohonan-tamu'
      ? 'Layanan Tamu'
      : activeView === 'data-siswa'
      ? 'Data Siswa'
      : activeView === 'data-guru'
      ? 'Data Guru'
      : 'Kelola Admin';

  // Helper merender pohon filter unit (| —) di bawah Agenda Masuk maupun Agenda Keluar
  const renderUnitFilterTree = (bookView, label, countsMap, totalCount) => (
    <div className="mt-1.5 mb-2 pl-2">
      <div className="flex items-center justify-between px-2 mb-1">
        <span className="text-[11px] font-semibold text-zinc-700">{label}</span>
        {unitFilter !== 'ALL' && (
          <button
            type="button"
            onClick={() => handleOpenBookUnit(bookView, 'ALL')}
            className="text-[11px] font-medium text-[#CD0B20] hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      <ul className="relative ml-2.5 pl-3.5 border-l border-zinc-200 space-y-0.5">
        <li className="relative">
          <span
            className={`absolute -left-3.5 top-1/2 -translate-y-1/2 w-2.5 transition-colors ${
              unitFilter === 'ALL' ? 'h-[1.5px] bg-[#CD0B20]' : 'h-px bg-zinc-200'
            }`}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => handleOpenBookUnit(bookView, 'ALL')}
            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
              unitFilter === 'ALL'
                ? 'bg-zinc-100 text-zinc-950 font-semibold'
                : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
            }`}
          >
            <span className="truncate">Semua Unit</span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {totalCount}
            </span>
          </button>
        </li>

        {UNIT_OPTIONS.map((unit) => {
          const [name, code] = unit.split('/');
          const count = countsMap[unit] || 0;
          const isSelected = unitFilter === unit;
          return (
            <li key={`${bookView}-${unit}`} className="relative">
              <span
                className={`absolute -left-3.5 top-1/2 -translate-y-1/2 w-2.5 transition-colors ${
                  isSelected ? 'h-[1.5px] bg-[#CD0B20]' : 'h-px bg-zinc-200'
                }`}
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => handleOpenBookUnit(bookView, unit)}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                }`}
              >
                <span className="truncate">
                  {name}{' '}
                  <span
                    className={`font-mono text-[10px] ${
                      isSelected ? 'text-[#CD0B20]/75' : 'text-zinc-400'
                    }`}
                  >
                    {code}
                  </span>
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected
                      ? 'text-[#CD0B20]'
                      : count > 0
                      ? 'text-zinc-700'
                      : 'text-zinc-300'
                  }`}
                >
                  {count}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  // Sidebar Kiri Ringkas & Proporsional
  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {isKepsek ? (
          /* ================= SIDEBAR KHUSUS KEPALA SEKOLAH ================= */
          <section aria-label="Navigasi Kepala Sekolah" className="space-y-1">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Meja Pimpinan
            </p>

            <nav className="space-y-0.5">
              <button
                type="button"
                onClick={() => handleNavigate('meja-kepsek')}
                aria-current={activeView === 'meja-kepsek' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'meja-kepsek'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Meja Kepala Sekolah</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    pendingKepsekCount > 0
                      ? 'text-[#CD0B20] font-bold'
                      : activeView === 'meja-kepsek'
                      ? 'text-[#CD0B20]'
                      : 'text-zinc-400'
                  }`}
                >
                  {pendingKepsekCount}
                </span>
              </button>

              <div>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(
                      'agenda-masuk',
                      activeView === 'agenda-masuk' ? unitFilter : 'ALL'
                    )
                  }
                  aria-current={activeView === 'agenda-masuk' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'agenda-masuk'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Inbox className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Agenda Masuk</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'agenda-masuk' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {stats.totalMasuk}
                  </span>
                </button>

                {activeView === 'agenda-masuk' &&
                  renderUnitFilterTree(
                    'agenda-masuk',
                    'Filter Unit Penerima',
                    stats.masukUnitCounts,
                    stats.totalMasuk
                  )}
              </div>

              <button
                type="button"
                onClick={() => handleNavigate('disposisi')}
                aria-current={activeView === 'disposisi' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'disposisi'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Pantau Disposisi</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeView === 'disposisi' ? 'text-[#CD0B20]' : 'text-zinc-400'
                  }`}
                >
                  {disposisiList.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleNavigate('booking-fasilitas')}
                aria-current={activeView === 'booking-fasilitas' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'booking-fasilitas'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Booking Fasilitas</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeView === 'booking-fasilitas' ? 'text-[#CD0B20]' : 'text-zinc-400'
                  }`}
                >
                  {bookingList.length}
                </span>
              </button>

              <div className="pt-2.5 mt-2.5 border-t border-zinc-100 space-y-0.5">
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Data Master Sekolah
                </p>

                <button
                  type="button"
                  onClick={() => handleNavigate('data-siswa')}
                  aria-current={activeView === 'data-siswa' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'data-siswa'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Data Siswa</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'data-siswa' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {totalSiswaCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('data-guru')}
                  aria-current={activeView === 'data-guru' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'data-guru'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Data Guru</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'data-guru' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {dataGuruList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('sertifikat-guru-tpa')}
                  aria-current={activeView === 'sertifikat-guru-tpa' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'sertifikat-guru-tpa'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Sertifikat Guru &amp; TPA</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'sertifikat-guru-tpa' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {sertifikatList.length}
                  </span>
                </button>
              </div>
            </nav>
          </section>
        ) : isStafUnit ? (
          /* ================= SIDEBAR KHUSUS GURU & STAF UNIT ================= */
          <section aria-label="Navigasi Guru dan Staf Unit" className="space-y-3">
            <div className="space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Layanan Guru &amp; TPA
              </p>

              <nav className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleNavigate('pengajuan-surat')}
                  aria-current={activeView === 'pengajuan-surat' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'pengajuan-surat'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <FilePlus2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Pengajuan Surat</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      myPendingSuratCount > 0
                        ? 'text-[#CD0B20] font-bold'
                        : activeView === 'pengajuan-surat'
                        ? 'text-[#CD0B20]'
                        : 'text-zinc-400'
                    }`}
                  >
                    {myPendingSuratCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('sertifikat-guru-tpa')}
                  aria-current={activeView === 'sertifikat-guru-tpa' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'sertifikat-guru-tpa'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Sertifikat Guru &amp; TPA</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'sertifikat-guru-tpa' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {mySertifikatCount}
                  </span>
                </button>
              </nav>
            </div>

            <div className="pt-2.5 border-t border-zinc-100 space-y-1">
              <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Ruang Kerja Unit
              </p>

              <nav className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleNavigate('disposisi-unit')}
                  aria-current={activeView === 'disposisi-unit' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'disposisi-unit'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Disposisi Unit Saya</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeUnitDisposisiCount > 0
                        ? 'text-[#CD0B20] font-bold'
                        : activeView === 'disposisi-unit'
                        ? 'text-[#CD0B20]'
                        : 'text-zinc-400'
                    }`}
                  >
                    {activeUnitDisposisiCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('booking-fasilitas')}
                  aria-current={activeView === 'booking-fasilitas' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'booking-fasilitas'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Booking Fasilitas</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'booking-fasilitas' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {bookingList.length}
                  </span>
                </button>
              </nav>
            </div>
          </section>
        ) : (
          /* ================= SIDEBAR ADMIN TU / SUPER ADMIN ================= */
          <section aria-label="Navigasi Persuratan" className="space-y-1">
            <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Persuratan
            </p>

            <nav className="space-y-0.5">
              {/* 1. Dashboard */}
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                aria-current={activeView === 'dashboard' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'dashboard'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Dashboard</span>
                </span>
              </button>

              {/* 2. Agenda Masuk + Filter Unit Penerima saat aktif */}
              <div>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(
                      'agenda-masuk',
                      activeView === 'agenda-masuk' ? unitFilter : 'ALL'
                    )
                  }
                  aria-current={activeView === 'agenda-masuk' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'agenda-masuk'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Inbox className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Agenda Masuk</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'agenda-masuk' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {stats.totalMasuk}
                  </span>
                </button>

                {activeView === 'agenda-masuk' &&
                  renderUnitFilterTree(
                    'agenda-masuk',
                    'Filter Unit Penerima',
                    stats.masukUnitCounts,
                    stats.totalMasuk
                  )}
              </div>

              {/* 3. Agenda Keluar + Filter Unit Pengirim saat aktif */}
              <div>
                <button
                  type="button"
                  onClick={() =>
                    handleNavigate(
                      'agenda-keluar',
                      activeView === 'agenda-keluar' ? unitFilter : 'ALL'
                    )
                  }
                  aria-current={activeView === 'agenda-keluar' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'agenda-keluar'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Agenda Keluar</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'agenda-keluar' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {stats.totalKeluar}
                  </span>
                </button>

                {activeView === 'agenda-keluar' &&
                  renderUnitFilterTree(
                    'agenda-keluar',
                    'Filter Unit Pengirim',
                    stats.keluarUnitCounts,
                    stats.totalKeluar
                  )}
              </div>

              {/* 4. Disposisi (Aktif) */}
              <button
                type="button"
                onClick={() => handleNavigate('disposisi')}
                aria-current={activeView === 'disposisi' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'disposisi'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Disposisi</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeView === 'disposisi' ? 'text-[#CD0B20]' : 'text-zinc-400'
                  }`}
                >
                  {disposisiList.length}
                </span>
              </button>

              {/* 5. Booking Fasilitas & Antrian Jadwal (Aktif) */}
              <button
                type="button"
                onClick={() => handleNavigate('booking-fasilitas')}
                aria-current={activeView === 'booking-fasilitas' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'booking-fasilitas'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Booking Fasilitas</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeView === 'booking-fasilitas' ? 'text-[#CD0B20]' : 'text-zinc-400'
                  }`}
                >
                  {bookingList.length}
                </span>
              </button>

              {/* 6. Kotak Masuk Layanan Tamu / Umum (Aktif) */}
              <button
                type="button"
                onClick={() => handleNavigate('permohonan-tamu')}
                aria-current={activeView === 'permohonan-tamu' ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  activeView === 'permohonan-tamu'
                    ? 'bg-red-50 text-[#CD0B20] font-semibold'
                    : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Layanan Tamu</span>
                </span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    pendingGuestCount > 0
                      ? 'text-[#CD0B20] font-bold'
                      : activeView === 'permohonan-tamu'
                      ? 'text-[#CD0B20]'
                      : 'text-zinc-400'
                  }`}
                >
                  {guestTickets.length}
                </span>
              </button>

              {/* Bagian Data Master Sekolah: Siswa & Guru */}
              <div className="pt-2.5 mt-2.5 border-t border-zinc-100 space-y-0.5">
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Data Master Sekolah
                </p>

                <button
                  type="button"
                  onClick={() => handleNavigate('data-siswa')}
                  aria-current={activeView === 'data-siswa' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'data-siswa'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Data Siswa</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'data-siswa' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {totalSiswaCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('data-guru')}
                  aria-current={activeView === 'data-guru' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'data-guru'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Data Guru</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'data-guru' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {dataGuruList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('sertifikat-guru-tpa')}
                  aria-current={activeView === 'sertifikat-guru-tpa' ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    activeView === 'sertifikat-guru-tpa'
                      ? 'bg-red-50 text-[#CD0B20] font-semibold'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Sertifikat Guru &amp; TPA</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeView === 'sertifikat-guru-tpa' ? 'text-[#CD0B20]' : 'text-zinc-400'
                    }`}
                  >
                    {sertifikatList.length}
                  </span>
                </button>
              </div>

              {/* Bagian Pengelolaan Admin & Arsip */}
              <div className="pt-2.5 mt-2.5 border-t border-zinc-100 space-y-0.5">
                <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Administrasi
                </p>

                {canManageAdmin && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('kelola-admin')}
                    aria-current={activeView === 'kelola-admin' ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                      activeView === 'kelola-admin'
                        ? 'bg-red-50 text-[#CD0B20] font-semibold'
                        : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950 font-medium'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Kelola Admin</span>
                    </span>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        activeView === 'kelola-admin' ? 'text-[#CD0B20]' : 'text-zinc-400'
                      }`}
                    >
                      {adminList.length}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="Arsip Dokumen — Akan hadir pada pembaruan berikutnya"
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] text-zinc-400 cursor-not-allowed whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Arsip Dokumen</span>
                  </span>
                  <span className="text-[10px] text-zinc-400/80">Segera</span>
                </button>
              </div>
            </nav>
          </section>
        )}
      </div>

      {/* Bagian Bawah Sidebar: Status Penyimpanan + Ubah Password + Logout */}
      <div className="p-3 border-t border-zinc-200 bg-[#FAFAFB] space-y-2.5">
        <div className="px-0.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-500">Penyimpanan</span>
            <span className="font-medium text-zinc-800 truncate">
              {isDemoMode ? 'Mode Demo' : 'Firestore Aktif'}
            </span>
          </div>

          {isDemoMode && isFirebaseConfigured && canManageAdmin && (
            <button
              type="button"
              onClick={handleUpgradeToCloud}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 bg-white border border-zinc-200 hover:border-red-200 hover:text-[#CD0B20] hover:bg-red-50/60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-[#CD0B20] shrink-0" aria-hidden="true" />
              <span>Hubungkan Cloud</span>
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-zinc-200/80 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setChangePasswordOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 h-9 px-3 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-100 hover:text-zinc-950 rounded-lg transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#CD0B20] shrink-0" aria-hidden="true" />
            <span>Ubah Password</span>
          </button>

          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 h-9 px-3 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-red-50 hover:text-[#CD0B20] hover:border-red-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  // Unit filter aktif untuk footer ringkas (menyesuaikan buku aktif)
  const footerTargetView = activeView === 'agenda-masuk' ? 'agenda-masuk' : 'agenda-keluar';
  const footerUnitCounts =
    footerTargetView === 'agenda-masuk' ? stats.masukUnitCounts : stats.keluarUnitCounts;
  const footerTotalCount =
    footerTargetView === 'agenda-masuk' ? stats.totalMasuk : stats.totalKeluar;

  return (
    <div className="min-h-screen bg-[#F7F8F9] text-zinc-900 flex flex-col">
      {/* TOP HEADER RAPI, SEJAJAR & SATU TOMBOL LOGOUT */}
      <header className="sticky top-0 z-40 h-16 bg-white border-b border-zinc-200/90">
        <div className="h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka navigasi persuratan"
              className="lg:hidden w-9 h-9 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50 inline-flex items-center justify-center shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate(defaultHomeView)}
              aria-label="Dashboard Administrasi Persuratan SMK Telkom Purwokerto"
              className="flex items-center shrink-0"
            >
              <img
                src="/logo-smk-telkom.png"
                alt="Logo SMK Telkom Purwokerto"
                className="h-9 w-auto object-contain shrink-0"
              />
            </button>

            <div className="hidden md:block h-5 w-px bg-zinc-200 shrink-0" aria-hidden="true" />

            <div className="hidden md:flex items-center gap-1.5 text-xs text-zinc-500 whitespace-nowrap truncate">
              <span className="font-medium text-zinc-600">Administrasi Persuratan</span>
              <span className="text-zinc-300" aria-hidden="true">/</span>
              <span className="font-semibold text-zinc-950">{currentBreadcrumbLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={onGoToLobby}
              title="Kembali ke Halaman Utama"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Home</span>
            </button>

            <div className="hidden sm:block h-5 w-px bg-zinc-200 shrink-0" aria-hidden="true" />

            <div className="hidden sm:flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-full border text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  isKepsek
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : isStafUnit
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-red-50 text-[#CD0B20] border-red-200/80'
                }`}
                aria-hidden="true"
              >
                {getUserInitials(user?.nama)}
              </div>
              <div className="text-left leading-tight">
                <p className="text-xs font-semibold text-zinc-900 whitespace-nowrap">
                  {user?.nama}
                </p>
                <p className="text-[11px] text-zinc-500 whitespace-nowrap">
                  <span className="font-semibold text-zinc-700">
                    {user?.role || 'Admin TU'}
                  </span>{' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="font-mono tabular-nums">NIP {user?.nip}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChangePasswordOpen(true)}
                title="Ubah Password Akun"
                aria-label="Ubah Password Akun"
                className="w-8 h-8 rounded-lg border border-zinc-200 text-zinc-500 hover:text-[#CD0B20] hover:border-red-200 hover:bg-red-50 inline-flex items-center justify-center transition-colors shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="hidden sm:block h-5 w-px bg-zinc-200 shrink-0" aria-hidden="true" />

            <img
              src="/logo-nextgen-telkom.png"
              alt="Logo NextGen Telkom"
              className="h-7 sm:h-8 w-auto object-contain shrink-0"
            />
          </div>
        </div>
      </header>

      {/* BODY WORKSPACE: SIDEBAR KIRI + KONTEN PROPORSIONAL & FOOTER PAS LAYAR */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar Desktop 236px */}
        <aside
          aria-label="Navigasi Utama Persuratan"
          className="hidden lg:block w-[236px] shrink-0 bg-white border-r border-zinc-200 sticky top-16 h-[calc(100vh-4rem)]"
        >
          {renderSidebarContent()}
        </aside>

        {/* Drawer Sidebar Mobile */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-[264px] max-w-[85vw] bg-white h-full shadow-2xl flex flex-col">
              <div className="h-14 px-4 border-b border-zinc-200 flex items-center justify-between gap-2">
                <img
                  src="/logo-smk-telkom.png"
                  alt="Logo SMK Telkom Purwokerto"
                  className="h-7 w-auto object-contain"
                />
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Tutup navigasi"
                  className="w-8 h-8 rounded-lg text-zinc-500 hover:bg-zinc-100 inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderSidebarContent()}</div>
            </aside>
          </div>
        )}

        {/* Kolom Konten + Footer Pas Layar */}
        <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[calc(100vh-3.5rem)]">
          <main className="w-full px-4 sm:px-6 py-4 sm:py-5">
            {activeView === 'meja-kepsek' ? (
              /* ====================================================================
                 VIEW EKSEKUTIF: MEJA KEPALA SEKOLAH (DISPOSISI MULTI-UNIT)
                 ==================================================================== */
              <KepalaSekolahDeskView
                user={user}
                suratMasukList={suratMasukList}
                disposisiList={disposisiList}
                loading={loading}
                onSubmitMultiDisposisi={handleSubmitMultiDisposisi}
                onPreviewAttachment={setPreviewAttachment}
              />
            ) : activeView === 'pengajuan-surat' ? (
              /* ====================================================================
                 VIEW GURU: PENGAJUAN SURAT INTERNAL & RIWAYAT
                 ==================================================================== */
              <PengajuanSuratGuruView
                user={user}
                guruList={dataGuruList}
                tickets={guestTickets}
                onSubmitTicket={handleSubmitInternalSurat}
                onPreviewAttachment={setPreviewAttachment}
                onOpenSertifikat={() => handleNavigate('sertifikat-guru-tpa')}
              />
            ) : activeView === 'sertifikat-guru-tpa' ? (
              /* ====================================================================
                 VIEW BERSAMA: PENGELOLAAN SERTIFIKAT PELATIHAN GURU & TPA
                 ==================================================================== */
              <SertifikatGuruTpaView
                user={user}
                sertifikatList={sertifikatList}
                guruList={dataGuruList}
                canCrud={canManageCrud}
                isStafUnit={isStafUnit}
                onCreateSertifikat={handleCreateSertifikat}
                onUpdateSertifikat={handleUpdateSertifikat}
                onVerifySertifikat={handleVerifySertifikat}
                onDeleteSertifikat={handleDeleteSertifikat}
                onPreviewAttachment={setPreviewAttachment}
                showToast={showToast}
              />
            ) : activeView === 'disposisi-unit' ? (
              /* ====================================================================
                 VIEW STAF UNIT: DISPOSISI KHUSUS UNIT SAYA
                 ==================================================================== */
              <StafUnitInboxView
                user={user}
                disposisiList={disposisiList}
                loading={loading}
                onUpdateDisposisiStatus={handleUpdateDisposisiStatus}
              />
            ) : activeView === 'dashboard' ? (
              /* ====================================================================
                 VIEW 1: DASHBOARD UTAMA — PROPORSIONAL, BERKELAS, PAS SATU LAYAR
                 ==================================================================== */
              <div className="space-y-5">
                {/* Baris Sapaan Ringkas */}
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950">
                      Selamat datang kembali, {user?.nama}
                    </h1>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      NIP {user?.nip} <span aria-hidden="true">·</span> Unit{' '}
                      {user?.unit || 'Umum/UM'} <span aria-hidden="true">·</span> Periode{' '}
                      {stats.currentMonthLabel}
                    </p>
                  </div>

                  {canManageCrud && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenAdd('masuk')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:border-red-200 hover:text-[#CD0B20] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Agenda Masuk</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenAdd('keluar')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Agenda Keluar</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Baris Hero 2 Kartu yang Ditingkatkan (Gambar 3 Upgrade!) */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {/* Kartu Kiri (8 col): Kartu Ikhtisar Arsitektural Putih Bersih */}
                  <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200/90 shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col justify-between">
                    <div className="h-[3px] w-full bg-gradient-to-r from-[#CD0B20] via-[#CD0B20]/80 to-zinc-100" aria-hidden="true" />

                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 max-w-2xl">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#CD0B20]">
                            Arsip Persuratan · SMK Telkom Purwokerto
                          </p>
                          <h2 className="font-display text-lg sm:text-[21px] font-bold text-zinc-950 leading-snug">
                            Pusat Administrasi Agenda Masuk &amp; Agenda Keluar Terpadu
                          </h2>
                          <p className="text-xs sm:text-[13px] text-zinc-500 leading-relaxed">
                            Kelola surat resmi dari 7 unit kerja dengan penomoran otomatis{' '}
                            <span className="font-mono text-zinc-700 font-medium">SMKTEL</span>,
                            pencarian cepat, serta arsip yang tersinkron rapi.
                          </p>
                        </div>

                        <div className="hidden xl:block text-right shrink-0 pl-4">
                          <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                            No. Keluar Berikutnya
                          </p>
                          <p className="font-mono text-xs font-semibold text-zinc-800 mt-0.5">
                            {nextAutoNomorKeluar}
                          </p>
                        </div>
                      </div>

                      {/* 3 Metrik Utama dengan Garis Pemisah Tipis */}
                      <div className="grid grid-cols-3 divide-x divide-zinc-100 pt-4 border-t border-zinc-100">
                        <div className="pr-4">
                          <p className="text-[11px] text-zinc-500">Total Surat</p>
                          <div className="flex items-baseline gap-2 mt-0.5">
                            <span className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tabular-nums">
                              {loading ? '—' : stats.totalSemua}
                            </span>
                            <span className="text-[11px] text-zinc-400 hidden sm:inline">
                              tercatat
                            </span>
                          </div>
                        </div>

                        <div className="px-4">
                          <p className="text-[11px] text-zinc-500">Unit Kerja</p>
                          <div className="flex items-baseline gap-2 mt-0.5">
                            <span className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tabular-nums">
                              7
                            </span>
                            <span className="text-[11px] text-zinc-400 hidden sm:inline">
                              unit aktif
                            </span>
                          </div>
                        </div>

                        <div className="pl-4">
                          <p className="text-[11px] text-zinc-500">Bulan Ini</p>
                          <div className="flex items-baseline gap-2 mt-0.5">
                            <span className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tabular-nums">
                              {loading ? '—' : stats.totalBulanIni}
                            </span>
                            <span className="text-[11px] text-zinc-400 hidden sm:inline truncate">
                              {stats.currentMonthLabel.split(' ')[0]}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Kartu Kanan (4 col): Kartu Aksi Eksekutif Merah Telkom */}
                  <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-[#CD0B20] via-[#CD0B20] to-[#A8091A] text-white p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-4 relative overflow-hidden">
                    <div
                      className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/[0.06] pointer-events-none"
                      aria-hidden="true"
                    />

                    <div className="relative z-10 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-red-100">
                          Buku Agenda Aktif
                        </span>
                        <span className="font-mono text-[11px] text-white/75">2 Buku</span>
                      </div>

                      <div className="grid grid-cols-2 divide-x divide-white/15 bg-black/15 rounded-xl p-3">
                        <div className="pr-3">
                          <p className="font-display text-2xl font-bold text-white tabular-nums">
                            {loading ? '—' : stats.totalKeluar}
                          </p>
                          <p className="text-[11px] text-red-100/90 mt-0.5">Agenda Keluar</p>
                        </div>
                        <div className="pl-3">
                          <p className="font-display text-2xl font-bold text-white tabular-nums">
                            {loading ? '—' : stats.totalMasuk}
                          </p>
                          <p className="text-[11px] text-red-100/90 mt-0.5">Agenda Masuk</p>
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenBookUnit('agenda-keluar', 'ALL')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#CD0B20] bg-white hover:bg-red-50 rounded-xl transition-colors whitespace-nowrap"
                      >
                        <span>Agenda Keluar</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenBookUnit('agenda-masuk', 'ALL')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-xl transition-colors whitespace-nowrap"
                      >
                        <span>Agenda Masuk</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </section>

                {/* Strip Akses Cepat Layanan Operasional: Disposisi, Booking & Layanan Tamu */}
                <section aria-label="Layanan Operasional Aktif" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <button
                    type="button"
                    onClick={() => handleNavigate('disposisi')}
                    className="group bg-white rounded-xl border border-zinc-200/90 hover:border-[#CD0B20]/40 px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-red-50 text-[#CD0B20] flex items-center justify-center shrink-0">
                        <FileCheck2 className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900">Disposisi Surat</p>
                        <p className="text-xs text-zinc-500 truncate">
                          {disposisiList.filter((d) => d.status_disposisi !== 'Selesai').length} aktif ·{' '}
                          {disposisiList.length} total
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#CD0B20] shrink-0">
                      <span>Kelola</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('booking-fasilitas')}
                    className="group bg-white rounded-xl border border-zinc-200/90 hover:border-[#CD0B20]/40 px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                        <CalendarDays className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900">Booking Fasilitas</p>
                        <p className="text-xs text-zinc-500 truncate">
                          {bookingList.filter((b) => b.status_booking === 'Disetujui').length} disetujui ·{' '}
                          {bookingList.filter((b) => b.status_booking === 'Daftar Tunggu').length} tunggu
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#CD0B20] shrink-0">
                      <span>Jadwal</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('permohonan-tamu')}
                    className="group bg-white rounded-xl border border-zinc-200/90 hover:border-[#CD0B20]/40 px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                        <MessageSquareText className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900">Layanan Tamu</p>
                        <p className="text-xs text-zinc-500 truncate">
                          {pendingGuestCount} baru diajukan · {guestTickets.length} tiket
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#CD0B20] shrink-0">
                      <span>Buka</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </button>
                </section>

                {/* Grid Kategori Folder Unit (Dengan Switch Agenda Keluar / Agenda Masuk + Cari) */}
                <section aria-label="Kategori Unit Kerja" className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-display text-base font-bold text-zinc-950">
                        Kategori Unit Kerja
                      </h2>

                      {/* Switch Ringkas Agenda Keluar / Agenda Masuk */}
                      <div
                        role="tablist"
                        aria-label="Pilih buku agenda kategori"
                        className="inline-flex items-center p-0.5 bg-zinc-200/70 rounded-lg"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={dashboardBookTab === 'keluar'}
                          onClick={() => setDashboardBookTab('keluar')}
                          className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                            dashboardBookTab === 'keluar'
                              ? 'bg-white text-zinc-950 font-semibold shadow-2xs'
                              : 'text-zinc-600 hover:text-zinc-900 font-medium'
                          }`}
                        >
                          Agenda Keluar ({stats.totalKeluar})
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={dashboardBookTab === 'masuk'}
                          onClick={() => setDashboardBookTab('masuk')}
                          className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                            dashboardBookTab === 'masuk'
                              ? 'bg-white text-zinc-950 font-semibold shadow-2xs'
                              : 'text-zinc-600 hover:text-zinc-900 font-medium'
                          }`}
                        >
                          Agenda Masuk ({stats.totalMasuk})
                        </button>
                      </div>
                    </div>

                    <div className="relative w-full sm:w-56 shrink-0">
                      <Search
                        className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={dashboardCategorySearch}
                        onChange={(e) => setDashboardCategorySearch(e.target.value)}
                        placeholder="Cari unit kerja..."
                        aria-label="Cari kategori unit kerja"
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg hover:border-zinc-300 focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none transition-all"
                      />
                    </div>
                  </div>

                  {dashboardUnitFolders.length === 0 ? (
                    <div className="bg-white rounded-xl border border-zinc-200 p-6 text-center text-xs text-zinc-500">
                      Unit kerja tidak ditemukan untuk &ldquo;{dashboardCategorySearch}&rdquo;.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {dashboardUnitFolders.map((folder) => {
                        const targetView =
                          dashboardBookTab === 'masuk' ? 'agenda-masuk' : 'agenda-keluar';
                        const unitSuffix =
                          dashboardBookTab === 'masuk' ? 'surat masuk' : 'surat keluar';

                        return (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => handleOpenBookUnit(targetView, folder.id)}
                            className={`group text-left px-3.5 py-3 rounded-xl border transition-all flex items-center justify-between gap-2.5 ${
                              folder.highlighted
                                ? 'bg-red-50/45 border-[#CD0B20]/35 hover:border-[#CD0B20]'
                                : 'bg-white border-zinc-200/90 hover:border-zinc-300 hover:bg-zinc-50/70'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  folder.highlighted
                                    ? 'bg-red-100/80 text-[#CD0B20]'
                                    : 'bg-zinc-100 text-zinc-600 group-hover:bg-red-50 group-hover:text-[#CD0B20]'
                                } transition-colors`}
                                aria-hidden="true"
                              >
                                <Folder className="w-4 h-4" />
                              </div>

                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-zinc-900 truncate">
                                  {folder.name}
                                  {folder.code !== 'ALL' && (
                                    <span className="font-mono text-[10px] font-normal text-zinc-400 ml-1">
                                      {folder.code}
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-zinc-500 tabular-nums">
                                  {folder.count} {unitSuffix}
                                </p>
                              </div>
                            </div>

                            <ArrowRight
                              className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#CD0B20] group-hover:translate-x-0.5 transition-all shrink-0"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            ) : activeView === 'disposisi' ? (
              /* ====================================================================
                 VIEW 4: DISPOSISI SURAT MASUK
                 ==================================================================== */
              <DisposisiView
                disposisiList={disposisiList}
                suratMasukList={suratMasukList}
                loading={loading}
                prefillSurat={disposisiPrefill}
                onClearPrefill={() => setDisposisiPrefill(null)}
                onCreateDisposisi={handleCreateDisposisi}
                onUpdateDisposisiStatus={handleUpdateDisposisiStatus}
                onDeleteDisposisi={handleDeleteDisposisi}
                onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                canCrud={canManageCrud}
              />
            ) : activeView === 'booking-fasilitas' ? (
              /* ====================================================================
                 VIEW 5: BOOKING FASILITAS & ANTRIAN JADWAL
                 ==================================================================== */
              <BookingFasilitasView
                bookingList={bookingList}
                loading={loading}
                onCreateBooking={handleCreateBooking}
                onUpdateBookingStatus={handleUpdateBookingStatus}
                onDeleteBooking={handleDeleteBooking}
                onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                showToast={showToast}
                canCrud={canManageCrud}
              />
            ) : activeView === 'permohonan-tamu' ? (
              /* ====================================================================
                 VIEW 6: KOTAK MASUK LAYANAN TAMU / UMUM
                 ==================================================================== */
              <PermohonanTamuAdminView
                tickets={guestTickets}
                loading={loading}
                onUpdateTicket={handleUpdateGuestTicket}
                onConvertToSuratMasuk={handleConvertGuestToSuratMasuk}
                onConvertToSuratKeluar={handleConvertGuestToSuratKeluar}
                onConvertToBooking={handleConvertGuestToBooking}
                onDeleteTicket={handleDeleteGuestTicket}
                onPreviewAttachment={setPreviewAttachment}
                onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                onOpenPublicPortal={onGoToPublic}
                canCrud={canManageCrud}
              />
            ) : activeView === 'data-siswa' ? (
              /* ====================================================================
                 VIEW 6B: DATA SISWA & ROMBONGAN BELAJAR (TP 2026/2027)
                 ==================================================================== */
              <DataSiswaView
                siswaList={dataSiswaList}
                onCreateRombel={handleCreateRombel}
                onUpdateRombel={handleUpdateRombel}
                onDeleteRombel={handleDeleteRombel}
                onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                canCrud={canManageCrud}
                showToast={showToast}
              />
            ) : activeView === 'data-guru' ? (
              /* ====================================================================
                 VIEW 6C: DATA GURU & TENAGA PENDIDIK
                 ==================================================================== */
              <DataGuruView
                guruList={dataGuruList}
                onCreateGuru={handleCreateGuru}
                onUpdateGuru={handleUpdateGuru}
                onDeleteGuru={handleDeleteGuru}
                onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                canCrud={canManageCrud}
                showToast={showToast}
              />
            ) : activeView === 'kelola-admin' ? (
              /* ====================================================================
                 VIEW 7: KELOLA ADMIN & STAF TATA USAHA (KHUSUS SUPER ADMIN RESMI)
                 ==================================================================== */
              canManageAdmin ? (
                <KelolaAdminView
                  admins={adminList}
                  loading={loading}
                  isDemoMode={isDemoMode}
                  currentUser={user}
                  onCreateAdmin={handleCreateAdmin}
                  onUpdateAdmin={handleUpdateAdmin}
                  onToggleActive={handleToggleAdminActive}
                  onDeleteAdmin={handleDeleteAdmin}
                  onNavigateDashboard={() => handleNavigate(defaultHomeView)}
                />
              ) : (
                <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center max-w-lg mx-auto my-8 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-[#CD0B20] mx-auto flex items-center justify-center">
                    <ShieldCheck className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-zinc-950">
                    Akses Kelola Admin Terbatas
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-500 leading-relaxed">
                    Menu Kelola Admin &amp; pengaturan CRUD hanya dapat diakses oleh Super Admin resmi
                    yang ditunjuk (Bu Sutri Aniroh, Bu Annisa Nur Rosita, Bu Yuli Opiasari, dan Bu Sri Mulani Widayati).
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNavigate(defaultHomeView)}
                    className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors"
                  >
                    Kembali ke Beranda
                  </button>
                </div>
              )
            ) : (
              /* ====================================================================
                 VIEW 2 & 3: AGENDA MASUK & AGENDA KELUAR — RINGKAS & PAS LAYAR
                 ==================================================================== */
              <div className="space-y-4">
                {/* Baris Judul & Aksi Utama */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <button
                        type="button"
                        onClick={() => handleNavigate(defaultHomeView)}
                        className="hover:text-[#CD0B20] transition-colors"
                      >
                        {isKepsek ? 'Meja Kepala Sekolah' : 'Dashboard'}
                      </button>
                      <span aria-hidden="true">/</span>
                      <span className="text-zinc-800 font-medium">
                        {isMasukView ? 'Agenda Masuk' : 'Agenda Keluar'}
                      </span>
                      {unitFilter !== 'ALL' && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span className="text-[#CD0B20] font-medium">{unitFilter}</span>
                        </>
                      )}
                    </div>

                    <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950">
                      {isMasukView ? 'Manajemen Agenda Masuk' : 'Manajemen Agenda Keluar'}
                    </h1>
                  </div>

                  {canManageCrud && (
                    <button
                      type="button"
                      onClick={() => handleOpenAdd(isMasukView ? 'masuk' : 'keluar')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {isMasukView ? 'Tambah Agenda Masuk' : 'Tambah Agenda Keluar'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Strip Ringkasan 4 Kolom Ringkas */}
                <section
                  aria-label="Ringkasan Agenda"
                  className="bg-white border border-zinc-200 rounded-xl grid grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200"
                >
                  <div className="px-4 py-3">
                    <p className="text-[11px] text-zinc-500">
                      {isMasukView ? 'Total Agenda Masuk' : 'Total Agenda Keluar'}
                    </p>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-display text-xl font-bold text-zinc-950 tabular-nums">
                        {loading ? '—' : activeBookList.length}
                      </span>
                      <span className="text-[11px] text-zinc-400">tercatat</span>
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <p className="text-[11px] text-zinc-500">Tercatat Bulan Ini</p>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-display text-xl font-bold text-zinc-950 tabular-nums">
                        {loading
                          ? '—'
                          : isMasukView
                          ? stats.masukBulanIni
                          : stats.keluarBulanIni}
                      </span>
                      <span className="text-[11px] text-zinc-400 truncate">
                        {stats.currentMonthLabel}
                      </span>
                    </div>
                  </div>

                  <div className="px-4 py-3">
                    <p className="text-[11px] text-zinc-500">No. Urut Berikutnya</p>
                    <p className="font-mono text-xl font-bold text-zinc-950 tabular-nums leading-tight mt-0.5">
                      <span className="text-zinc-400 font-normal mr-0.5">#</span>
                      {loading
                        ? '—'
                        : isMasukView
                        ? suggestedNoUrutMasuk
                        : suggestedNoUrutKeluar}
                    </p>
                    <p
                      className="font-mono text-[10px] text-zinc-500 truncate"
                      title={isMasukView ? nextAutoNomorMasuk : nextAutoNomorKeluar}
                    >
                      {isMasukView ? nextAutoNomorMasuk : nextAutoNomorKeluar}
                    </p>
                  </div>

                  <div className="px-4 py-3">
                    <p className="text-[11px] text-zinc-500">
                      {isMasukView ? 'Unit Penerima Aktif' : 'Unit Pengirim Aktif'}
                    </p>
                    <p className="font-display text-base font-bold text-zinc-950 truncate mt-0.5">
                      {unitFilter === 'ALL' ? 'Semua Unit' : unitFilter.split('/')[0]}
                    </p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {filteredActiveList.length} dari {activeBookList.length} surat
                    </p>
                  </div>
                </section>

                {/* Panel Tabel Data Pas Lebar Layar */}
                <section
                  aria-label={isMasukView ? 'Tabel Agenda Masuk' : 'Tabel Agenda Keluar'}
                  className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
                >
                  {/* Toolbar Pencarian & Select Unit, Sifat, Status */}
                  <div className="px-4 py-2.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                      <div className="relative flex-1 min-w-[180px] max-w-xs">
                        <Search
                          className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={
                            isMasukView
                              ? 'Cari nomor, asal surat, perihal...'
                              : 'Cari nomor, tujuan, perihal...'
                          }
                          aria-label={isMasukView ? 'Cari agenda masuk' : 'Cari agenda keluar'}
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg hover:border-zinc-300 focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none transition-all"
                        />
                      </div>

                      <div className="relative shrink-0">
                        <select
                          value={unitFilter}
                          onChange={(e) => setUnitFilter(e.target.value)}
                          aria-label={
                            isMasukView ? 'Filter Unit Penerima' : 'Filter Unit Pengirim'
                          }
                          className="appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg hover:border-zinc-300 focus:border-[#CD0B20] outline-none transition-all cursor-pointer"
                        >
                          <option value="ALL">
                            {isMasukView ? 'Semua Unit' : 'Semua Unit'}
                          </option>
                          {UNIT_OPTIONS.map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="relative shrink-0">
                        <select
                          value={sifatFilter}
                          onChange={(e) => setSifatFilter(e.target.value)}
                          aria-label="Filter Sifat Surat"
                          className="appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg hover:border-zinc-300 focus:border-[#CD0B20] outline-none transition-all cursor-pointer"
                        >
                          <option value="ALL">Semua Sifat</option>
                          {SIFAT_SURAT_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="relative shrink-0">
                        <select
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                          aria-label="Filter Status Surat"
                          className="appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg hover:border-zinc-300 focus:border-[#CD0B20] outline-none transition-all cursor-pointer"
                        >
                          <option value="ALL">Semua Status</option>
                          {activeStatusOptions.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-zinc-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {hasActiveFilter ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setUnitFilter('ALL');
                            setSifatFilter('ALL');
                            setStatusFilter('ALL');
                          }}
                          className="text-xs font-semibold text-[#CD0B20] hover:text-[#A8091A] whitespace-nowrap"
                        >
                          Reset filter
                        </button>
                      ) : (
                        <span className="text-[11px] text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                          Periode {stats.currentMonthLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tabel Data (Proporsional agar tidak perlu geser scroll di desktop) */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#FAFAFB] border-b border-zinc-200 text-[11px] font-semibold text-zinc-500">
                          <th className="py-2.5 px-3 whitespace-nowrap">No.</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Tanggal</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">
                            {isMasukView ? 'Unit' : 'Unit'}
                          </th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Nomor &amp; Sifat</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">
                            {isMasukView ? 'Asal Surat' : 'Tujuan'}
                          </th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Perihal &amp; Berkas</th>
                          <th className="py-2.5 px-2.5 whitespace-nowrap">Status</th>
                          <th className="py-2.5 px-3 whitespace-nowrap text-right">Aksi</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-zinc-100 text-xs sm:text-[13px] text-zinc-800">
                        {loading ? (
                          Array.from({ length: 3 }).map((_, idx) => (
                            <tr key={`skeleton-${idx}`} className="animate-pulse">
                              <td className="py-3 px-3.5"><div className="h-3.5 w-9 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-20 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-24 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-44 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-36 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-14 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3"><div className="h-3.5 w-48 bg-zinc-200 rounded" /></td>
                              <td className="py-3 px-3.5"><div className="h-6 w-14 bg-zinc-200 rounded ml-auto" /></td>
                            </tr>
                          ))
                        ) : filteredActiveList.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-9 px-5">
                              <div className="max-w-md mx-auto text-center space-y-3.5">
                                <div className="space-y-1">
                                  <p className="font-display text-base font-bold text-zinc-900">
                                    {activeBookList.length === 0
                                      ? isMasukView
                                        ? 'Buku Agenda Masuk Masih Kosong'
                                        : 'Buku Agenda Keluar Masih Kosong'
                                      : 'Tidak Ada Agenda yang Sesuai Filter'}
                                  </p>
                                  <p className="text-xs text-zinc-500 leading-relaxed">
                                    {activeBookList.length === 0
                                      ? isMasukView
                                        ? 'Catat surat masuk pertama lengkap dengan asal surat dan unit penerima.'
                                        : 'Catat surat keluar pertama Anda—nomor urut & nomor surat dibuat otomatis.'
                                      : 'Ubah kata kunci pencarian atau reset filter unit untuk menampilkan data.'}
                                  </p>
                                </div>

                                {activeBookList.length === 0 && (
                                  <div className="mx-auto max-w-sm rounded-xl bg-[#F8F8FA] border border-zinc-200 px-4 py-2.5 flex items-center justify-between gap-3 text-left">
                                    <div className="min-w-0">
                                      <p className="text-[10px] font-medium text-zinc-500">
                                        Nomor Otomatis Siap Dipakai
                                      </p>
                                      <p className="font-mono text-xs font-semibold text-zinc-900 truncate mt-0.5">
                                        {isMasukView ? nextAutoNomorMasuk : nextAutoNomorKeluar}
                                      </p>
                                    </div>
                                    <span className="font-mono text-xs font-bold text-[#CD0B20] tabular-nums shrink-0">
                                      #{isMasukView ? suggestedNoUrutMasuk : suggestedNoUrutKeluar}
                                    </span>
                                  </div>
                                )}

                                <div>
                                  {activeBookList.length === 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenAdd(isMasukView ? 'masuk' : 'keluar')
                                      }
                                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-xl transition-colors"
                                    >
                                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>
                                        {isMasukView
                                          ? 'Catat Agenda Masuk Pertama'
                                          : 'Catat Agenda Keluar Pertama'}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSearchQuery('');
                                        setUnitFilter('ALL');
                                        setSifatFilter('ALL');
                                        setStatusFilter('ALL');
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors"
                                    >
                                      Reset Pencarian &amp; Filter
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          filteredActiveList.map((surat) => {
                            const isCopied = copiedId === surat.id;
                            const [unitName, unitCode] = String(surat.unit_pengirim || '-').split(
                              '/'
                            );
                            const pihakText = isMasukView
                              ? surat.asal_surat
                              : surat.ditujukan_kepada;
                            const sifat = surat.sifat_surat || 'Biasa';
                            const status =
                              surat.status_surat || (isMasukView ? 'Diterima' : 'Draft');

                            return (
                              <tr
                                key={surat.id}
                                className="hover:bg-zinc-50/80 transition-colors align-top group"
                              >
                                <td className="py-2.5 px-3 font-mono text-xs font-bold text-zinc-900 tabular-nums whitespace-nowrap">
                                  #{surat.no_urut}
                                </td>
                                <td className="py-2.5 px-2.5 font-mono text-[11px] text-zinc-500 tabular-nums whitespace-nowrap">
                                  {formatTanggalIndo(surat.tgl_surat)}
                                </td>
                                <td className="py-2.5 px-2.5 whitespace-nowrap text-xs">
                                  <span className="font-medium text-zinc-900">{unitName}</span>
                                  {unitCode && (
                                    <span className="text-zinc-400 font-mono">/{unitCode}</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5">
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      onClick={() => handleCopyNomor(surat)}
                                      title="Klik untuk menyalin nomor surat"
                                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-zinc-900 hover:text-[#CD0B20] transition-colors whitespace-nowrap"
                                    >
                                      <span>{surat.nomor_surat}</span>
                                      {isCopied ? (
                                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                      ) : (
                                        <Copy className="w-3 h-3 text-zinc-300 group-hover:text-zinc-500 shrink-0" />
                                      )}
                                    </button>
                                    <div>
                                      <span
                                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getSifatBadgeClass(
                                          sifat
                                        )}`}
                                      >
                                        {sifat}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-2.5 text-xs text-zinc-800 max-w-[165px] leading-snug">
                                  {pihakText || '-'}
                                </td>
                                <td className="py-2.5 px-2.5 text-xs text-zinc-600 max-w-[235px] leading-snug">
                                  <p>{surat.perihal}</p>
                                  <div className="flex flex-wrap items-center gap-2 mt-1">
                                    {surat.lampiran && surat.lampiran !== '-' && (
                                      <span className="text-[10px] text-zinc-400">
                                        Lamp: {surat.lampiran}
                                      </span>
                                    )}
                                    {surat.berkas_url && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewAttachment({
                                            url: surat.berkas_url,
                                            name: surat.berkas_nama || 'Scan Surat',
                                            type: surat.berkas_tipe || '',
                                            nomorSurat: surat.nomor_surat,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#CD0B20] hover:underline"
                                      >
                                        <Paperclip className="w-3 h-3" aria-hidden="true" />
                                        <span>Lihat Scan</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2.5 whitespace-nowrap">
                                  {canManageCrud ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickCycleStatus(
                                          isMasukView ? 'masuk' : 'keluar',
                                          surat
                                        )
                                      }
                                      title="Klik untuk memperbarui status surat"
                                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${getStatusSuratBadgeClass(
                                        status
                                      )}`}
                                    >
                                      {status}
                                    </button>
                                  ) : (
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusSuratBadgeClass(
                                        status
                                      )}`}
                                    >
                                      {status}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                                    {isMasukView && canManageCrud && status === 'Diterima' && (
                                      <button
                                        type="button"
                                        onClick={() => handleForwardToKepsek(surat)}
                                        title="Teruskan ke Kepala Sekolah untuk didisposisikan"
                                        className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors whitespace-nowrap shrink-0"
                                      >
                                        <SendHorizontal className="w-3 h-3 shrink-0" />
                                        <span>Ke Kepsek</span>
                                      </button>
                                    )}
                                    {isMasukView && isKepsek && status === 'Diteruskan ke Kepsek' && (
                                      <button
                                        type="button"
                                        onClick={() => handleNavigate('meja-kepsek')}
                                        title="Buka di Meja Kepala Sekolah untuk beri disposisi"
                                        className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-semibold bg-red-50 text-[#CD0B20] border border-red-200 hover:bg-[#CD0B20] hover:text-white transition-colors whitespace-nowrap shrink-0"
                                      >
                                        <Award className="w-3 h-3 shrink-0" />
                                        <span>Beri Arahan</span>
                                      </button>
                                    )}
                                    {surat.berkas_url && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewAttachment({
                                            url: surat.berkas_url,
                                            name: surat.berkas_nama || 'Scan Surat',
                                            type: surat.berkas_tipe || '',
                                            nomorSurat: surat.nomor_surat,
                                          })
                                        }
                                        aria-label={`Lihat scan ${surat.nomor_surat}`}
                                        title="Pratinjau Scan Berkas"
                                        className="w-7 h-7 rounded-md text-zinc-500 hover:text-[#CD0B20] hover:bg-red-50 inline-flex items-center justify-center transition-colors shrink-0"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {isMasukView && canManageCrud && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenDisposisiFromSurat(surat)}
                                        aria-label={`Disposisi surat ${surat.nomor_surat}`}
                                        title="Buat Disposisi"
                                        className="w-7 h-7 rounded-md text-zinc-500 hover:text-amber-700 hover:bg-amber-50 inline-flex items-center justify-center transition-colors shrink-0"
                                      >
                                        <FileCheck2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {canManageCrud && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenEdit(isMasukView ? 'masuk' : 'keluar', surat)
                                          }
                                          aria-label={`Edit agenda ${surat.nomor_surat}`}
                                          title="Edit Agenda"
                                          className="w-7 h-7 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/70 inline-flex items-center justify-center transition-colors shrink-0"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              mode: isMasukView ? 'masuk' : 'keluar',
                                              item: surat,
                                            })
                                          }
                                          aria-label={`Hapus agenda ${surat.nomor_surat}`}
                                          title="Hapus Agenda"
                                          className="w-7 h-7 rounded-md text-zinc-500 hover:text-[#CD0B20] hover:bg-red-50 inline-flex items-center justify-center transition-colors shrink-0"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Baris Ringkasan Bawah Tabel */}
                  <div className="px-4 py-2.5 bg-[#FAFAFB] border-t border-zinc-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span className="tabular-nums">
                      Menampilkan <strong className="text-zinc-800">{filteredActiveList.length}</strong> dari{' '}
                      <strong className="text-zinc-800">{activeBookList.length}</strong>{' '}
                      {isMasukView ? 'agenda masuk' : 'agenda keluar'}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      Pegawai Aktif: {user?.nip} ({user?.unit})
                    </span>
                  </div>
                </section>
              </div>
            )}
          </main>

          {/* FOOTER WORKSPACE RINGKAS & PAS LAYAR (FILTER UNIT + MENU AGENDA + HAK CIPTA) */}
          <footer className="bg-white border-t border-zinc-200 px-4 sm:px-6 py-3.5">
            <div className="space-y-2.5">
              {/* Baris 1: Filter Cepat Unit + Menu Agenda (khusus Admin TU) */}
              {isAdminTU && (
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-semibold text-zinc-800 whitespace-nowrap">
                      Filter {footerTargetView === 'agenda-masuk' ? 'Agenda Masuk' : 'Agenda Keluar'}:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenBookUnit(footerTargetView, 'ALL')}
                      className={`transition-colors whitespace-nowrap ${
                        activeView === footerTargetView && unitFilter === 'ALL'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }`}
                    >
                      Semua ({footerTotalCount})
                    </button>
                    {UNIT_OPTIONS.map((unit) => {
                      const [name, code] = unit.split('/');
                      const count = footerUnitCounts[unit] || 0;
                      const isActive = activeView === footerTargetView && unitFilter === unit;
                      return (
                        <button
                          key={`ft-${unit}`}
                          type="button"
                          onClick={() => handleOpenBookUnit(footerTargetView, unit)}
                          title={`Filter ${name} (${unit})`}
                          className={`transition-colors whitespace-nowrap ${
                            isActive
                              ? 'text-[#CD0B20] font-semibold'
                              : 'text-zinc-500 hover:text-zinc-900'
                          }`}
                        >
                          {code} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pr-14">
                    <button
                      type="button"
                      onClick={() => handleNavigate('dashboard')}
                      className={
                        activeView === 'dashboard'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }
                    >
                      Dashboard
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenBookUnit('agenda-masuk', 'ALL')}
                      className={
                        activeView === 'agenda-masuk'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }
                    >
                      Agenda Masuk ({stats.totalMasuk})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenBookUnit('agenda-keluar', 'ALL')}
                      className={
                        activeView === 'agenda-keluar'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }
                    >
                      Agenda Keluar ({stats.totalKeluar})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('disposisi')}
                      className={
                        activeView === 'disposisi'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }
                    >
                      Disposisi ({disposisiList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('booking-fasilitas')}
                      className={
                        activeView === 'booking-fasilitas'
                          ? 'text-[#CD0B20] font-semibold'
                          : 'text-zinc-500 hover:text-zinc-900'
                      }
                    >
                      Booking ({bookingList.length})
                    </button>
                    <button
                      type="button"
                      onClick={onGoToLobby}
                      className="text-zinc-500 hover:text-zinc-900"
                    >
                      Home
                    </button>
                  </div>
                </div>
              )}

              {/* Baris 2: Identitas & Hak Cipta (diberi pr-14 agar tidak tertimpa tombol Asisten AI) */}
              <div className="pt-2 border-t border-zinc-100 pr-14 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span>
                  © 2026 SMK Telkom Purwokerto · Tata Usaha Persuratan · Jl. DI Panjaitan No. 128
                </span>
                <span className="font-mono text-zinc-500">
                  {isDemoMode ? demoBadgeLabel : 'Cloud Firestore Aktif'}
                </span>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Modal Tambah / Edit (Agenda Keluar & Agenda Masuk) */}
      <SuratModal
        isOpen={modalOpen}
        onClose={() => {
          if (!isSubmitting) {
            setModalOpen(false);
            setEditingSurat(null);
          }
        }}
        onSubmit={handleSaveSurat}
        initialData={editingSurat}
        suggestedNoUrut={
          modalMode === 'masuk' ? suggestedNoUrutMasuk : suggestedNoUrutKeluar
        }
        isSubmitting={isSubmitting}
        mode={modalMode}
        defaultUnit={unitFilter !== 'ALL' ? unitFilter : UNIT_OPTIONS[0]}
      />

      {/* Modal Pratinjau Scan / Lampiran Berkas Surat */}
      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1 w-full bg-[#CD0B20]" aria-hidden="true" />
            <div className="p-6 space-y-5">
              <div className="space-y-2">
                <h3
                  id="delete-modal-title"
                  className="font-display text-base font-bold text-zinc-900"
                >
                  Hapus {deleteTarget.mode === 'masuk' ? 'Agenda Masuk' : 'Agenda Keluar'}?
                </h3>
                <p className="text-sm text-zinc-600 leading-relaxed">
                  Anda akan menghapus data bernomor{' '}
                  <span className="font-mono font-semibold text-zinc-900">
                    {deleteTarget.item.nomor_surat}
                  </span>
                  . Tindakan ini bersifat permanen dan tidak dapat dibatalkan.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-xl transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-xl transition-colors disabled:opacity-60"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <span>Ya, Hapus</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ubah Password (Tersedia untuk Admin, Kepala Sekolah, dan Staf Unit) */}
      <ChangePasswordModal
        isOpen={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        user={user}
        onChangePassword={handleSelfChangePassword}
      />

      {/* Notifikasi Toast (Posisi kiri bawah agar tidak bertabrakan dengan Asisten AI) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] bg-white text-zinc-900 rounded-xl border border-zinc-200 shadow-lg px-4 py-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                toast.type === 'success' ? 'bg-emerald-500' : 'bg-[#CD0B20]'
              }`}
              aria-hidden="true"
            />
            <p className="text-sm leading-snug text-zinc-800 font-medium">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-zinc-400 hover:text-zinc-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
