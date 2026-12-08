import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Paperclip,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { getSchemasByKategori } from '../data/layananSuratSchemas';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_INLINE_DATAURL_LENGTH = 850000; // Aman di bawah batas Firestore 900.000 char

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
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
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        resolve(compressed);
      };
      img.onerror = () => reject(new Error('Gagal memproses gambar.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
    reader.readAsDataURL(file);
  });
}

export default function DynamicLayananForm({ kategori, onSubmitTicket, defaultValues = null }) {
  const schemas = useMemo(() => getSchemasByKategori(kategori), [kategori]);
  const [selectedSchemaId, setSelectedSchemaId] = useState(null);
  const [values, setValues] = useState({});
  const [uploadedFile, setUploadedFile] = useState(null); // { name, type, size, dataUrl }
  const [fileError, setFileError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedSchema = useMemo(
    () => schemas.find((s) => s.id === selectedSchemaId) || null,
    [schemas, selectedSchemaId]
  );

  const handleSelectSchema = (schema) => {
    setSelectedSchemaId(schema.id);
    if (defaultValues && schema.kategori === 'guru') {
      const prefilled = {};
      schema.fields.forEach((f) => {
        if (defaultValues[f.name]) {
          prefilled[f.name] = defaultValues[f.name];
        }
      });
      setValues(prefilled);
    } else {
      setValues({});
    }
    setUploadedFile(null);
    setFileError('');
    setFormError('');
  };

  const handleBackToGrid = () => {
    setSelectedSchemaId(null);
    setValues({});
    setUploadedFile(null);
    setFileError('');
    setFormError('');
  };

  const handleFieldChange = (name, value) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    if (formError) setFormError('');
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    setFileError('');
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError('Ukuran berkas melebihi batas maksimal 10 MB.');
      event.target.value = '';
      return;
    }

    try {
      let dataUrl = null;
      if (file.type.startsWith('image/')) {
        const rawUrl = await readFileAsDataUrl(file);
        if (rawUrl.length <= MAX_INLINE_DATAURL_LENGTH) {
          dataUrl = rawUrl;
        } else {
          const compressed = await compressImageToDataUrl(file);
          if (compressed.length <= MAX_INLINE_DATAURL_LENGTH) {
            dataUrl = compressed;
          }
        }
      } else if (file.type === 'application/pdf') {
        const rawUrl = await readFileAsDataUrl(file);
        if (rawUrl.length <= MAX_INLINE_DATAURL_LENGTH) {
          dataUrl = rawUrl;
        }
      }

      setUploadedFile({
        name: file.name.slice(0, 180),
        type: (file.type || 'application/octet-stream').slice(0, 80),
        size: file.size,
        dataUrl,
      });
      if (formError) setFormError('');
    } catch (err) {
      console.error('Gagal membaca berkas unggahan:', err);
      setFileError('Gagal membaca berkas. Pastikan file tidak rusak dan coba lagi.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSchema) return;
    setFormError('');

    // Validasi setiap field wajib sesuai skema
    for (const field of selectedSchema.fields) {
      if (field.type === 'file') {
        if (field.required && !uploadedFile) {
          setFormError(`Kolom "${field.label}" wajib diunggah.`);
          return;
        }
      } else if (field.required) {
        const val = String(values[field.name] || '').trim();
        if (!val) {
          setFormError(`Kolom "${field.label}" wajib diisi.`);
          return;
        }
      }
    }

    const nama = String(values.nama || '').trim();
    if (nama.length < 2) {
      setFormError('Nama lengkap minimal 2 karakter.');
      return;
    }

    // Susun detail isian terstruktur berurutan
    const detailItems = selectedSchema.fields
      .map((field) => {
        if (field.type === 'file') {
          return uploadedFile
            ? {
                label: field.label,
                value: `${uploadedFile.name} (${formatBytes(uploadedFile.size)})`,
              }
            : null;
        }
        const val = String(values[field.name] || '').trim();
        if (!val) return null;
        return { label: field.label, value: val };
      })
      .filter(Boolean);

    // Tentukan instansi / identitas ringkas & kontak
    let instansiLabel = 'SMK Telkom Purwokerto';
    if (selectedSchema.kategori === 'guru') {
      const unitInfo = String(values.jabatan_unit || values.instansi_tujuan || '').trim();
      const nipInfo = String(values.nip || '').trim();
      instansiLabel = unitInfo
        ? `Guru/Pegawai (${nipInfo || '-'}) · ${unitInfo}`
        : `Guru/Pegawai (${nipInfo || '-'}) · SMK Telkom Purwokerto`;
    } else if (selectedSchema.kategori === 'mahasiswa') {
      instansiLabel = String(values.lembaga || values.universitas || 'Perguruan Tinggi').trim();
    } else if (selectedSchema.id === 'surat-alumni') {
      instansiLabel = `Alumni SMK Telkom (${String(values.tahun_lulus || '-').trim()})`;
    } else if (values.kelas) {
      instansiLabel = `Siswa ${String(values.kelas).trim()} · SMK Telkom`;
    } else if (values.tahun_lulus) {
      instansiLabel = `Siswa / Alumni (${String(values.tahun_lulus).trim()}) · SMK Telkom`;
    }

    const rawKontak = String(values.no_hp || '').trim();
    const kontakSafe = rawKontak.length >= 5 ? rawKontak.slice(0, 60) : 'Konfirmasi Loket TU';

    // Ringkasan perihal untuk pratinjau cepat
    const summaryParts = [selectedSchema.title, `a.n. ${nama}`];
    if (values.nip) summaryParts.push(`NIP ${String(values.nip).trim()}`);
    if (values.nama_kegiatan) summaryParts.push(String(values.nama_kegiatan).trim());
    if (values.jenis_izin) summaryParts.push(String(values.jenis_izin).trim());
    if (values.ditujukan_kepada) summaryParts.push(`Kepada: ${String(values.ditujukan_kepada).trim()}`);
    if (values.kelas) summaryParts.push(`Kelas ${String(values.kelas).trim()}`);
    if (values.nis_nisn) summaryParts.push(`NIS/NISN ${String(values.nis_nisn).trim()}`);
    else if (values.nis) summaryParts.push(`NIS ${String(values.nis).trim()}`);
    if (values.nim) summaryParts.push(`NIM ${String(values.nim).trim()}`);
    if (values.keperluan) summaryParts.push(`Keperluan: ${String(values.keperluan).trim()}`);
    if (values.surat_diminta) summaryParts.push(String(values.surat_diminta).trim());
    if (values.permintaan_surat) summaryParts.push(String(values.permintaan_surat).trim());

    const perihal = summaryParts.join(' · ').slice(0, 495);

    setSubmitting(true);
    try {
      await onSubmitTicket({
        kategori_pemohon: selectedSchema.kategori,
        kode_formulir: selectedSchema.id,
        jenis_layanan: selectedSchema.title.slice(0, 100),
        nama_pengirim: nama.slice(0, 100),
        instansi: instansiLabel.slice(0, 150),
        kontak: kontakSafe,
        unit_tujuan: selectedSchema.unit_tujuan,
        nomor_surat_tamu: null,
        perihal,
        detail_isian: JSON.stringify(detailItems).slice(0, 5950),
        berkas_nama: uploadedFile?.name || null,
        berkas_tipe: uploadedFile?.type || null,
        berkas_url: uploadedFile?.dataUrl || null,
      });
      setSelectedSchemaId(null);
      setValues({});
      setUploadedFile(null);
    } catch (err) {
      console.error('Gagal mengirim formulir layanan:', err);
      setFormError('Terjadi kendala saat mengirim permohonan. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== TAMPILAN 1: PILIH KARTU JENIS SURAT ====================
  if (!selectedSchema) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950">
              {kategori === 'guru'
                ? 'Pilih Jenis Surat Guru & Pegawai'
                : kategori === 'siswa-alumni'
                ? 'Pilih Jenis Surat Siswa & Alumni'
                : 'Pilih Layanan Surat Mahasiswa'}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
              Klik salah satu layanan di bawah untuk membuka formulir pengajuan resmi.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-400">
            {schemas.length} formulir tersedia
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {schemas.map((schema) => (
            <button
              key={schema.id}
              type="button"
              onClick={() => handleSelectSchema(schema)}
              className="group text-left bg-white rounded-2xl border border-zinc-200/90 hover:border-[#CD0B20] hover:shadow-md p-5 flex flex-col justify-between gap-4 transition-all"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-red-50 text-[#CD0B20] font-mono text-xs font-bold group-hover:bg-[#CD0B20] group-hover:text-white transition-colors">
                    {schema.kodeRingkas}
                  </span>
                  <span className="text-[11px] font-medium text-zinc-500 bg-zinc-100 px-2.5 py-1 rounded-md">
                    Unit {schema.unit_tujuan.split('/')[0]}
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-[15px] font-bold text-zinc-950 group-hover:text-[#CD0B20] transition-colors leading-snug">
                    {schema.title}
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed">
                    {schema.shortDesc}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs font-semibold text-[#CD0B20]">
                <span>Isi Formulir</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ==================== TAMPILAN 2: FORMULIR DINAMIS TERPILIH ====================
  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="bg-white rounded-2xl border border-zinc-200/90 shadow-xs overflow-hidden"
    >
      {/* Header Formulir */}
      <div className="px-6 py-4 border-b border-zinc-200 bg-[#FAFAFB] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={handleBackToGrid}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-[#CD0B20] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Kembali pilih jenis surat</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#CD0B20] bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
              Form {selectedSchema.kodeRingkas}
            </span>
            <h2 className="font-display text-lg font-bold text-zinc-950">
              {selectedSchema.title}
            </h2>
          </div>
          <p className="text-xs text-zinc-500">{selectedSchema.shortDesc}</p>
        </div>

        <span className="text-xs font-medium text-zinc-600 bg-white border border-zinc-200 px-3 py-1.5 rounded-lg whitespace-nowrap">
          Unit Tujuan: <strong className="text-zinc-900">{selectedSchema.unit_tujuan}</strong>
        </span>
      </div>

      {/* Isi Field Dinamis */}
      <div className="p-6 space-y-5">
        {formError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-[#CD0B20] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {selectedSchema.fields.map((field) => {
            const inputId = `dyn-${selectedSchema.id}-${field.name}`;
            const colClass = field.fullWidth ? 'sm:col-span-2' : '';

            if (field.type === 'radio') {
              return (
                <fieldset key={field.name} className={`${colClass} space-y-2`}>
                  <legend className="text-xs font-semibold text-zinc-800">
                    {field.label}{' '}
                    {field.required && <span className="text-[#CD0B20]">*</span>}
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {field.options.map((option) => {
                      const isChecked = values[field.name] === option;
                      return (
                        <label
                          key={option}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs sm:text-[13px] cursor-pointer transition-all ${
                            isChecked
                              ? 'bg-red-50/70 border-[#CD0B20] text-zinc-950 font-semibold ring-1 ring-[#CD0B20]/20'
                              : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={inputId}
                            value={option}
                            checked={isChecked}
                            onChange={() => handleFieldChange(field.name, option)}
                            className="mt-0.5 accent-[#CD0B20] shrink-0"
                          />
                          <span className="leading-snug">{option}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            }

            if (field.type === 'textarea') {
              return (
                <div key={field.name} className={colClass}>
                  <label
                    htmlFor={inputId}
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    {field.label}{' '}
                    {field.required && <span className="text-[#CD0B20]">*</span>}
                  </label>
                  <textarea
                    id={inputId}
                    rows={3}
                    value={values[field.name] || ''}
                    onChange={(e) => handleFieldChange(field.name, e.target.value)}
                    placeholder={field.placeholder || ''}
                    className="w-full p-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none resize-y"
                  />
                  {field.helper && (
                    <p className="text-[11px] text-zinc-400 mt-1">{field.helper}</p>
                  )}
                </div>
              );
            }

            if (field.type === 'file') {
              return (
                <div key={field.name} className={colClass}>
                  <label
                    htmlFor={inputId}
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    {field.label}{' '}
                    {field.required && <span className="text-[#CD0B20]">*</span>}
                  </label>

                  {uploadedFile ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Paperclip className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 truncate">
                            {uploadedFile.name}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-mono">
                            {formatBytes(uploadedFile.size)} · Siap dikirim
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUploadedFile(null)}
                        aria-label="Hapus file"
                        className="w-8 h-8 rounded-lg text-zinc-500 hover:text-[#CD0B20] hover:bg-white inline-flex items-center justify-center shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label
                      htmlFor={inputId}
                      className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-zinc-300 hover:border-[#CD0B20] hover:bg-red-50/30 cursor-pointer transition-colors text-center"
                    >
                      <div className="w-10 h-10 rounded-xl bg-zinc-100 text-zinc-600 flex items-center justify-center">
                        <Upload className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-xs sm:text-sm font-semibold text-zinc-800">
                          Klik untuk unggah dokumen
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {field.helper || 'PDF, JPG, PNG, DOC/DOCX — Maksimal 10 MB'}
                        </p>
                      </div>
                      <input
                        id={inputId}
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>
                  )}

                  {fileError && (
                    <p className="text-xs text-[#CD0B20] mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fileError}</span>
                    </p>
                  )}
                </div>
              );
            }

            return (
              <div key={field.name} className={colClass}>
                <label
                  htmlFor={inputId}
                  className="block text-xs font-semibold text-zinc-800 mb-1.5"
                >
                  {field.label}{' '}
                  {field.required && <span className="text-[#CD0B20]">*</span>}
                </label>
                <input
                  id={inputId}
                  type={field.type || 'text'}
                  value={values[field.name] || ''}
                  onChange={(e) => handleFieldChange(field.name, e.target.value)}
                  placeholder={field.placeholder || ''}
                  className="w-full h-10 px-3 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none"
                />
                {field.helper && (
                  <p className="text-[11px] text-zinc-400 mt-1">{field.helper}</p>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer Submit */}
        <div className="pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>
              Tanda <strong className="text-[#CD0B20]">*</strong> wajib diisi. Anda akan langsung mendapat kode tiket pelacakan.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBackToGrid}
              className="h-10 px-4 text-xs sm:text-sm font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 text-xs sm:text-sm font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-xl transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Mengirim...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Kirim Permohonan Surat</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
