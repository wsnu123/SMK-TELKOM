import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  PIMPINAN_OPTIONS,
  SIFAT_SURAT_OPTIONS,
  STATUS_DISPOSISI_OPTIONS,
  UNIT_OPTIONS,
} from '../firebase';

const QUICK_INSTRUCTIONS = [
  'Tindak lanjuti segera',
  'Koordinasikan dengan unit terkait',
  'Hadiri / wakili pimpinan',
  'Buat surat balasan resmi',
  'Arsipkan sebagai dokumen referensi',
];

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

function getDefaultDeadline() {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function getSifatBadgeClass(sifat) {
  switch (sifat) {
    case 'Segera':
      return 'bg-red-50 text-[#CD0B20] border-red-200';
    case 'Penting':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Rahasia':
      return 'bg-zinc-900 text-white border-zinc-900';
    default:
      return 'bg-zinc-100 text-zinc-600 border-zinc-200';
  }
}

export default function DisposisiView({
  disposisiList,
  suratMasukList,
  loading,
  prefillSurat,
  onClearPrefill,
  onCreateDisposisi,
  onUpdateDisposisiStatus,
  onDeleteDisposisi,
  onNavigateDashboard,
  canCrud = true,
}) {
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    surat_masuk_id: '',
    nomor_surat: '',
    asal_surat: '',
    perihal: '',
    dari_pimpinan: PIMPINAN_OPTIONS[0],
    tujuan_unit: UNIT_OPTIONS[0],
    instruksi: '',
    sifat_disposisi: 'Penting',
    tenggat_waktu: getDefaultDeadline(),
    status_disposisi: 'Menunggu',
  });

  // Otomatis buka modal ketika dipicu dari tombol "Disposisi" pada tabel Agenda Masuk
  useEffect(() => {
    if (!prefillSurat) return;
    setForm({
      surat_masuk_id: prefillSurat.id || '',
      nomor_surat: prefillSurat.nomor_surat || '',
      asal_surat: prefillSurat.asal_surat || '',
      perihal: prefillSurat.perihal || '',
      dari_pimpinan: PIMPINAN_OPTIONS[0],
      tujuan_unit: UNIT_OPTIONS.includes(prefillSurat.unit_pengirim)
        ? prefillSurat.unit_pengirim
        : UNIT_OPTIONS[0],
      instruksi: '',
      sifat_disposisi: prefillSurat.sifat_surat || 'Penting',
      tenggat_waktu: getDefaultDeadline(),
      status_disposisi: 'Menunggu',
    });
    setFormError('');
    setModalOpen(true);
  }, [prefillSurat]);

  const stats = useMemo(() => {
    const menunggu = disposisiList.filter((d) => d.status_disposisi === 'Menunggu').length;
    const diproses = disposisiList.filter((d) => d.status_disposisi === 'Diproses').length;
    const selesai = disposisiList.filter((d) => d.status_disposisi === 'Selesai').length;
    return { total: disposisiList.length, menunggu, diproses, selesai };
  }, [disposisiList]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return disposisiList.filter((d) => {
      if (unitFilter !== 'ALL' && d.tujuan_unit !== unitFilter) return false;
      if (statusFilter !== 'ALL' && d.status_disposisi !== statusFilter) return false;
      if (!q) return true;
      return (
        String(d.nomor_surat || '').toLowerCase().includes(q) ||
        String(d.asal_surat || '').toLowerCase().includes(q) ||
        String(d.perihal || '').toLowerCase().includes(q) ||
        String(d.instruksi || '').toLowerCase().includes(q) ||
        String(d.dari_pimpinan || '').toLowerCase().includes(q)
      );
    });
  }, [disposisiList, search, unitFilter, statusFilter]);

  const handleOpenNew = () => {
    const firstSurat = suratMasukList[0];
    setForm({
      surat_masuk_id: firstSurat?.id || '',
      nomor_surat: firstSurat?.nomor_surat || '',
      asal_surat: firstSurat?.asal_surat || '',
      perihal: firstSurat?.perihal || '',
      dari_pimpinan: PIMPINAN_OPTIONS[0],
      tujuan_unit: firstSurat?.unit_pengirim || UNIT_OPTIONS[0],
      instruksi: '',
      sifat_disposisi: firstSurat?.sifat_surat || 'Penting',
      tenggat_waktu: getDefaultDeadline(),
      status_disposisi: 'Menunggu',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSelectSuratMasuk = (suratId) => {
    const found = suratMasukList.find((s) => s.id === suratId);
    if (!found) {
      setForm((p) => ({ ...p, surat_masuk_id: '' }));
      return;
    }
    setForm((p) => ({
      ...p,
      surat_masuk_id: found.id,
      nomor_surat: found.nomor_surat || '',
      asal_surat: found.asal_surat || '',
      perihal: found.perihal || '',
      tujuan_unit: UNIT_OPTIONS.includes(found.unit_pengirim) ? found.unit_pengirim : p.tujuan_unit,
      sifat_disposisi: found.sifat_surat || p.sifat_disposisi,
    }));
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setModalOpen(false);
    if (onClearPrefill) onClearPrefill();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (form.nomor_surat.trim().length < 2) {
      setFormError('Nomor surat masuk wajib diisi.');
      return;
    }
    if (form.asal_surat.trim().length < 2) {
      setFormError('Asal surat wajib diisi.');
      return;
    }
    if (form.perihal.trim().length < 3) {
      setFormError('Perihal surat wajib diisi.');
      return;
    }
    if (form.instruksi.trim().length < 3) {
      setFormError('Instruksi / arahan pimpinan wajib diisi.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.tenggat_waktu)) {
      setFormError('Pilih batas waktu tindak lanjut yang valid.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateDisposisi({
        surat_masuk_id: form.surat_masuk_id || null,
        nomor_surat: form.nomor_surat.trim(),
        asal_surat: form.asal_surat.trim(),
        perihal: form.perihal.trim(),
        dari_pimpinan: form.dari_pimpinan,
        tujuan_unit: form.tujuan_unit,
        instruksi: form.instruksi.trim(),
        sifat_disposisi: form.sifat_disposisi,
        tenggat_waktu: form.tenggat_waktu,
        status_disposisi: 'Menunggu',
      });
      setModalOpen(false);
      if (onClearPrefill) onClearPrefill();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="hover:text-[#CD0B20] transition-colors"
            >
              Dashboard
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-zinc-800 font-medium">Disposisi Surat</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950">
            Lembar Disposisi Surat Masuk
          </h1>
        </div>

        {canCrud && (
          <button
            type="button"
            onClick={handleOpenNew}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Buat Disposisi</span>
          </button>
        )}
      </div>

      {/* Ringkasan 4 Metrik */}
      <section className="bg-white border border-zinc-200 rounded-xl grid grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200">
        <div className="px-4 py-3">
          <p className="text-[11px] text-zinc-500">Total Disposisi</p>
          <p className="font-display text-xl font-bold text-zinc-950 tabular-nums mt-0.5">
            {loading ? '—' : stats.total}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] text-zinc-500">Menunggu Tindak Lanjut</p>
          <p className="font-display text-xl font-bold text-amber-600 tabular-nums mt-0.5">
            {loading ? '—' : stats.menunggu}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] text-zinc-500">Sedang Diproses</p>
          <p className="font-display text-xl font-bold text-blue-600 tabular-nums mt-0.5">
            {loading ? '—' : stats.diproses}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] text-zinc-500">Selesai Ditindaklanjuti</p>
          <p className="font-display text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
            {loading ? '—' : stats.selesai}
          </p>
        </div>
      </section>

      {/* Tabel Disposisi */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[190px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor surat, arahan, pimpinan..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none"
              />
            </div>

            <div className="relative">
              <select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                aria-label="Filter Unit Tujuan Disposisi"
                className="appearance-none pl-3 pr-8 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none cursor-pointer"
              >
                <option value="ALL">Semua Unit Tujuan</option>
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter Status Disposisi"
                className="appearance-none pl-3 pr-8 py-1.5 text-xs font-medium text-zinc-800 bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] outline-none cursor-pointer"
              >
                <option value="ALL">Semua Status</option>
                {STATUS_DISPOSISI_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAFAFB] border-b border-zinc-200 text-[11px] font-semibold text-zinc-500">
                <th className="py-2.5 px-3.5 whitespace-nowrap">Surat Masuk</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Dari → Diteruskan Ke</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Arahan / Instruksi</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Sifat &amp; Tenggat</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3.5 whitespace-nowrap text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs text-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-400">
                    Memuat data disposisi...
                  </td>
                </tr>
              ) : filteredList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-zinc-500 space-y-1">
                    <p className="font-semibold text-zinc-800">Belum ada disposisi surat</p>
                    <p className="text-xs text-zinc-500">
                      Buat disposisi baru atau klik ikon Disposisi langsung dari daftar Agenda Masuk.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredList.map((disp) => {
                  const [unitName, unitCode] = String(disp.tujuan_unit || '-').split('/');
                  return (
                    <tr key={disp.id} className="hover:bg-zinc-50/80 transition-colors align-top">
                      <td className="py-2.5 px-3.5 max-w-[230px]">
                        <p className="font-mono text-[11px] font-bold text-zinc-900 truncate">
                          {disp.nomor_surat}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {disp.asal_surat}
                        </p>
                        <p className="text-xs text-zinc-700 line-clamp-2 mt-0.5 leading-snug">
                          {disp.perihal}
                        </p>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <p className="text-xs font-semibold text-zinc-900">{disp.dari_pimpinan}</p>
                        <p className="inline-flex items-center gap-1 text-[11px] text-[#CD0B20] font-medium mt-0.5">
                          <ArrowRight className="w-3 h-3" />
                          <span>
                            {unitName}{' '}
                            {unitCode && <span className="font-mono text-[10px]">({unitCode})</span>}
                          </span>
                        </p>
                      </td>

                      <td className="py-2.5 px-3 max-w-[250px] text-zinc-700 leading-snug">
                        {disp.instruksi}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold ${getSifatBadgeClass(
                            disp.sifat_disposisi
                          )}`}
                        >
                          {disp.sifat_disposisi}
                        </span>
                        <p className="mt-1 font-mono text-[11px] text-zinc-500 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-zinc-400" />
                          {formatTanggalIndo(disp.tenggat_waktu)}
                        </p>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {disp.status_disposisi === 'Selesai' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Selesai
                          </span>
                        ) : disp.status_disposisi === 'Diproses' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                            <Clock className="w-3 h-3" /> Diproses
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                            Menunggu
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        {canCrud ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            {disp.status_disposisi === 'Menunggu' && (
                              <button
                                type="button"
                                onClick={() => onUpdateDisposisiStatus(disp, 'Diproses')}
                                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                              >
                                Proses
                              </button>
                            )}
                            {disp.status_disposisi !== 'Selesai' && (
                              <button
                                type="button"
                                onClick={() => onUpdateDisposisiStatus(disp, 'Selesai')}
                                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                              >
                                Selesai
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteDisposisi(disp)}
                              aria-label={`Hapus disposisi ${disp.nomor_surat}`}
                              className="w-7 h-7 rounded-md text-zinc-400 hover:text-[#CD0B20] hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-400">Hanya Lihat</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Buat Disposisi */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Buat Lembar Disposisi"
          onClick={handleCloseModal}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-display text-base font-bold text-zinc-950">
                  Buat Lembar Disposisi
                </h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Teruskan arahan pimpinan ke unit terkait untuk ditindaklanjuti.
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCloseModal}
                className="w-8 h-8 rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#CD0B20]">
                  {formError}
                </div>
              )}

              {suratMasukList.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Pilih dari Agenda Masuk
                  </label>
                  <select
                    value={form.surat_masuk_id}
                    onChange={(e) => handleSelectSuratMasuk(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-50 border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  >
                    <option value="">-- Input Manual --</option>
                    {suratMasukList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nomor_surat} — {s.asal_surat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Nomor Surat <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.nomor_surat}
                    onChange={(e) => setForm((p) => ({ ...p, nomor_surat: e.target.value }))}
                    placeholder="421.5/108/DISDIK/2026"
                    className="w-full px-3 py-2 text-xs font-mono border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Asal Surat <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.asal_surat}
                    onChange={(e) => setForm((p) => ({ ...p, asal_surat: e.target.value }))}
                    placeholder="Instansi pengirim"
                    className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Perihal Surat <span className="text-[#CD0B20]">*</span>
                </label>
                <input
                  type="text"
                  value={form.perihal}
                  onChange={(e) => setForm((p) => ({ ...p, perihal: e.target.value }))}
                  placeholder="Ringkasan perihal surat masuk"
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Dari Pimpinan
                  </label>
                  <select
                    value={form.dari_pimpinan}
                    onChange={(e) => setForm((p) => ({ ...p, dari_pimpinan: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  >
                    {PIMPINAN_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Diteruskan Kepada Unit
                  </label>
                  <select
                    value={form.tujuan_unit}
                    onChange={(e) => setForm((p) => ({ ...p, tujuan_unit: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Sifat Disposisi
                  </label>
                  <select
                    value={form.sifat_disposisi}
                    onChange={(e) => setForm((p) => ({ ...p, sifat_disposisi: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  >
                    {SIFAT_SURAT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Batas Waktu (Tenggat)
                  </label>
                  <input
                    type="date"
                    value={form.tenggat_waktu}
                    onChange={(e) => setForm((p) => ({ ...p, tenggat_waktu: e.target.value }))}
                    className="w-full px-3 py-2 text-xs font-mono border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Arahan / Instruksi Pimpinan <span className="text-[#CD0B20]">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {QUICK_INSTRUCTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, instruksi: chip }))}
                      className="px-2 py-1 rounded-md bg-zinc-100 hover:bg-red-50 hover:text-[#CD0B20] text-[11px] text-zinc-600 transition-colors"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={form.instruksi}
                  onChange={(e) => setForm((p) => ({ ...p, instruksi: e.target.value }))}
                  placeholder="Tuliskan instruksi tindak lanjut untuk unit terkait..."
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-xl focus:border-[#CD0B20] outline-none resize-none"
                />
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Kirim Disposisi</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
