import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  GraduationCap,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

const TINGKAT_OPTIONS = ['X', 'XI', 'XII'];
const PROGRAM_OPTIONS = ['PPLG', 'TJKT'];
const KONSENTRASI_OPTIONS = [
  'Rekayasa Perangkat Lunak (RPL)',
  'Pengembangan Gim (PG)',
  'Teknik Komputer dan Jaringan (TKJ)',
  'Teknik Jaringan Akses Telekomunikasi (TJA)',
];

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function DataSiswaView({
  siswaList = [],
  onCreateRombel,
  onUpdateRombel,
  onDeleteRombel,
  onNavigateDashboard,
  canCrud = true,
  showToast,
}) {
  const [search, setSearch] = useState('');
  const [tingkatFilter, setTingkatFilter] = useState('ALL');
  const [programFilter, setProgramFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    tingkat: 'X',
    kelas: '',
    program_keahlian: 'PPLG',
    konsentrasi: KONSENTRASI_OPTIONS[0],
    wali_kelas: '',
    jumlah_l: 0,
    jumlah_p: 0,
    tahun_pelajaran: '2026/2027',
  });

  // Statistik keseluruhan (semua rombel)
  const totals = useMemo(() => {
    let totalL = 0;
    let totalP = 0;
    const perTingkat = { X: { l: 0, p: 0, rombel: 0 }, XI: { l: 0, p: 0, rombel: 0 }, XII: { l: 0, p: 0, rombel: 0 } };
    const perProgram = { PPLG: 0, TJKT: 0 };

    siswaList.forEach((item) => {
      const l = Number(item.jumlah_l) || 0;
      const p = Number(item.jumlah_p) || 0;
      totalL += l;
      totalP += p;
      if (perTingkat[item.tingkat]) {
        perTingkat[item.tingkat].l += l;
        perTingkat[item.tingkat].p += p;
        perTingkat[item.tingkat].rombel += 1;
      }
      if (perProgram[item.program_keahlian] !== undefined) {
        perProgram[item.program_keahlian] += l + p;
      }
    });

    return {
      totalL,
      totalP,
      totalSiswa: totalL + totalP,
      totalRombel: siswaList.length,
      perTingkat,
      perProgram,
    };
  }, [siswaList]);

  // Filter & kelompokkan per Tingkat
  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return siswaList.filter((item) => {
      if (tingkatFilter !== 'ALL' && item.tingkat !== tingkatFilter) return false;
      if (programFilter !== 'ALL' && item.program_keahlian !== programFilter) return false;
      if (!q) return true;
      return (
        String(item.kelas || '').toLowerCase().includes(q) ||
        String(item.wali_kelas || '').toLowerCase().includes(q) ||
        String(item.konsentrasi || '').toLowerCase().includes(q) ||
        String(item.program_keahlian || '').toLowerCase().includes(q)
      );
    });
  }, [siswaList, search, tingkatFilter, programFilter]);

  const groupedByTingkat = useMemo(() => {
    const groups = [];
    let runningNo = 1;
    TINGKAT_OPTIONS.forEach((t) => {
      const rows = filteredList.filter((item) => item.tingkat === t);
      if (rows.length > 0) {
        const subL = rows.reduce((acc, r) => acc + (Number(r.jumlah_l) || 0), 0);
        const subP = rows.reduce((acc, r) => acc + (Number(r.jumlah_p) || 0), 0);
        const numberedRows = rows.map((r) => ({ ...r, _no: runningNo++ }));
        groups.push({
          tingkat: t,
          rows: numberedRows,
          subL,
          subP,
          subTotal: subL + subP,
        });
      }
    });
    return groups;
  }, [filteredList]);

  const filteredSummary = useMemo(() => {
    const l = filteredList.reduce((acc, r) => acc + (Number(r.jumlah_l) || 0), 0);
    const p = filteredList.reduce((acc, r) => acc + (Number(r.jumlah_p) || 0), 0);
    return { l, p, total: l + p };
  }, [filteredList]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError('');
    setForm({
      tingkat: tingkatFilter !== 'ALL' ? tingkatFilter : 'X',
      kelas: '',
      program_keahlian: programFilter !== 'ALL' ? programFilter : 'PPLG',
      konsentrasi:
        programFilter === 'TJKT' ? KONSENTRASI_OPTIONS[2] : KONSENTRASI_OPTIONS[0],
      wali_kelas: '',
      jumlah_l: 0,
      jumlah_p: 0,
      tahun_pelajaran: '2026/2027',
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormError('');
    setForm({
      tingkat: item.tingkat || 'X',
      kelas: item.kelas || '',
      program_keahlian: item.program_keahlian || 'PPLG',
      konsentrasi: item.konsentrasi || KONSENTRASI_OPTIONS[0],
      wali_kelas: item.wali_kelas || '',
      jumlah_l: Number(item.jumlah_l) || 0,
      jumlah_p: Number(item.jumlah_p) || 0,
      tahun_pelajaran: item.tahun_pelajaran || '2026/2027',
    });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const kelasClean = form.kelas.trim();
    const waliClean = form.wali_kelas.trim();
    const l = Math.max(0, parseInt(form.jumlah_l, 10) || 0);
    const p = Math.max(0, parseInt(form.jumlah_p, 10) || 0);

    if (kelasClean.length < 2) {
      setFormError('Nama kelas wajib diisi (contoh: X PPLG 8).');
      return;
    }
    if (waliClean.length < 2) {
      setFormError('Nama wali kelas wajib diisi.');
      return;
    }

    const payload = {
      tingkat: form.tingkat,
      kelas: kelasClean,
      program_keahlian: form.program_keahlian,
      konsentrasi: form.konsentrasi,
      wali_kelas: waliClean,
      jumlah_l: l,
      jumlah_p: p,
      tahun_pelajaran: form.tahun_pelajaran.trim() || '2026/2027',
    };

    if (editingItem) {
      onUpdateRombel(editingItem, payload);
    } else {
      onCreateRombel(payload);
    }
    setModalOpen(false);
  };

  const handleExportCsv = () => {
    const header = [
      'No',
      'Tingkat',
      'Kelas',
      'Program Keahlian',
      'Konsentrasi Keahlian',
      'Wali Kelas',
      'Laki-laki (L)',
      'Perempuan (P)',
      'Total Siswa',
      'Tahun Pelajaran',
    ];
    const rows = filteredList.map((item, idx) => {
      const l = Number(item.jumlah_l) || 0;
      const p = Number(item.jumlah_p) || 0;
      return [
        idx + 1,
        item.tingkat,
        item.kelas,
        item.program_keahlian,
        item.konsentrasi || '',
        item.wali_kelas,
        l,
        p,
        l + p,
        item.tahun_pelajaran || '2026/2027',
      ];
    });
    rows.push([
      '',
      '',
      'GRAND TOTAL',
      '',
      '',
      '',
      filteredSummary.l,
      filteredSummary.p,
      filteredSummary.total,
      '',
    ]);

    const csvContent =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Data_Siswa_SMK_Telkom_PWT_2026_2027.csv`;
    link.click();
    URL.revokeObjectURL(url);
    if (showToast) {
      showToast('success', 'Rekap Data Siswa berhasil diekspor ke file CSV Excel.');
    }
  };

  const handlePrintReport = () => {
    const htmlRows = groupedByTingkat
      .map((grp) => {
        const itemsHtml = grp.rows
          .map((r) => {
            const l = Number(r.jumlah_l) || 0;
            const p = Number(r.jumlah_p) || 0;
            return `<tr>
              <td style="text-align:center">${r._no}</td>
              <td style="font-weight:600">${escapeHtml(r.kelas)}</td>
              <td>${escapeHtml(r.wali_kelas)}</td>
              <td style="text-align:center">${l}</td>
              <td style="text-align:center">${p}</td>
              <td style="text-align:center;font-weight:600">${l + p}</td>
            </tr>`;
          })
          .join('');
        return `${itemsHtml}
          <tr style="background:#f4f4f5;font-weight:700">
            <td colspan="3" style="text-align:center">SUB TOTAL TINGKAT ${escapeHtml(grp.tingkat)}</td>
            <td style="text-align:center">${grp.subL}</td>
            <td style="text-align:center">${grp.subP}</td>
            <td style="text-align:center">${grp.subTotal}</td>
          </tr>`;
      })
      .join('');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(`<!doctype html>
      <html>
        <head>
          <title>Rekap Data Siswa SMK Telkom Purwokerto TP 2026/2027</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111; padding: 24px; font-size: 11px; }
            h1, h2 { text-align: center; margin: 0; }
            h1 { font-size: 15px; }
            h2 { font-size: 13px; margin-top: 2px; margin-bottom: 14px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th, td { border: 1px solid #333; padding: 4px 7px; }
            th { background: #e4e4e7; font-weight: 700; }
            .sig { margin-top: 28px; width: 260px; margin-left: auto; text-align: center; }
            .sig-name { margin-top: 56px; font-weight: 700; text-decoration: underline; }
          </style>
        </head>
        <body>
          <h1>SMK TELKOM PURWOKERTO</h1>
          <h2>REKAP DATA SISWA TAHUN PELAJARAN 2026/2027</h2>
          <table>
            <thead>
              <tr>
                <th style="width:36px">NO</th>
                <th style="width:95px">KELAS</th>
                <th>WALI KELAS</th>
                <th style="width:52px">L</th>
                <th style="width:52px">P</th>
                <th style="width:60px">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              ${htmlRows}
              <tr style="background:#fee2e2;font-weight:700">
                <td colspan="3" style="text-align:center">TOTAL KESELURUHAN</td>
                <td style="text-align:center">${filteredSummary.l}</td>
                <td style="text-align:center">${filteredSummary.p}</td>
                <td style="text-align:center">${filteredSummary.total}</td>
              </tr>
            </tbody>
          </table>
          <div class="sig">
            <div>Purwokerto, 10 November 2026</div>
            <div>Kepala Sekolah</div>
            <div class="sig-name">ARIS PUJI SANTOSO, S.Kom., M.M</div>
          </div>
        </body>
      </html>`);
    doc.close();
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1500);
  };

  return (
    <div className="space-y-4">
      {/* Header Judul & Aksi */}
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
            <span className="text-zinc-800 font-medium">Data Siswa &amp; Rombel</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-950">
            Data Siswa &amp; Rombongan Belajar
          </h1>
          <p className="text-xs text-zinc-500">
            Tahun Pelajaran 2026/2027 · Rekap resmi per kelas, wali kelas, dan program keahlian (PPLG &amp; TJKT).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 hover:text-zinc-950 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            onClick={handlePrintReport}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 hover:text-zinc-950 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cetak Rekap</span>
          </button>

          {canCrud && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tambah Rombel</span>
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan Eksekutif 4 Metrik + Breakdown Tingkat & Program */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        <div className="xl:col-span-8 bg-white border border-zinc-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200">
          <div className="px-4 py-3.5">
            <p className="text-[11px] text-zinc-500">Total Siswa Aktif</p>
            <p className="font-display text-2xl font-bold text-zinc-950 tabular-nums mt-0.5">
              {totals.totalSiswa.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {totals.totalRombel} rombongan belajar
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-[11px] text-zinc-500">Siswa Laki-laki (L)</p>
            <p className="font-display text-2xl font-bold text-sky-700 tabular-nums mt-0.5">
              {totals.totalL.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {totals.totalSiswa > 0
                ? `${Math.round((totals.totalL / totals.totalSiswa) * 100)}% dari total`
                : '0%'}
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-[11px] text-zinc-500">Siswa Perempuan (P)</p>
            <p className="font-display text-2xl font-bold text-rose-600 tabular-nums mt-0.5">
              {totals.totalP.toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {totals.totalSiswa > 0
                ? `${Math.round((totals.totalP / totals.totalSiswa) * 100)}% dari total`
                : '0%'}
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="text-[11px] text-zinc-500">Program Keahlian</p>
            <div className="mt-1 space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-zinc-700">PPLG</span>
                <span className="font-mono font-bold text-zinc-950 tabular-nums">
                  {totals.perProgram.PPLG}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-zinc-700">TJKT</span>
                <span className="font-mono font-bold text-zinc-950 tabular-nums">
                  {totals.perProgram.TJKT}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Kartu Ringkasan per Tingkat */}
        <div className="xl:col-span-4 bg-white border border-zinc-200 rounded-xl p-3.5 grid grid-cols-3 gap-2">
          {TINGKAT_OPTIONS.map((t) => {
            const info = totals.perTingkat[t];
            const active = tingkatFilter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTingkatFilter((prev) => (prev === t ? 'ALL' : t))}
                className={`text-left rounded-lg border p-2.5 transition-colors ${
                  active
                    ? 'bg-red-50 border-[#CD0B20]/40'
                    : 'bg-zinc-50/70 border-zinc-200/80 hover:border-zinc-300'
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Kelas {t}
                </p>
                <p
                  className={`font-display text-lg font-bold tabular-nums mt-0.5 ${
                    active ? 'text-[#CD0B20]' : 'text-zinc-950'
                  }`}
                >
                  {info.l + info.p}
                </p>
                <p className="text-[10px] text-zinc-500 tabular-nums">
                  {info.rombel} rombel
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bar Pencarian & Filter */}
      <section className="bg-white border border-zinc-200 rounded-xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama kelas, wali kelas, atau konsentrasi (RPL, PG, TKJ, TJA)..."
            className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-zinc-50 border border-zinc-200 rounded-lg focus:bg-white focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={tingkatFilter}
            onChange={(e) => setTingkatFilter(e.target.value)}
            aria-label="Filter Tingkat Kelas"
            className="h-9 px-2.5 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:border-[#CD0B20] outline-none"
          >
            <option value="ALL">Semua Tingkat</option>
            <option value="X">Tingkat X</option>
            <option value="XI">Tingkat XI</option>
            <option value="XII">Tingkat XII</option>
          </select>

          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            aria-label="Filter Program Keahlian"
            className="h-9 px-2.5 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:border-[#CD0B20] outline-none"
          >
            <option value="ALL">Semua Program</option>
            <option value="PPLG">PPLG</option>
            <option value="TJKT">TJKT</option>
          </select>

          {(search || tingkatFilter !== 'ALL' || programFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTingkatFilter('ALL');
                setProgramFilter('ALL');
              }}
              className="h-9 px-2.5 text-xs font-semibold text-[#CD0B20] hover:bg-red-50 rounded-lg transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      {/* Tabel Rekap Rombel Resmi */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAFAFB] border-b border-zinc-200 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <th className="py-2.5 px-3 text-center w-12">No</th>
                <th className="py-2.5 px-3">Kelas</th>
                <th className="py-2.5 px-3">Wali Kelas</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Program / Konsentrasi</th>
                <th className="py-2.5 px-3 text-center w-16">L</th>
                <th className="py-2.5 px-3 text-center w-16">P</th>
                <th className="py-2.5 px-3 text-center w-20">Total</th>
                {canCrud && <th className="py-2.5 px-3 text-right w-24">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {groupedByTingkat.length === 0 ? (
                <tr>
                  <td
                    colSpan={canCrud ? 8 : 7}
                    className="py-12 text-center text-zinc-500"
                  >
                    <GraduationCap className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                    <p className="font-medium text-zinc-700">Data rombel tidak ditemukan</p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Ubah kata kunci pencarian atau reset filter tingkat/program.
                    </p>
                  </td>
                </tr>
              ) : (
                groupedByTingkat.map((group) => (
                  <FragmentGroup
                    key={group.tingkat}
                    group={group}
                    canCrud={canCrud}
                    confirmDeleteId={confirmDeleteId}
                    setConfirmDeleteId={setConfirmDeleteId}
                    onEdit={openEditModal}
                    onDelete={onDeleteRombel}
                  />
                ))
              )}
            </tbody>
            {filteredList.length > 0 && (
              <tfoot>
                <tr className="bg-red-50/75 border-t-2 border-[#CD0B20]/30 font-bold text-zinc-950">
                  <td colSpan={3} className="py-3 px-3 text-xs uppercase tracking-wide">
                    TOTAL KESELURUHAN ({filteredList.length} Rombel)
                  </td>
                  <td className="py-3 px-3 hidden md:table-cell text-[11px] font-medium text-zinc-600">
                    TP 2026/2027 · SMK Telkom Purwokerto
                  </td>
                  <td className="py-3 px-3 text-center font-mono tabular-nums text-sky-800">
                    {filteredSummary.l}
                  </td>
                  <td className="py-3 px-3 text-center font-mono tabular-nums text-rose-700">
                    {filteredSummary.p}
                  </td>
                  <td className="py-3 px-3 text-center font-mono tabular-nums text-[#CD0B20] text-sm">
                    {filteredSummary.total}
                  </td>
                  {canCrud && <td className="py-3 px-3" />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Modal Tambah / Edit Rombel */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rombel-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-[#CD0B20]" aria-hidden="true" />
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 text-[#CD0B20] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="rombel-modal-title" className="font-display text-base font-bold text-zinc-950">
                    {editingItem ? `Edit Data ${editingItem.kelas}` : 'Tambah Rombongan Belajar'}
                  </h2>
                  <p className="text-[11px] text-zinc-500">
                    Jumlah total siswa otomatis dihitung dari Laki-laki + Perempuan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal"
                className="w-8 h-8 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-[#CD0B20] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">Tingkat</label>
                  <select
                    value={form.tingkat}
                    onChange={(e) => setForm((p) => ({ ...p, tingkat: e.target.value }))}
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {TINGKAT_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        Kelas {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Nama Kelas <span className="text-[#CD0B20]">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.kelas}
                    onChange={(e) => setForm((p) => ({ ...p, kelas: e.target.value }))}
                    placeholder="Contoh: X PPLG 8"
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Program Keahlian
                  </label>
                  <select
                    value={form.program_keahlian}
                    onChange={(e) => {
                      const nextProg = e.target.value;
                      setForm((p) => ({
                        ...p,
                        program_keahlian: nextProg,
                        konsentrasi:
                          nextProg === 'PPLG'
                            ? KONSENTRASI_OPTIONS[0]
                            : KONSENTRASI_OPTIONS[2],
                      }));
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {PROGRAM_OPTIONS.map((prog) => (
                      <option key={prog} value={prog}>
                        {prog}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Konsentrasi Keahlian
                  </label>
                  <select
                    value={form.konsentrasi}
                    onChange={(e) => setForm((p) => ({ ...p, konsentrasi: e.target.value }))}
                    className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  >
                    {KONSENTRASI_OPTIONS.map((kk) => (
                      <option key={kk} value={kk}>
                        {kk}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-800 mb-1">
                  Nama Wali Kelas <span className="text-[#CD0B20]">*</span>
                </label>
                <input
                  type="text"
                  value={form.wali_kelas}
                  onChange={(e) => setForm((p) => ({ ...p, wali_kelas: e.target.value }))}
                  placeholder="Nama lengkap beserta gelar"
                  className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Laki-laki (L)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={form.jumlah_l}
                    onChange={(e) => setForm((p) => ({ ...p, jumlah_l: e.target.value }))}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-800 mb-1">
                    Perempuan (P)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={form.jumlah_p}
                    onChange={(e) => setForm((p) => ({ ...p, jumlah_p: e.target.value }))}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-500 mb-1">
                    Total Otomatis
                  </label>
                  <div className="h-10 px-3 rounded-lg bg-zinc-100 border border-zinc-200 flex items-center font-mono text-sm font-bold text-[#CD0B20]">
                    {(parseInt(form.jumlah_l, 10) || 0) + (parseInt(form.jumlah_p, 10) || 0)} siswa
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Tambah Rombel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentGroup({
  group,
  canCrud,
  confirmDeleteId,
  setConfirmDeleteId,
  onEdit,
  onDelete,
}) {
  return (
    <>
      {group.rows.map((item) => {
        const l = Number(item.jumlah_l) || 0;
        const p = Number(item.jumlah_p) || 0;
        const total = l + p;
        const isPplg = item.program_keahlian === 'PPLG';

        return (
          <tr key={item.id} className="hover:bg-zinc-50/75 transition-colors">
            <td className="py-2.5 px-3 text-center font-mono text-zinc-400 tabular-nums">
              {item._no}
            </td>
            <td className="py-2.5 px-3 whitespace-nowrap">
              <span className="font-semibold text-zinc-950">{item.kelas}</span>
            </td>
            <td className="py-2.5 px-3 text-zinc-700 font-medium">{item.wali_kelas}</td>
            <td className="py-2.5 px-3 hidden md:table-cell">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                  isPplg
                    ? 'bg-red-50 text-[#CD0B20] border-red-200/80'
                    : 'bg-sky-50 text-sky-700 border-sky-200/80'
                }`}
              >
                {item.program_keahlian}
              </span>
              {item.konsentrasi && (
                <span className="ml-2 text-[11px] text-zinc-500">{item.konsentrasi}</span>
              )}
            </td>
            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-sky-700 font-medium">
              {l}
            </td>
            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-rose-600 font-medium">
              {p}
            </td>
            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-zinc-950">
              {total}
            </td>
            {canCrud && (
              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                {confirmDeleteId === item.id ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(item);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold text-white bg-[#CD0B20] rounded-md"
                    >
                      Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 text-[10px] font-medium text-zinc-600 bg-zinc-100 rounded-md"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      title={`Edit ${item.kelas}`}
                      className="w-7 h-7 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/70 inline-flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      title={`Hapus ${item.kelas}`}
                      className="w-7 h-7 rounded-md text-zinc-400 hover:text-[#CD0B20] hover:bg-red-50 inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </td>
            )}
          </tr>
        );
      })}

      {/* Baris Sub Total per Tingkat */}
      <tr className="bg-zinc-100/80 border-y border-zinc-200 font-bold text-zinc-900">
        <td colSpan={3} className="py-2 px-3 text-[11px] uppercase tracking-wider">
          Sub Total Tingkat {group.tingkat} ({group.rows.length} Kelas)
        </td>
        <td className="py-2 px-3 hidden md:table-cell" />
        <td className="py-2 px-3 text-center font-mono tabular-nums text-sky-800">
          {group.subL}
        </td>
        <td className="py-2 px-3 text-center font-mono tabular-nums text-rose-700">
          {group.subP}
        </td>
        <td className="py-2 px-3 text-center font-mono tabular-nums text-zinc-950">
          {group.subTotal}
        </td>
        {canCrud && <td className="py-2 px-3" />}
      </tr>
    </>
  );
}
