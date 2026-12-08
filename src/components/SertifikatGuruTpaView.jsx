import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  JENIS_PELATIHAN_OPTIONS,
  KATEGORI_PEGAWAI_SERTIFIKAT,
  LINGKUP_SERTIFIKAT_OPTIONS,
  PERIODE_TRIWULAN_OPTIONS,
  STATUS_VERIFIKASI_SERTIFIKAT,
  TAHUN_PELATIHAN_OPTIONS,
} from '../data/sertifikatGuruSeed';
import { UNIT_OPTIONS } from '../firebase';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_INLINE_DATAURL_LENGTH = 850000;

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
  return `${day} ${bulan[Number(month) - 1] || month} ${year}`;
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file sertifikat.'));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Gagal memproses gambar sertifikat.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca gambar sertifikat.'));
    reader.readAsDataURL(file);
  });
}

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'Terverifikasi':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Perlu Revisi':
      return 'bg-red-50 text-[#CD0B20] border-red-200';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

export default function SertifikatGuruTpaView({
  user,
  sertifikatList = [],
  guruList = [],
  canCrud = false,
  isStafUnit = false,
  onCreateSertifikat,
  onUpdateSertifikat,
  onVerifySertifikat,
  onDeleteSertifikat,
  onPreviewAttachment,
  showToast,
}) {
  const [scopeTab, setScopeTab] = useState(isStafUnit ? 'saya' : 'semua'); // 'saya' | 'semua'
  const [searchQuery, setSearchQuery] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('ALL');
  const [triwulanFilter, setTriwulanFilter] = useState('ALL');
  const [tahunFilter, setTahunFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal Form (Tambah / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formError, setFormError] = useState('');
  const [fileError, setFileError] = useState('');
  const [formState, setFormState] = useState({
    nip: '',
    nama_pegawai: '',
    kategori_pegawai: 'Guru',
    unit_kerja: 'Kurikulum/KUR',
    jabatan_mapel: '',
    tahun: '2026',
    triwulan: 'TW IV',
    nama_pelatihan: '',
    jenis_pelatihan: JENIS_PELATIHAN_OPTIONS[0],
    penyelenggara: '',
    lingkup: 'Nasional',
    tgl_mulai: new Date().toISOString().slice(0, 10),
    tgl_selesai: new Date().toISOString().slice(0, 10),
    jumlah_jp: '16',
    nomor_sertifikat: '',
    keterangan: '',
    berkas_nama: '',
    berkas_tipe: '',
    berkas_url: null,
  });

  // Modal Detail & Verifikasi
  const [detailTarget, setDetailTarget] = useState(null);
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [verifyStatus, setVerifyStatus] = useState('Terverifikasi');
  const [verifyNote, setVerifyNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const matchedUserGuru = useMemo(() => {
    const nipKey = String(user?.nip || '').trim().toLowerCase();
    const namaKey = String(user?.nama || '').trim().toLowerCase();
    return (
      guruList.find((g) => nipKey && String(g.nip || '').trim().toLowerCase() === nipKey) ||
      guruList.find((g) => namaKey && String(g.nama || '').trim().toLowerCase() === namaKey) ||
      null
    );
  }, [guruList, user?.nip, user?.nama]);

  const isOwnedByCurrentUser = (item) => {
    const myNip = String(user?.nip || '').trim().toLowerCase();
    const myName = String(user?.nama || '').trim().toLowerCase();
    return (
      (myNip && String(item.nip || '').trim().toLowerCase() === myNip) ||
      (myNip && String(item.created_by_nip || '').trim().toLowerCase() === myNip) ||
      (myName && String(item.nama_pegawai || '').trim().toLowerCase() === myName)
    );
  };

  const myCertificates = useMemo(
    () => sertifikatList.filter((item) => isOwnedByCurrentUser(item)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sertifikatList, user?.nip, user?.nama]
  );

  const scopedList = useMemo(
    () => (scopeTab === 'saya' ? myCertificates : sertifikatList),
    [scopeTab, myCertificates, sertifikatList]
  );

  const summary = useMemo(() => {
    const base = scopedList;
    const total = base.length;
    const guruCount = base.filter((s) => s.kategori_pegawai === 'Guru').length;
    const tpaCount = base.filter((s) => s.kategori_pegawai === 'TPA').length;
    const totalJp = base.reduce((acc, s) => acc + (Number(s.jumlah_jp) || 0), 0);
    const verified = base.filter((s) => s.status_verifikasi === 'Terverifikasi').length;
    const pending = base.filter(
      (s) => !s.status_verifikasi || s.status_verifikasi === 'Menunggu Verifikasi'
    ).length;
    return { total, guruCount, tpaCount, totalJp, verified, pending };
  }, [scopedList]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedList.filter((item) => {
      if (kategoriFilter !== 'ALL' && item.kategori_pegawai !== kategoriFilter) return false;
      if (triwulanFilter !== 'ALL' && item.triwulan !== triwulanFilter) return false;
      if (tahunFilter !== 'ALL' && String(item.tahun) !== tahunFilter) return false;
      const st = item.status_verifikasi || 'Menunggu Verifikasi';
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        String(item.nama_pegawai || '').toLowerCase().includes(q) ||
        String(item.nip || '').toLowerCase().includes(q) ||
        String(item.nama_pelatihan || '').toLowerCase().includes(q) ||
        String(item.penyelenggara || '').toLowerCase().includes(q) ||
        String(item.nomor_sertifikat || '').toLowerCase().includes(q)
      );
    });
  }, [scopedList, searchQuery, kategoriFilter, triwulanFilter, tahunFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError('');
    setFileError('');
    const defaultKategori =
      matchedUserGuru &&
      String(matchedUserGuru.profesi || '').toLowerCase().includes('administrasi')
        ? 'TPA'
        : 'Guru';
    setFormState({
      nip: user?.nip || '',
      nama_pegawai: user?.nama || '',
      kategori_pegawai: defaultKategori,
      unit_kerja: user?.unit || 'Kurikulum/KUR',
      jabatan_mapel: matchedUserGuru?.profesi || '',
      tahun: '2026',
      triwulan: 'TW IV',
      nama_pelatihan: '',
      jenis_pelatihan: JENIS_PELATIHAN_OPTIONS[0],
      penyelenggara: '',
      lingkup: 'Nasional',
      tgl_mulai: new Date().toISOString().slice(0, 10),
      tgl_selesai: new Date().toISOString().slice(0, 10),
      jumlah_jp: '16',
      nomor_sertifikat: '',
      keterangan: '',
      berkas_nama: '',
      berkas_tipe: '',
      berkas_url: null,
    });
    setFormOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormError('');
    setFileError('');
    setFormState({
      nip: item.nip || '',
      nama_pegawai: item.nama_pegawai || '',
      kategori_pegawai: item.kategori_pegawai || 'Guru',
      unit_kerja: item.unit_kerja || 'Kurikulum/KUR',
      jabatan_mapel: item.jabatan_mapel || '',
      tahun: String(item.tahun || '2026'),
      triwulan: item.triwulan || 'TW IV',
      nama_pelatihan: item.nama_pelatihan || '',
      jenis_pelatihan: item.jenis_pelatihan || JENIS_PELATIHAN_OPTIONS[0],
      penyelenggara: item.penyelenggara || '',
      lingkup: item.lingkup || 'Nasional',
      tgl_mulai: item.tgl_mulai || new Date().toISOString().slice(0, 10),
      tgl_selesai: item.tgl_selesai || item.tgl_mulai || new Date().toISOString().slice(0, 10),
      jumlah_jp: String(item.jumlah_jp ?? ''),
      nomor_sertifikat: item.nomor_sertifikat || '',
      keterangan: item.keterangan || '',
      berkas_nama: item.berkas_nama || '',
      berkas_tipe: item.berkas_tipe || '',
      berkas_url: item.berkas_url || null,
    });
    setFormOpen(true);
  };

  const handleSelectPegawaiPreset = (guruId) => {
    const found = guruList.find((g) => g.id === guruId);
    if (!found) return;
    setFormState((prev) => ({
      ...prev,
      nip: found.nip || prev.nip,
      nama_pegawai: found.nama || prev.nama_pegawai,
      jabatan_mapel: found.profesi || prev.jabatan_mapel,
    }));
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    setFileError('');
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError('Ukuran file sertifikat melebihi batas maksimal 10 MB.');
      event.target.value = '';
      return;
    }

    try {
      let dataUrl = null;
      if (file.type.startsWith('image/')) {
        const raw = await readFileAsDataUrl(file);
        if (raw.length <= MAX_INLINE_DATAURL_LENGTH) {
          dataUrl = raw;
        } else {
          const compressed = await compressImageToDataUrl(file);
          if (compressed.length <= MAX_INLINE_DATAURL_LENGTH) {
            dataUrl = compressed;
          }
        }
      } else if (file.type === 'application/pdf') {
        const raw = await readFileAsDataUrl(file);
        if (raw.length <= MAX_INLINE_DATAURL_LENGTH) {
          dataUrl = raw;
        }
      }
      setFormState((prev) => ({
        ...prev,
        berkas_nama: file.name.slice(0, 180),
        berkas_tipe: (file.type || 'application/octet-stream').slice(0, 80),
        berkas_url: dataUrl,
      }));
    } catch (err) {
      console.error('Gagal membaca berkas sertifikat:', err);
      setFileError('Gagal membaca file sertifikat. Coba unggah ulang file PDF/JPG/PNG.');
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setFormError('');

    if (!formState.nama_pegawai.trim()) {
      setFormError('Nama lengkap Guru / TPA wajib diisi.');
      return;
    }
    if (!formState.nama_pelatihan.trim()) {
      setFormError('Nama pelatihan / kegiatan sertifikat wajib diisi.');
      return;
    }
    if (!formState.penyelenggara.trim()) {
      setFormError('Lembaga penyelenggara wajib diisi.');
      return;
    }
    if (!formState.tgl_mulai) {
      setFormError('Tanggal mulai pelaksanaan wajib diisi.');
      return;
    }
    const jpVal = Number(formState.jumlah_jp);
    if (Number.isNaN(jpVal) || jpVal < 0) {
      setFormError('Jumlah Jam Pelajaran (JP) harus berupa angka valid.');
      return;
    }

    const payload = {
      nip: formState.nip.trim() || user?.nip || '-',
      nama_pegawai: formState.nama_pegawai.trim(),
      kategori_pegawai: formState.kategori_pegawai,
      unit_kerja: formState.unit_kerja,
      jabatan_mapel: formState.jabatan_mapel.trim() || '-',
      tahun: formState.tahun,
      triwulan: formState.triwulan,
      nama_pelatihan: formState.nama_pelatihan.trim(),
      jenis_pelatihan: formState.jenis_pelatihan,
      penyelenggara: formState.penyelenggara.trim(),
      lingkup: formState.lingkup,
      tgl_mulai: formState.tgl_mulai,
      tgl_selesai: formState.tgl_selesai || formState.tgl_mulai,
      jumlah_jp: jpVal,
      nomor_sertifikat: formState.nomor_sertifikat.trim() || '-',
      keterangan: formState.keterangan.trim(),
      berkas_nama: formState.berkas_nama || '',
      berkas_tipe: formState.berkas_tipe || '',
      berkas_url: formState.berkas_url || null,
    };

    if (editingItem) {
      onUpdateSertifikat(editingItem.id, payload);
    } else {
      onCreateSertifikat(payload);
    }
    setFormOpen(false);
    setEditingItem(null);
  };

  const openVerifyModal = (item) => {
    setVerifyTarget(item);
    setVerifyStatus(item.status_verifikasi || 'Terverifikasi');
    setVerifyNote(item.catatan_verifikasi || '');
  };

  const handleSaveVerify = (e) => {
    e.preventDefault();
    if (!verifyTarget) return;
    onVerifySertifikat(verifyTarget.id, {
      status_verifikasi: verifyStatus,
      catatan_verifikasi: verifyNote.trim(),
    });
    setVerifyTarget(null);
  };

  const handleExportCsv = () => {
    const headers = [
      'No',
      'NIP',
      'Nama Pegawai',
      'Kategori',
      'Unit Kerja',
      'Jabatan / Mapel',
      'Tahun',
      'Triwulan',
      'Nama Pelatihan / Sertifikat',
      'Jenis Pelatihan',
      'Penyelenggara',
      'Lingkup',
      'Tanggal Mulai',
      'Tanggal Selesai',
      'Jumlah JP',
      'Nomor Sertifikat',
      'Berkas',
      'Status Verifikasi',
      'Catatan Verifikasi',
    ];
    const rows = filteredList.map((s, idx) =>
      [
        idx + 1,
        s.nip,
        s.nama_pegawai,
        s.kategori_pegawai,
        s.unit_kerja,
        s.jabatan_mapel,
        s.tahun,
        s.triwulan,
        s.nama_pelatihan,
        s.jenis_pelatihan,
        s.penyelenggara,
        s.lingkup,
        s.tgl_mulai,
        s.tgl_selesai,
        s.jumlah_jp,
        s.nomor_sertifikat,
        s.berkas_nama || '-',
        s.status_verifikasi || 'Menunggu Verifikasi',
        s.catatan_verifikasi || '-',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Sertifikat_Guru_TPA_${tahunFilter === 'ALL' ? 'Semua' : tahunFilter}_${
      triwulanFilter === 'ALL' ? 'SemuaTW' : triwulanFilter.replace(/\s+/g, '')
    }.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast?.('success', `Berhasil mengekspor ${filteredList.length} data sertifikat ke CSV.`);
  };

  const handlePrintReport = () => {
    const totalJpFiltered = filteredList.reduce((acc, s) => acc + (Number(s.jumlah_jp) || 0), 0);
    const periodeLabel = `${triwulanFilter === 'ALL' ? 'Semua Triwulan' : triwulanFilter} · Tahun ${
      tahunFilter === 'ALL' ? '2026' : tahunFilter
    }`;

    const rowsHtml = filteredList
      .map(
        (s, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td><strong>${escapeHtml(s.nama_pegawai)}</strong><br/><span style="font-size:10px;color:#52525b;">NIP: ${escapeHtml(
          s.nip
        )} · ${escapeHtml(s.kategori_pegawai)}</span></td>
          <td>${escapeHtml(s.nama_pelatihan)}<br/><span style="font-size:10px;color:#52525b;">${escapeHtml(
          s.jenis_pelatihan
        )} (${escapeHtml(s.lingkup)})</span></td>
          <td>${escapeHtml(s.penyelenggara)}</td>
          <td style="text-align:center;white-space:nowrap;">${escapeHtml(s.triwulan)} ${escapeHtml(
          s.tahun
        )}<br/><span style="font-size:10px;color:#52525b;">${escapeHtml(
          formatTanggalIndo(s.tgl_mulai)
        )}</span></td>
          <td style="text-align:right;font-weight:600;">${Number(s.jumlah_jp) || 0} JP</td>
          <td style="text-align:center;">${escapeHtml(s.status_verifikasi || 'Menunggu')}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Rekap Sertifikat Pelatihan Guru & TPA — SMK Telkom Purwokerto</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: Arial, sans-serif; color: #18181b; font-size: 11px; margin: 0; }
    .header { text-align: center; border-bottom: 2px solid #18181b; padding-bottom: 8px; margin-bottom: 14px; }
    .header h1 { margin: 0; font-size: 15px; letter-spacing: 0.4px; }
    .header p { margin: 3px 0 0; font-size: 11px; color: #3f3f46; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d4d4d8; padding: 6px 7px; vertical-align: top; }
    th { background: #f4f4f5; text-align: left; font-size: 10.5px; }
    tfoot td { background: #fafafa; font-weight: 700; }
    .sign-wrap { margin-top: 24px; display: flex; justify-content: flex-end; }
    .sign-box { width: 250px; text-align: left; font-size: 11px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>REKAPITULASI SERTIFIKAT PELATIHAN GURU &amp; TPA</h1>
    <p>SMK TELKOM PURWOKERTO · Periode: ${escapeHtml(periodeLabel)}</p>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:28px;text-align:center;">No</th>
        <th style="width:190px;">Nama Pegawai &amp; Kategori</th>
        <th>Nama Pelatihan / Sertifikasi</th>
        <th style="width:165px;">Penyelenggara</th>
        <th style="width:95px;text-align:center;">Periode</th>
        <th style="width:55px;text-align:right;">JP</th>
        <th style="width:95px;text-align:center;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" style="text-align:center;padding:16px;">Belum ada data sertifikat.</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="5" style="text-align:right;">TOTAL (${filteredList.length} Sertifikat)</td>
        <td style="text-align:right;">${totalJpFiltered} JP</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
  <div class="sign-wrap">
    <div class="sign-box">
      <p style="margin:0;">Purwokerto, ${new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })}</p>
      <p style="margin:2px 0 54px;">Kepala SMK Telkom Purwokerto,</p>
      <p style="margin:0;font-weight:700;text-decoration:underline;">ARIS PUJI SANTOSO, S.Kom., M.M.</p>
      <p style="margin:2px 0 0;font-size:10px;color:#52525b;">NIP. 07790022</p>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      window.setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }, 250);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Aksi Utama */}
      <section className="bg-white rounded-2xl border border-zinc-200/90 overflow-hidden">
        <div className="h-1 w-full bg-[#CD0B20]" aria-hidden="true" />
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#CD0B20]">
              Pelaporan Kompetensi &amp; Pelatihan Triwulanan · SMK Telkom Purwokerto
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950">
              Pengelolaan Sertifikat Guru &amp; TPA
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 max-w-2xl">
              Pendataan, unggah berkas sertifikat pelatihan/bimtek/BNSP Bapak/Ibu Guru dan TPA per
              triwulan (TW I–TW IV) beserta verifikasi SDM &amp; Tata Usaha.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ekspor CSV</span>
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cetak Rekap</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{isStafUnit ? 'Unggah Sertifikat' : 'Tambah Sertifikat'}</span>
            </button>
          </div>
        </div>

        {/* KPI Strip 4 Kolom */}
        <div className="grid grid-cols-2 xl:grid-cols-4 border-t border-zinc-200 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 bg-zinc-50/50">
          <div className="px-4 sm:px-5 py-3">
            <p className="text-[11px] text-zinc-500">
              {scopeTab === 'saya' ? 'Sertifikat Saya' : 'Total Sertifikat'}
            </p>
            <p className="font-display text-xl font-bold text-zinc-950 tabular-nums mt-0.5">
              {summary.total}
            </p>
            <p className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
              Guru: {summary.guruCount} · TPA: {summary.tpaCount}
            </p>
          </div>
          <div className="px-4 sm:px-5 py-3">
            <p className="text-[11px] text-zinc-500">Akumulasi Jam Pelajaran</p>
            <p className="font-display text-xl font-bold text-zinc-950 tabular-nums mt-0.5">
              {summary.totalJp} <span className="text-xs font-semibold text-zinc-500">JP</span>
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">Total durasi pelatihan tercatat</p>
          </div>
          <div className="px-4 sm:px-5 py-3">
            <p className="text-[11px] text-zinc-500">Terverifikasi TU</p>
            <p className="font-display text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
              {summary.verified}
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">Siap rekap laporan triwulan</p>
          </div>
          <div className="px-4 sm:px-5 py-3">
            <p className="text-[11px] text-zinc-500">Menunggu Verifikasi</p>
            <p className="font-display text-xl font-bold text-amber-700 tabular-nums mt-0.5">
              {summary.pending}
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">Perlu pengecekan admin</p>
          </div>
        </div>
      </section>

      {/* Tab Lingkup + Filter Toolbar + Tabel */}
      <section className="bg-white rounded-2xl border border-zinc-200/90 overflow-hidden">
        {/* Baris 1: Switcher Saya vs Rekap Sekolah & Filter Cepat Triwulan */}
        <div className="px-4 py-3 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
            <button
              type="button"
              onClick={() => setScopeTab('saya')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                scopeTab === 'saya'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Sertifikat Saya ({myCertificates.length})
            </button>
            <button
              type="button"
              onClick={() => setScopeTab('semua')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                scopeTab === 'semua'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Rekap Semua Guru &amp; TPA ({sertifikatList.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {['ALL', ...PERIODE_TRIWULAN_OPTIONS].map((tw) => (
              <button
                key={tw}
                type="button"
                onClick={() => setTriwulanFilter(tw)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  triwulanFilter === tw
                    ? 'bg-[#CD0B20] text-white'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80'
                }`}
              >
                {tw === 'ALL' ? 'Semua TW' : tw}
              </button>
            ))}
          </div>
        </div>

        {/* Baris 2: Pencarian & Dropdown Filter */}
        <div className="px-4 py-2.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama guru/TPA, pelatihan, penyelenggara, no sertifikat..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none"
              />
            </div>

            <select
              value={kategoriFilter}
              onChange={(e) => setKategoriFilter(e.target.value)}
              aria-label="Filter kategori pegawai"
              className="h-9 px-2.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none cursor-pointer"
            >
              <option value="ALL">Semua Kategori</option>
              {KATEGORI_PEGAWAI_SERTIFIKAT.map((kat) => (
                <option key={kat} value={kat}>
                  {kat}
                </option>
              ))}
            </select>

            <select
              value={tahunFilter}
              onChange={(e) => setTahunFilter(e.target.value)}
              aria-label="Filter tahun pelatihan"
              className="h-9 px-2.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none cursor-pointer"
            >
              <option value="ALL">Semua Tahun</option>
              {TAHUN_PELATIHAN_OPTIONS.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter status verifikasi"
              className="h-9 px-2.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              {STATUS_VERIFIKASI_SERTIFIKAT.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
            {filteredList.length} sertifikat
          </span>
        </div>

        {/* Tabel Data Sertifikat */}
        {filteredList.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-xl bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
              <Award className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="font-display text-base font-bold text-zinc-900">
              {scopeTab === 'saya'
                ? 'Anda Belum Mengunggah Sertifikat'
                : 'Tidak Ada Data Sertifikat yang Cocok'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Klik tombol <strong>{isStafUnit ? 'Unggah Sertifikat' : 'Tambah Sertifikat'}</strong>{' '}
              untuk melaporkan kegiatan pelatihan, workshop, bimtek, atau sertifikasi kompetensi.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors mt-1"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Unggah Sertifikat Pertama</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-semibold text-zinc-500">
                  <th className="py-2.5 pl-4 pr-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Pegawai (Guru / TPA)</th>
                  <th className="py-2.5 px-3 min-w-[260px]">Pelatihan &amp; Penyelenggara</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Periode</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Durasi</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs">
                {filteredList.map((item, idx) => {
                  const status = item.status_verifikasi || 'Menunggu Verifikasi';
                  const owned = isOwnedByCurrentUser(item);
                  const canEditRow = canCrud || (owned && status !== 'Terverifikasi');
                  const canDeleteRow = canCrud || (owned && status !== 'Terverifikasi');

                  return (
                    <tr key={item.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 pl-4 pr-3 text-center font-mono text-zinc-400 tabular-nums align-top">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-semibold text-zinc-950 leading-snug">
                          {item.nama_pegawai}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          <span className="font-mono">{item.nip}</span> · {item.kategori_pegawai} ·{' '}
                          {String(item.unit_kerja || '-').split('/')[0]}
                        </p>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-semibold text-zinc-900 leading-snug">
                          {item.nama_pelatihan}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {item.penyelenggara} · {item.lingkup}
                        </p>
                        {item.berkas_nama && (
                          <button
                            type="button"
                            onClick={() => {
                              if (item.berkas_url && onPreviewAttachment) {
                                onPreviewAttachment({
                                  name: item.berkas_nama,
                                  type: item.berkas_tipe || 'application/octet-stream',
                                  dataUrl: item.berkas_url,
                                  subtitle: `${item.nama_pegawai} · ${item.triwulan} ${item.tahun}`,
                                });
                              } else {
                                setDetailTarget(item);
                              }
                            }}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#CD0B20] hover:underline"
                          >
                            <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate max-w-[220px]">{item.berkas_nama}</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <p className="font-semibold text-zinc-900 font-mono tabular-nums">
                          {item.triwulan} {item.tahun}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                          {formatTanggalIndo(item.tgl_mulai)}
                        </p>
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap font-mono font-semibold text-zinc-900 tabular-nums">
                        {Number(item.jumlah_jp) || 0} JP
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${getStatusBadgeClass(
                            status
                          )}`}
                        >
                          {status === 'Terverifikasi' ? (
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          ) : status === 'Perlu Revisi' ? (
                            <AlertCircle className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Clock className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{status}</span>
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(item)}
                            title="Lihat detail sertifikat"
                            className="w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 inline-flex items-center justify-center transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canCrud && (
                            <button
                              type="button"
                              onClick={() => openVerifyModal(item)}
                              title="Verifikasi sertifikat"
                              className="w-8 h-8 rounded-lg text-emerald-700 hover:bg-emerald-50 inline-flex items-center justify-center transition-colors"
                            >
                              <ShieldCheck className="w-4 h-4" />
                            </button>
                          )}

                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              title="Ubah data sertifikat"
                              className="w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 inline-flex items-center justify-center transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canDeleteRow &&
                            (confirmDeleteId === item.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteSertifikat(item);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 h-7 rounded-md text-[11px] font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] transition-colors"
                              >
                                Hapus?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="Hapus sertifikat"
                                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-[#CD0B20] hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ==================== MODAL TAMBAH / EDIT SERTIFIKAT ==================== */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-sertifikat-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="modal-sertifikat-title"
                  className="font-display text-base sm:text-lg font-bold text-zinc-950"
                >
                  {editingItem ? 'Edit Data Sertifikat Guru / TPA' : 'Unggah Sertifikat Pelatihan Guru & TPA'}
                </h2>
                <p className="text-xs text-zinc-500">
                  Isi data pelatihan sesuai sertifikat resmi untuk rekap triwulanan sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="overflow-y-auto p-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#CD0B20] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Preset Cepat Pegawai khusus Admin */}
              {canCrud && guruList.length > 0 && (
                <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                  <label
                    htmlFor="preset-guru-select"
                    className="block text-[11px] font-semibold text-zinc-700 mb-1"
                  >
                    Pilih Cepat dari Data Induk Guru (Opsional)
                  </label>
                  <select
                    id="preset-guru-select"
                    defaultValue=""
                    onChange={(e) => handleSelectPegawaiPreset(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    <option value="">-- Pilih guru untuk mengisi Nama &amp; NIP otomatis --</option>
                    {guruList.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nama} {g.nip ? `(${g.nip})` : ''} — {g.profesi}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Kategori Pegawai <span className="text-[#CD0B20]">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {KATEGORI_PEGAWAI_SERTIFIKAT.map((kat) => (
                      <button
                        key={kat}
                        type="button"
                        onClick={() => setFormState((p) => ({ ...p, kategori_pegawai: kat }))}
                        className={`h-9 rounded-lg text-xs font-semibold border transition-colors ${
                          formState.kategori_pegawai === kat
                            ? 'bg-red-50 border-[#CD0B20] text-[#CD0B20]'
                            : 'bg-white border-zinc-300 text-zinc-600 hover:bg-zinc-50'
                        }`}
                      >
                        {kat}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    NIP / ID Pegawai
                  </label>
                  <input
                    type="text"
                    value={formState.nip}
                    onChange={(e) => setFormState((p) => ({ ...p, nip: e.target.value }))}
                    readOnly={!canCrud && Boolean(user?.nip)}
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none read-only:bg-zinc-50"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Nama Lengkap &amp; Gelar <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.nama_pegawai}
                    onChange={(e) => setFormState((p) => ({ ...p, nama_pegawai: e.target.value }))}
                    placeholder="Contoh: Sutri Aniroh, S.Kom"
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Unit Kerja
                  </label>
                  <select
                    value={formState.unit_kerja}
                    onChange={(e) => setFormState((p) => ({ ...p, unit_kerja: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Mata Pelajaran / Jabatan
                  </label>
                  <input
                    type="text"
                    value={formState.jabatan_mapel}
                    onChange={(e) => setFormState((p) => ({ ...p, jabatan_mapel: e.target.value }))}
                    placeholder="Contoh: Guru Produktif PPLG / Staf Keuangan"
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Periode Triwulan <span className="text-[#CD0B20]">*</span>
                  </label>
                  <select
                    value={formState.triwulan}
                    onChange={(e) => setFormState((p) => ({ ...p, triwulan: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {PERIODE_TRIWULAN_OPTIONS.map((tw) => (
                      <option key={tw} value={tw}>
                        {tw}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Tahun <span className="text-[#CD0B20]">*</span>
                  </label>
                  <select
                    value={formState.tahun}
                    onChange={(e) => setFormState((p) => ({ ...p, tahun: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {TAHUN_PELATIHAN_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Nama Pelatihan / Sertifikasi / Kegiatan <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.nama_pelatihan}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, nama_pelatihan: e.target.value }))
                    }
                    placeholder="Contoh: Upskilling Industri Cloud Computing / Bimtek Kurikulum"
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Jenis Pelatihan <span className="text-[#CD0B20]">*</span>
                  </label>
                  <select
                    value={formState.jenis_pelatihan}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, jenis_pelatihan: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {JENIS_PELATIHAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Lingkup / Skala <span className="text-[#CD0B20]">*</span>
                  </label>
                  <select
                    value={formState.lingkup}
                    onChange={(e) => setFormState((p) => ({ ...p, lingkup: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {LINGKUP_SERTIFIKAT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Penyelenggara / Lembaga Penerbit <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.penyelenggara}
                    onChange={(e) => setFormState((p) => ({ ...p, penyelenggara: e.target.value }))}
                    placeholder="Contoh: Yayasan Pendidikan Telkom / Kemendikdasmen / BNSP"
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Tanggal Mulai <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="date"
                    value={formState.tgl_mulai}
                    onChange={(e) => setFormState((p) => ({ ...p, tgl_mulai: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    value={formState.tgl_selesai}
                    onChange={(e) => setFormState((p) => ({ ...p, tgl_selesai: e.target.value }))}
                    className="w-full h-9 px-3 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Jumlah Jam Pelajaran (JP) <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formState.jumlah_jp}
                    onChange={(e) => setFormState((p) => ({ ...p, jumlah_jp: e.target.value }))}
                    placeholder="Contoh: 32"
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Nomor Sertifikat
                  </label>
                  <input
                    type="text"
                    value={formState.nomor_sertifikat}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, nomor_sertifikat: e.target.value }))
                    }
                    placeholder="Contoh: SERT/YPT/2026/0012"
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>

                {/* Upload File Sertifikat */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Upload File Sertifikat (PDF / JPG / PNG, maks. 10 MB)
                  </label>
                  {formState.berkas_nama ? (
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-semibold text-zinc-900 truncate">
                          {formState.berkas_nama}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({
                            ...p,
                            berkas_nama: '',
                            berkas_tipe: '',
                            berkas_url: null,
                          }))
                        }
                        className="text-xs font-semibold text-[#CD0B20] hover:underline shrink-0"
                      >
                        Ganti File
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 border-dashed border-zinc-300 hover:border-[#CD0B20] hover:bg-red-50/30 cursor-pointer transition-colors text-center">
                      <Upload className="w-4 h-4 text-zinc-500" aria-hidden="true" />
                      <span className="text-xs font-semibold text-zinc-800">
                        Klik untuk unggah file sertifikat
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Format PDF, JPG, atau PNG (maks. {formatBytes(MAX_UPLOAD_BYTES)})
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>
                  )}
                  {fileError && (
                    <p className="text-[11px] text-[#CD0B20] mt-1">{fileError}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Keterangan Tambahan (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={formState.keterangan}
                    onChange={(e) => setFormState((p) => ({ ...p, keterangan: e.target.value }))}
                    placeholder="Catatan singkat materi/hasil pelatihan atau masa berlaku sertifikat..."
                    className="w-full p-2.5 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none resize-y"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="h-9 px-4 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Simpan Sertifikat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL DETAIL SERTIFIKAT ==================== */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-detail-sertif-title"
        >
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="modal-detail-sertif-title"
                  className="font-display text-base font-bold text-zinc-950"
                >
                  Detail Sertifikat Pelatihan
                </h2>
                <p className="text-xs text-zinc-500">
                  {detailTarget.triwulan} {detailTarget.tahun} · {detailTarget.kategori_pegawai}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Tutup detail"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <p className="text-[11px] text-zinc-400">Nama Pelatihan / Sertifikasi</p>
                <p className="text-sm font-bold text-zinc-950 mt-0.5">
                  {detailTarget.nama_pelatihan}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100">
                <div>
                  <p className="text-[11px] text-zinc-400">Nama Pegawai</p>
                  <p className="font-semibold text-zinc-900">{detailTarget.nama_pegawai}</p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">NIP / Kategori</p>
                  <p className="font-mono text-zinc-900">
                    {detailTarget.nip} · {detailTarget.kategori_pegawai}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Unit Kerja</p>
                  <p className="text-zinc-800">{detailTarget.unit_kerja}</p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Jabatan / Mapel</p>
                  <p className="text-zinc-800">{detailTarget.jabatan_mapel || '-'}</p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Penyelenggara</p>
                  <p className="text-zinc-800">{detailTarget.penyelenggara}</p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Jenis &amp; Lingkup</p>
                  <p className="text-zinc-800">
                    {detailTarget.jenis_pelatihan} ({detailTarget.lingkup})
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Tanggal Pelaksanaan</p>
                  <p className="text-zinc-800 tabular-nums">
                    {formatTanggalIndo(detailTarget.tgl_mulai)}
                    {detailTarget.tgl_selesai && detailTarget.tgl_selesai !== detailTarget.tgl_mulai
                      ? ` – ${formatTanggalIndo(detailTarget.tgl_selesai)}`
                      : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-zinc-400">Durasi &amp; No Sertifikat</p>
                  <p className="font-mono text-zinc-900 tabular-nums">
                    {Number(detailTarget.jumlah_jp) || 0} JP · {detailTarget.nomor_sertifikat || '-'}
                  </p>
                </div>
              </div>

              {detailTarget.keterangan && (
                <div className="pt-2 border-t border-zinc-100">
                  <p className="text-[11px] text-zinc-400">Keterangan</p>
                  <p className="text-zinc-700 mt-0.5 leading-relaxed">{detailTarget.keterangan}</p>
                </div>
              )}

              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-1">
                <p className="text-[11px] text-zinc-500">
                  Status Verifikasi:{' '}
                  <strong className="text-zinc-900">
                    {detailTarget.status_verifikasi || 'Menunggu Verifikasi'}
                  </strong>
                </p>
                {detailTarget.catatan_verifikasi && (
                  <p className="text-zinc-700">Catatan: {detailTarget.catatan_verifikasi}</p>
                )}
              </div>

              {detailTarget.berkas_nama && (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-zinc-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-4 h-4 text-[#CD0B20] shrink-0" aria-hidden="true" />
                    <span className="font-medium text-zinc-900 truncate">
                      {detailTarget.berkas_nama}
                    </span>
                  </div>
                  {detailTarget.berkas_url && onPreviewAttachment ? (
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewAttachment({
                          name: detailTarget.berkas_nama,
                          type: detailTarget.berkas_tipe || 'application/octet-stream',
                          dataUrl: detailTarget.berkas_url,
                          subtitle: `${detailTarget.nama_pegawai} · ${detailTarget.triwulan} ${detailTarget.tahun}`,
                        })
                      }
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg whitespace-nowrap"
                    >
                      Pratinjau File
                    </button>
                  ) : (
                    <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                      Arsip tercatat
                    </span>
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                {canCrud && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      openVerifyModal(target);
                    }}
                    className="h-9 px-3.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                  >
                    Verifikasi
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL VERIFIKASI (KHUSUS SUPER ADMIN) ==================== */}
      {verifyTarget && canCrud && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-verify-sertif-title"
        >
          <form
            onSubmit={handleSaveVerify}
            className="bg-white rounded-2xl border border-zinc-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <h2 id="modal-verify-sertif-title" className="font-display text-base font-bold text-zinc-950">
                Verifikasi Sertifikat
              </h2>
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                aria-label="Tutup modal verifikasi"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                <p className="font-bold text-zinc-900">{verifyTarget.nama_pegawai}</p>
                <p className="text-zinc-600 mt-0.5">{verifyTarget.nama_pelatihan}</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  Status Verifikasi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {STATUS_VERIFIKASI_SERTIFIKAT.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setVerifyStatus(st)}
                      className={`px-2 py-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                        verifyStatus === st
                          ? 'bg-red-50 border-[#CD0B20] text-[#CD0B20]'
                          : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  Catatan Admin TU / SDM (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Contoh: Berkas lengkap & valid, atau mohon unggah ulang halaman JP sertifikat."
                  className="w-full p-2.5 text-xs bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none resize-y"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg"
                >
                  Simpan Verifikasi
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
