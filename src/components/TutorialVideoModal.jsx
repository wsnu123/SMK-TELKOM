import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  FileText,
  Inbox,
  KeyRound,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

const TUTORIAL_SCENES = [
  {
    id: 'akses-tamu',
    step: '01',
    shortLabel: 'Masuk Tamu',
    audience: 'Untuk Tamu / Umum',
    title: 'Buka Portal Layanan Tamu Tanpa Login',
    duration: 8.5,
    caption:
      'Klik tombol "Mulai Sekarang" di halaman utama untuk langsung membuka Portal Layanan Tamu — tanpa perlu membuat akun atau login.',
    narration:
      'Selamat datang di Portal Layanan Persuratan SMK Telkom Purwokerto. Bagi tamu atau instansi luar, cukup klik tombol Mulai Sekarang di halaman utama. Anda dapat langsung menggunakan layanan tanpa perlu login.',
  },
  {
    id: 'kirim-surat',
    step: '02',
    shortLabel: 'Kirim Surat',
    audience: 'Untuk Tamu / Umum',
    title: 'Kirim Surat & Ketik Jenis Layanan Sendiri',
    duration: 9.5,
    caption:
      'Isi formulir permohonan, ketik sendiri Jenis Layanan sesuai keperluan Anda, lalu lengkapi asal instansi, kontak privat, dan unit tujuan.',
    narration:
      'Pada tab pertama, isi formulir pengiriman surat atau permohonan. Kolom jenis layanan dapat Anda ketik sendiri sesuai keperluan, lalu lengkapi nama, asal instansi, nomor WhatsApp yang terjaga privasinya, dan unit tujuan.',
  },
  {
    id: 'jadwal-booking',
    step: '03',
    shortLabel: 'Booking',
    audience: 'Untuk Tamu / Umum',
    title: 'Cek Jadwal Kosong & Ajukan Booking Fasilitas',
    duration: 9.5,
    caption:
      'Buka tab Jadwal dan Booking Fasilitas untuk melihat ruang yang sudah terisi secara langsung agar pengajuan peminjaman tidak bentrok.',
    narration:
      'Jika ingin meminjam aula, lapangan, atau laboratorium, buka tab Jadwal dan Booking Fasilitas. Periksa slot yang sudah terisi agar jadwal tidak bentrok, lalu kirimkan pengajuan peminjaman fasilitas Anda.',
  },
  {
    id: 'kode-tiket',
    step: '04',
    shortLabel: 'Kode Tiket',
    audience: 'Untuk Tamu / Umum',
    title: 'Simpan Kode Tiket Resmi Berawalan TAMU',
    duration: 8.5,
    caption:
      'Setiap permohonan langsung menghasilkan kode tiket unik (TAMU-...). Salin dan simpan kode tersebut untuk memantau status verifikasi.',
    narration:
      'Setelah formulir dikirim, sistem langsung menerbitkan kode tiket pelacakan resmi berawalan TAMU. Salin dan simpan kode ini sebagai bukti pengajuan sekaligus kunci untuk mengecek status permohonan Anda.',
  },
  {
    id: 'lacak-status',
    step: '05',
    shortLabel: 'Lacak Status',
    audience: 'Untuk Tamu / Umum',
    title: 'Lacak Progres & Balasan Admin Real-Time',
    duration: 9.5,
    caption:
      'Masukkan kode TAMU di tab Lacak Status Tiket untuk melihat tahapan Diajukan, Diproses, hingga Disetujui beserta nomor registrasi resmi.',
    narration:
      'Kapan saja Anda bisa membuka tab Lacak Status Tiket dan memasukkan kode TAMU Anda. Progres verifikasi mulai dari diajukan, diproses, hingga disetujui lengkap dengan nomor registrasi dan catatan admin akan tampil otomatis.',
  },
  {
    id: 'panel-admin',
    step: '06',
    shortLabel: 'Admin TU',
    audience: 'Khusus Admin TU',
    title: 'Dashboard Admin Terkunci NIP & Password',
    duration: 9.5,
    caption:
      'Petugas Tata Usaha masuk via tombol Login memakai NIP & Password terdaftar untuk memproses tiket tamu, agenda surat, disposisi, dan kelola admin.',
    narration:
      'Sementara itu, bagi petugas Tata Usaha, silakan masuk lewat tombol Login di pojok kanan atas memakai NIP dan password terdaftar untuk memverifikasi tiket tamu, mencatat agenda surat, disposisi, serta mengelola akun admin.',
  },
];

const TOTAL_SECONDS = TUTORIAL_SCENES.reduce((acc, s) => acc + s.duration, 0);

function formatClock(sec) {
  const s = Math.max(0, Math.min(Math.ceil(TOTAL_SECONDS), Math.floor(sec)));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getSceneIndexForTime(sec) {
  let acc = 0;
  for (let i = 0; i < TUTORIAL_SCENES.length; i += 1) {
    acc += TUTORIAL_SCENES[i].duration;
    if (sec < acc || i === TUTORIAL_SCENES.length - 1) {
      return i;
    }
  }
  return TUTORIAL_SCENES.length - 1;
}

function getSceneStartTime(index) {
  return TUTORIAL_SCENES.slice(0, index).reduce((sum, s) => sum + s.duration, 0);
}

function pickIndonesianVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  // Prioritaskan suara Bahasa Indonesia yang natural (Google Bahasa Indonesia / Microsoft / id-ID)
  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith('id') &&
        (v.name.toLowerCase().includes('google') ||
          v.name.toLowerCase().includes('natural') ||
          v.name.toLowerCase().includes('gadis') ||
          v.name.toLowerCase().includes('damayanti'))
    ) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('id')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('ms')) ||
    null
  );
}

export default function TutorialVideoModal({ open, onClose, onStartNow }) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [isVoiceOn, setIsVoiceOn] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);

  const voicesRef = useRef([]);
  const lastSpokenSceneRef = useRef(-1);
  const speechActiveRef = useRef(false);
  const holdCounterRef = useRef(0);

  const stopSpeech = useCallback(() => {
    speechActiveRef.current = false;
    setIsSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Abaikan jika browser membatasi cancel
      }
    }
  }, []);

  const speakScene = useCallback(
    (index) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceSupported(false);
        return;
      }
      const scene = TUTORIAL_SCENES[index];
      if (!scene) return;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(scene.narration);
        utterance.lang = 'id-ID';
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        const currentVoices = window.speechSynthesis.getVoices();
        if (currentVoices.length > 0) {
          voicesRef.current = currentVoices;
        }
        const idVoice = pickIndonesianVoice(voicesRef.current);
        if (idVoice) {
          utterance.voice = idVoice;
        }

        utterance.onstart = () => {
          speechActiveRef.current = true;
          setIsSpeaking(true);
        };
        utterance.onend = () => {
          speechActiveRef.current = false;
          setIsSpeaking(false);
        };
        utterance.onerror = () => {
          speechActiveRef.current = false;
          setIsSpeaking(false);
        };

        speechActiveRef.current = true;
        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
      } catch {
        speechActiveRef.current = false;
        setIsSpeaking(false);
      }
    },
    []
  );

  // Muat daftar voice browser (termasuk async onvoiceschanged)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceSupported(false);
      return undefined;
    }
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices() || [];
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      if (window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Reset saat modal dibuka / tutup bersih saat ditutup
  useEffect(() => {
    if (!open) {
      stopSpeech();
      lastSpokenSceneRef.current = -1;
      return;
    }
    setElapsed(0);
    setIsPlaying(true);
    lastSpokenSceneRef.current = -1;
    holdCounterRef.current = 0;
  }, [open, stopSpeech]);

  // Pastikan suara berhenti saat komponen unmount
  useEffect(() => () => stopSpeech(), [stopSpeech]);

  const sceneIndex = getSceneIndexForTime(elapsed);

  // Jalankan dubbing otomatis setiap pindah scene saat diputar & dubbing aktif
  useEffect(() => {
    if (!open) return;
    if (!isPlaying || !isVoiceOn) {
      stopSpeech();
      return;
    }
    if (lastSpokenSceneRef.current !== sceneIndex) {
      lastSpokenSceneRef.current = sceneIndex;
      holdCounterRef.current = 0;
      speakScene(sceneIndex);
    }
  }, [open, isPlaying, isVoiceOn, sceneIndex, speakScene, stopSpeech]);

  // Timer pemutar video (menunggu halus hingga kalimat dubbing selesai sebelum ganti scene)
  useEffect(() => {
    if (!open || !isPlaying) return undefined;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const curIdx = getSceneIndexForTime(prev);
        const curSceneEnd = getSceneStartTime(curIdx) + TUTORIAL_SCENES[curIdx].duration;
        const nextVal = +(prev + 0.1).toFixed(1);

        // Jika dubbing masih membaca kalimat terakhir di scene ini, tahan sebentar (maks 4 detik) agar tidak terpotong
        if (
          isVoiceOn &&
          speechActiveRef.current &&
          nextVal >= curSceneEnd - 0.12 &&
          holdCounterRef.current < 40
        ) {
          holdCounterRef.current += 1;
          return prev;
        }

        if (nextVal >= TOTAL_SECONDS) {
          setIsPlaying(false);
          return TOTAL_SECONDS;
        }
        return nextVal;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [open, isPlaying, isVoiceOn]);

  // Shortcut keyboard (Escape tutup, Space jeda/putar, M mute dubbing)
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        stopSpeech();
        onClose();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key.toLowerCase() === 'm') {
        setIsVoiceOn((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose, stopSpeech]);

  if (!open) return null;

  const sceneStart = getSceneStartTime(sceneIndex);
  const currentScene = TUTORIAL_SCENES[sceneIndex];
  const sceneProgress = Math.min(1, Math.max(0, (elapsed - sceneStart) / currentScene.duration));
  const progressPct = (elapsed / TOTAL_SECONDS) * 100;

  const handleTogglePlay = () => {
    if (elapsed >= TOTAL_SECONDS) {
      lastSpokenSceneRef.current = -1;
      setElapsed(0);
      setIsPlaying(true);
    } else if (isPlaying) {
      stopSpeech();
      setIsPlaying(false);
    } else {
      lastSpokenSceneRef.current = -1;
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    stopSpeech();
    lastSpokenSceneRef.current = -1;
    holdCounterRef.current = 0;
    setElapsed(0);
    setIsPlaying(true);
  };

  const handleJumpScene = (index) => {
    stopSpeech();
    lastSpokenSceneRef.current = -1;
    holdCounterRef.current = 0;
    setElapsed(getSceneStartTime(index));
    setIsPlaying(true);
  };

  const handleScrub = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const nextSec = +(ratio * TOTAL_SECONDS).toFixed(1);
    stopSpeech();
    lastSpokenSceneRef.current = -1;
    holdCounterRef.current = 0;
    setElapsed(nextSec);
  };

  const handleToggleVoice = () => {
    setIsVoiceOn((prev) => {
      const next = !prev;
      if (!next) {
        stopSpeech();
      } else {
        lastSpokenSceneRef.current = -1;
      }
      return next;
    });
  };

  const handleCloseModal = () => {
    stopSpeech();
    onClose();
  };

  // Helper animasi ketikan real-time pada tiap scene
  const typedJenis = 'Permohonan Kunjungan Industri'.slice(
    0,
    Math.min(29, Math.ceil(sceneProgress * 46))
  );
  const typedInstansi = 'PT Telkom Akses Purwokerto'.slice(
    0,
    Math.min(26, Math.max(0, Math.ceil((sceneProgress - 0.25) * 44)))
  );
  const typedTicketLookup = 'TAMU-20261207-X9K2'.slice(
    0,
    Math.min(18, Math.ceil(sceneProgress * 40))
  );
  const typedAdminNip = '123456'.slice(0, Math.min(6, Math.ceil(sceneProgress * 18)));
  const typedAdminPass = '••••••••'.slice(
    0,
    Math.min(8, Math.max(0, Math.ceil((sceneProgress - 0.18) * 24)))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Panduan Video Layanan Tamu dan Sistem Administrasi Persuratan"
      onClick={handleCloseModal}
    >
      <div
        className="w-full max-w-4xl bg-[#111215] text-white rounded-2xl border border-white/10 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar Pemutar Video */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-center justify-between gap-3 bg-[#16181D]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#CD0B20] shrink-0" aria-hidden="true" />
            <p className="font-display text-xs sm:text-sm font-bold text-white truncate">
              Panduan Layanan Tamu &amp; Persuratan — SMK Telkom Purwokerto
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Indikator & Tombol Dubbing Suara */}
            {voiceSupported && (
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={isVoiceOn ? 'Matikan dubbing suara' : 'Aktifkan dubbing suara'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                  isVoiceOn
                    ? 'bg-[#CD0B20]/20 text-red-100 border-[#CD0B20]/50 hover:bg-[#CD0B20]/30'
                    : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white'
                }`}
              >
                {isVoiceOn ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#FF5A6B] shrink-0" aria-hidden="true" />
                    <span>Dubbing ID</span>
                    {isSpeaking && isPlaying && (
                      <span className="inline-flex items-end gap-[2px] h-2.5 ml-0.5" aria-hidden="true">
                        <span className="w-[2px] h-2 bg-[#FF5A6B] rounded-full animate-pulse" />
                        <span className="w-[2px] h-2.5 bg-white rounded-full animate-bounce" />
                        <span className="w-[2px] h-1.5 bg-[#FF5A6B] rounded-full animate-pulse" />
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Dubbing Mati</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Tutup panduan video"
              className="w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Layar Cinema 16:9 Interaktif */}
        <div className="relative aspect-[16/9] bg-gradient-to-br from-[#16171C] via-[#101115] to-[#1D0D10] overflow-hidden flex flex-col justify-between p-4 sm:p-7">
          {/* Grid halus latar */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
            aria-hidden="true"
          />

          {/* Header Scene */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/10 text-[11px] font-semibold text-white min-w-0">
              <span className="text-[#FF5A6B] font-mono shrink-0">STEP {currentScene.step}</span>
              <span className="text-white/35 shrink-0">•</span>
              <span className="truncate">{currentScene.title}</span>
            </div>

            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 border ${
                currentScene.id === 'panel-admin'
                  ? 'bg-amber-500/15 text-amber-200 border-amber-400/30'
                  : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
              }`}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              {currentScene.audience}
            </span>
          </div>

          {/* Konten Animasi Tiap Scene (6 Scene Lengkap) */}
          <div className="relative z-10 flex-1 flex items-center justify-center my-2 sm:my-3">
            {/* SCENE 01: BUKA PORTAL TAMU TANPA LOGIN */}
            {sceneIndex === 0 && (
              <div className="w-full max-w-2xl rounded-xl overflow-hidden border border-white/15 shadow-2xl bg-gradient-to-br from-[#CD0B20] via-[#B4091B] to-[#7D0613] p-5 sm:p-6 text-center space-y-4">
                <div className="flex items-center justify-between text-[10px] text-white/80 border-b border-white/15 pb-2.5">
                  <span className="font-bold tracking-wide">SMK TELKOM PURWOKERTO</span>
                  <div className="flex items-center gap-3">
                    <span className="hidden sm:inline">Beranda · Layanan · Alur Kerja</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white font-semibold">
                      Login Admin
                    </span>
                  </div>
                </div>

                <div className="space-y-2 py-1">
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
                    Kelola Persuratan{' '}
                    <span className="text-[#FFE082]">Tertib &amp; Terintegrasi</span>
                  </p>
                  <p className="text-[11px] sm:text-xs text-red-100/90 max-w-md mx-auto">
                    Tamu, instansi luar, dan mitra industri dapat langsung mengirim surat atau
                    mengajukan peminjaman fasilitas tanpa akun.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-3 pt-1">
                  <span className="px-4 py-2 rounded-full bg-white/15 border border-white/35 text-[11px] font-semibold text-white/90">
                    Lihat Panduan
                  </span>
                  <span
                    className={`inline-flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full bg-white text-[#CD0B20] text-xs font-bold shadow-xl transition-all duration-300 ${
                      sceneProgress > 0.45
                        ? 'scale-110 ring-4 ring-[#FFE082]/70'
                        : 'scale-100'
                    }`}
                  >
                    <span>MULAI SEKARANG</span>
                    <span className="w-6 h-6 rounded-full bg-[#CD0B20] text-white flex items-center justify-center">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </span>
                </div>

                {sceneProgress > 0.62 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-emerald-100 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Langsung Masuk ke Portal Layanan Tamu (Tanpa Login)</span>
                  </div>
                )}
              </div>
            )}

            {/* SCENE 02: KIRIM SURAT & KETIK JENIS LAYANAN SENDIRI */}
            {sceneIndex === 1 && (
              <div className="w-full max-w-xl bg-white text-zinc-900 rounded-xl shadow-2xl border border-zinc-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-[#FAFAFB] border-b border-zinc-200 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-900">
                    <FileText className="w-3.5 h-3.5 text-[#CD0B20]" />
                    Tab 1: Kirim Surat / Permohonan Tamu
                  </span>
                  <span className="text-[10px] font-semibold text-[#CD0B20] bg-red-50 px-2 py-0.5 rounded">
                    Bisa Ketik Sendiri
                  </span>
                </div>

                <div className="p-4 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <p className="text-[10px] font-semibold text-zinc-500 mb-1">
                        Jenis Layanan (Ketik Bebas) *
                      </p>
                      <div className="px-2.5 py-1.5 rounded-lg border-2 border-[#CD0B20] bg-red-50/30 font-medium text-zinc-900 flex items-center justify-between min-h-[30px]">
                        <span className="truncate">{typedJenis || 'Ketik keperluan...'}</span>
                        <span className="w-0.5 h-3.5 bg-[#CD0B20] animate-pulse shrink-0" />
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-zinc-500 mb-1">Unit Tujuan *</p>
                      <div className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 font-medium text-zinc-800">
                        Humas / HUM
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <p className="text-[10px] font-semibold text-zinc-500 mb-1">
                        Asal Instansi / Lembaga *
                      </p>
                      <div className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 truncate min-h-[30px]">
                        {typedInstansi || 'Nama instansi...'}
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-zinc-500 mb-1 flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5 text-emerald-600" />
                        Kontak WA / Email (Privat) *
                      </p>
                      <div className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/40 font-mono text-[11px] text-zinc-800">
                        0812-2701-XXXX
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-emerald-700 font-medium inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Kontak hanya terlihat oleh Admin TU
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                        sceneProgress > 0.72
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#CD0B20] text-white'
                      }`}
                    >
                      <Send className="w-3 h-3" />
                      <span>{sceneProgress > 0.72 ? 'Terkirim ✓' : 'Kirim Permohonan'}</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* SCENE 03: CEK JADWAL & AJUKAN BOOKING FASILITAS */}
            {sceneIndex === 2 && (
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                <div className="sm:col-span-5 bg-white text-zinc-900 rounded-xl border border-zinc-200 p-3.5 space-y-2.5 shadow-xl">
                  <p className="text-[11px] font-bold text-zinc-900 flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[#CD0B20]" />
                    Jadwal Fasilitas Terisi
                  </p>
                  <div className="space-y-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-zinc-50 border border-zinc-200 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-zinc-900 truncate">Lapangan Utama</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Disetujui
                        </span>
                      </div>
                      <p className="font-mono text-[10px] text-zinc-500">08 Jan · 08:00–11:00</p>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-50 border border-zinc-200 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-zinc-900 truncate">Aula Serbaguna</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Disetujui
                        </span>
                      </div>
                      <p className="font-mono text-[10px] text-zinc-500">12 Jan · 13:00–16:00</p>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-7 bg-white text-zinc-900 rounded-xl border border-zinc-200 p-3.5 space-y-2.5 shadow-xl">
                  <p className="text-[11px] font-bold text-zinc-900">
                    Tab 2: Pengajuan Peminjaman Fasilitas
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-zinc-50 border border-zinc-200">
                      <p className="text-[9px] text-zinc-400">Fasilitas</p>
                      <p className="font-semibold text-zinc-900 truncate">Aula Serbaguna</p>
                    </div>
                    <div className="p-2 rounded-lg bg-zinc-50 border border-zinc-200">
                      <p className="text-[9px] text-zinc-400">Tanggal &amp; Jam</p>
                      <p className="font-mono font-semibold text-zinc-900">
                        {sceneProgress < 0.45 ? '12 Jan · 14:00' : '15 Jan · 09:00'}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`p-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-2 transition-all duration-300 ${
                      sceneProgress < 0.45
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {sceneProgress < 0.45
                        ? 'Peringatan: Slot bentrok! Coba pilih tanggal lain.'
                        : 'Slot 15 Jan 09:00–12:00 TERSEDIA & Siap Diajukan ✓'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* SCENE 04: KODE TIKET PELACAKAN RESMI */}
            {sceneIndex === 3 && (
              <div className="w-full max-w-lg bg-white text-zinc-900 rounded-xl shadow-2xl border-2 border-emerald-300 overflow-hidden">
                <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-display text-xs sm:text-sm font-bold text-zinc-900">
                      Permohonan Berhasil Dikirim!
                    </p>
                    <p className="text-[10px] text-zinc-600">
                      Simpan kode tiket resmi berikut untuk melacak status Anda.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Kode Tiket Pelacakan
                      </p>
                      <p className="font-mono text-lg sm:text-xl font-extrabold text-[#CD0B20] tracking-tight mt-0.5">
                        TAMU-20261207-X9K2
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                        sceneProgress > 0.5
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border border-zinc-300 text-zinc-800'
                      }`}
                    >
                      {sceneProgress > 0.5 ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Kode Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin Kode</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-zinc-400" />
                      PT Telkom Akses Purwokerto
                    </span>
                    <span className="font-semibold text-[#CD0B20]">Lacak Status Tiket →</span>
                  </div>
                </div>
              </div>
            )}

            {/* SCENE 05: LACAK STATUS TIKET REAL-TIME */}
            {sceneIndex === 4 && (
              <div className="w-full max-w-xl bg-white text-zinc-900 rounded-xl shadow-2xl border border-zinc-200 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3 py-1.5 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center gap-2 font-mono text-xs font-bold text-zinc-900">
                    <Search className="w-3.5 h-3.5 text-[#CD0B20] shrink-0" />
                    <span>{typedTicketLookup || 'TAMU-...'}</span>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-[#CD0B20] text-white text-xs font-semibold shrink-0">
                    Cek Status
                  </span>
                </div>

                {/* Stepper 3 Tahap Animasi */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { label: '1. Diajukan', activeAt: 0.15 },
                    { label: '2. Diproses TU', activeAt: 0.45 },
                    { label: '3. Disetujui ✓', activeAt: 0.7 },
                  ].map((st) => {
                    const reached = sceneProgress >= st.activeAt;
                    return (
                      <div
                        key={st.label}
                        className={`py-2 px-2 rounded-lg border text-[11px] font-bold transition-all duration-300 ${
                          reached
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-zinc-50 border-zinc-200 text-zinc-400'
                        }`}
                      >
                        {st.label}
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 rounded-lg bg-red-50/50 border border-red-100 text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-700">Balasan Admin Tata Usaha</span>
                    <span className="font-mono text-[10px] font-bold text-emerald-700">
                      {sceneProgress >= 0.7 ? 'AM.004/HUM/SMKTEL/12/2026' : 'Menunggu Verifikasi'}
                    </span>
                  </div>
                  <p className="text-zinc-600 leading-relaxed">
                    {sceneProgress >= 0.7
                      ? 'Permohonan kunjungan telah disetujui dan tercatat resmi di Buku Agenda Masuk sekolah.'
                      : 'Berkas permohonan telah diterima Tata Usaha dan sedang ditinjau oleh unit terkait.'}
                  </p>
                </div>
              </div>
            )}

            {/* SCENE 06: KHUSUS ADMIN TU (NIP + PASSWORD & KELOLA TERPADU) */}
            {sceneIndex === 5 && (
              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-5 bg-white text-zinc-900 rounded-xl shadow-2xl border border-zinc-200 overflow-hidden">
                  <div className="h-1 bg-[#CD0B20]" />
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="font-display text-xs font-bold text-zinc-900">Login Admin TU</p>
                      <span className="inline-flex items-center gap-1 text-[9px] font-bold text-[#CD0B20] bg-red-50 px-1.5 py-0.5 rounded">
                        <Lock className="w-2.5 h-2.5" /> Khusus NIP
                      </span>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-zinc-50 font-mono text-[11px]">
                      {typedAdminNip || 'NIP Pegawai'}
                    </div>
                    <div className="px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-zinc-50 flex items-center gap-1.5 text-[11px]">
                      <KeyRound className="w-3 h-3 text-zinc-400" />
                      <span className="tracking-widest">{typedAdminPass || '••••••••'}</span>
                    </div>
                    <div
                      className={`py-1.5 rounded-lg text-center text-[11px] font-semibold transition-colors ${
                        sceneProgress > 0.5
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#CD0B20] text-white'
                      }`}
                    >
                      {sceneProgress > 0.5 ? 'Akses Admin Terverifikasi ✓' : 'Masuk Dashboard'}
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-7 grid grid-cols-2 gap-2.5">
                  {[
                    {
                      title: 'Layanan Tamu',
                      desc: '1-klik ke Agenda / Booking',
                      Icon: Inbox,
                    },
                    {
                      title: 'Agenda & Nomor Auto',
                      desc: 'Format SMKTEL anti ganda',
                      Icon: Send,
                    },
                    {
                      title: 'Disposisi Pimpinan',
                      desc: 'Instruksi cepat 7 unit',
                      Icon: FileCheck2,
                    },
                    {
                      title: 'Kelola Admin',
                      desc: 'Atur akun NIP & peran TU',
                      Icon: ShieldCheck,
                    },
                  ].map(({ title, desc, Icon }) => (
                    <div
                      key={title}
                      className="bg-white/95 text-zinc-900 rounded-xl p-3 border border-white/20 shadow-lg space-y-1"
                    >
                      <div className="w-7 h-7 rounded-lg bg-red-50 text-[#CD0B20] flex items-center justify-center">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <p className="text-xs font-bold leading-snug">{title}</p>
                      <p className="text-[10px] text-zinc-500 leading-snug">{desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Subtitle Bawah Seperti Video */}
          <div className="relative z-10 text-center max-w-2xl mx-auto">
            <p className="px-3.5 py-1.5 rounded-lg bg-black/70 border border-white/10 text-[11px] sm:text-[13px] text-zinc-100 leading-relaxed">
              {currentScene.caption}
            </p>
          </div>
        </div>

        {/* Kontrol Pemutar Video (Progress Bar + Play/Pause + Mute + 6 Step Switcher) */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#16181D] border-t border-white/10 space-y-3">
          {/* Interactive Progress Scrubber */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Progress panduan video"
            aria-valuemin={0}
            aria-valuemax={Math.round(TOTAL_SECONDS)}
            aria-valuenow={Math.round(elapsed)}
            onClick={handleScrub}
            className="w-full h-2 rounded-full bg-white/15 cursor-pointer overflow-hidden"
          >
            <div
              className="h-full bg-[#CD0B20] transition-all duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#CD0B20] hover:bg-[#A8091A] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Jeda</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{elapsed >= TOTAL_SECONDS ? 'Putar Ulang' : 'Putar'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label="Ulangi dari awal"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <span className="ml-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                {formatClock(elapsed)} / {formatClock(TOTAL_SECONDS)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {TUTORIAL_SCENES.map((scene, idx) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleJumpScene(idx)}
                  title={`${scene.step}. ${scene.title}`}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    idx === sceneIndex
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                  }`}
                >
                  {scene.step}
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  onClose();
                  if (onStartNow) onStartNow();
                }}
                className="ml-1 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
              >
                Buka Layanan Tamu →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
