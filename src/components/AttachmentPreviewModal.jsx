import { useEffect } from 'react';
import { Download, FileText, X } from 'lucide-react';

export default function AttachmentPreviewModal({ attachment, onClose }) {
  useEffect(() => {
    if (!attachment) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [attachment, onClose]);

  if (!attachment || !attachment.url) return null;

  const isPdf =
    String(attachment.type || '').toLowerCase().includes('pdf') ||
    String(attachment.name || '').toLowerCase().endsWith('.pdf') ||
    String(attachment.url || '').startsWith('data:application/pdf');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau berkas ${attachment.name || 'Lampiran Surat'}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-4 bg-[#FAFAFB]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-red-50 text-[#CD0B20] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-zinc-900 truncate">
                {attachment.name || 'Scan Berkas Surat'}
              </p>
              {attachment.nomorSurat && (
                <p className="font-mono text-[11px] text-zinc-500 truncate">
                  {attachment.nomorSurat}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={attachment.url}
              download={attachment.name || 'lampiran-surat'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#CD0B20] hover:bg-[#A8091A] text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh Berkas</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau berkas"
              className="w-8 h-8 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-zinc-900/95 overflow-auto p-4 flex items-center justify-center min-h-[360px]">
          {isPdf ? (
            <iframe
              src={attachment.url}
              title={attachment.name || 'Pratinjau PDF'}
              className="w-full h-[70vh] rounded-lg bg-white border border-zinc-700"
            />
          ) : (
            <img
              src={attachment.url}
              alt={attachment.name || 'Scan Surat'}
              className="max-w-full max-h-[72vh] object-contain rounded-lg shadow-lg"
            />
          )}
        </div>
      </div>
    </div>
  );
}
