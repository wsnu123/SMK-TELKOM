import { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Play,
  Search,
} from 'lucide-react';
import { getSifatBadgeClass } from './DisposisiView';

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

export default function StafUnitInboxView({
  user,
  disposisiList = [],
  loading = false,
  onUpdateDisposisiStatus,
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState(null);

  const unitDisposisi = useMemo(
    () => disposisiList.filter((d) => d.tujuan_unit === user?.unit),
    [disposisiList, user?.unit]
  );

  const stats = useMemo(() => {
    const menunggu = unitDisposisi.filter((d) => d.status_disposisi === 'Menunggu').length;
    const diproses = unitDisposisi.filter((d) => d.status_disposisi === 'Diproses').length;
    const selesai = unitDisposisi.filter((d) => d.status_disposisi === 'Selesai').length;
    return { total: unitDisposisi.length, menunggu, diproses, selesai };
  }, [unitDisposisi]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unitDisposisi.filter((d) => {
      if (statusFilter !== 'ALL' && d.status_disposisi !== statusFilter) return false;
      if (!q) return true;
      return (
        String(d.nomor_surat || '').toLowerCase().includes(q) ||
        String(d.asal_surat || '').toLowerCase().includes(q) ||
        String(d.perihal || '').toLowerCase().includes(q) ||
        String(d.instruksi || '').toLowerCase().includes(q)
      );
    });
  }, [unitDisposisi, statusFilter, searchQuery]);

  const handleStatusChange = async (item, nextStatus) => {
    setBusyId(item.id);
    try {
      await onUpdateDisposisiStatus(item, nextStatus);
    } finally {
      setBusyId(null);
    }
  };

  const [unitName] = String(user?.unit || 'Unit Kerja').split('/');

  return (
    <div className="space-y-5">
      {/* Header Unit Kerja */}
      <section className="bg-white rounded-2xl border border-zinc-200/90 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="h-1 w-full bg-gradient-to-r from-[#CD0B20] via-[#CD0B20]/80 to-zinc-100" />
        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#CD0B20]">
              Kotak Disposisi Unit · {user?.unit}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950">
              Disposisi Masuk — Unit {unitName}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500">
              Daftar arahan resmi dari Kepala Sekolah untuk ditindaklanjuti oleh unit Anda.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl bg-sky-50/70 border border-sky-200/80 px-4 py-2.5 text-center">
              <p className="font-display text-xl font-bold text-sky-800 tabular-nums">
                {loading ? '—' : stats.menunggu}
              </p>
              <p className="text-[11px] text-sky-700">Menunggu</p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-4 py-2.5 text-center">
              <p className="font-display text-xl font-bold text-amber-800 tabular-nums">
                {loading ? '—' : stats.diproses}
              </p>
              <p className="text-[11px] text-amber-700">Diproses</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-2.5 text-center">
              <p className="font-display text-xl font-bold text-emerald-800 tabular-nums">
                {loading ? '—' : stats.selesai}
              </p>
              <p className="text-[11px] text-emerald-700">Selesai</p>
            </div>
          </div>
        </div>
      </section>

      {/* Filter & Cari */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/75 rounded-xl self-start">
          {['ALL', 'Menunggu', 'Diproses', 'Selesai'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {st === 'ALL' ? `Semua (${stats.total})` : st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari disposisi unit..."
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-zinc-200 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none"
          />
        </div>
      </div>

      {/* Daftar Disposisi Unit */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-10 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#CD0B20]" aria-hidden="true" />
          <span>Memuat disposisi unit...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-12 text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
            <FileCheck2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="font-display text-base font-bold text-zinc-900">
            Belum Ada Disposisi untuk Unit {unitName}
          </p>
          <p className="text-xs text-zinc-500 max-w-md mx-auto">
            Instruksi disposisi dari Kepala Sekolah yang ditujukan ke unit Anda akan muncul otomatis
            di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${getSifatBadgeClass(
                          item.sifat_disposisi
                        )}`}
                      >
                        {item.sifat_disposisi}
                      </span>
                      <span className="font-mono text-xs font-semibold text-zinc-700">
                        {item.nomor_surat}
                      </span>
                      <span className="text-zinc-300">·</span>
                      <span className="text-xs font-medium text-zinc-600">
                        Dari: {item.dari_pimpinan}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-zinc-950 flex items-center gap-1.5 pt-0.5">
                      <Building2 className="w-4 h-4 text-[#CD0B20] shrink-0" aria-hidden="true" />
                      <span>{item.asal_surat}</span>
                    </p>
                    <p className="text-xs text-zinc-600 leading-relaxed">{item.perihal}</p>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-mono text-zinc-500 bg-zinc-50 border border-zinc-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
                    <Calendar className="w-3.5 h-3.5 text-[#CD0B20]" aria-hidden="true" />
                    Tenggat: {formatTanggalIndo(item.tenggat_waktu)}
                  </span>
                </div>

                {/* Kotak Instruksi Pimpinan */}
                <div className="rounded-xl bg-red-50/45 border border-red-100 p-3.5 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#CD0B20]">
                    Instruksi {item.dari_pimpinan}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-900 font-medium leading-relaxed">
                    {item.instruksi}
                  </p>
                </div>

                {/* Tombol Aksi Tindak Lanjut */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                      item.status_disposisi === 'Selesai'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : item.status_disposisi === 'Diproses'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-sky-50 text-sky-700 border-sky-200'
                    }`}
                  >
                    {item.status_disposisi === 'Selesai' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Status: {item.status_disposisi}</span>
                  </span>

                  <div className="flex items-center gap-2">
                    {item.status_disposisi === 'Menunggu' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'Diproses')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>Mulai Proses</span>
                      </button>
                    )}

                    {item.status_disposisi !== 'Selesai' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(item, 'Selesai')}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Tandai Selesai</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700">
                        Selesai Ditindaklanjuti ✓
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
