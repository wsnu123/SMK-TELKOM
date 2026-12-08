import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Login({ onBackToLobby, onLoginSuccess, onGoToPublic }) {
  const { loginWithNip } = useAuth();

  const [nip, setNip] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoadingNip, setIsLoadingNip] = useState(false);

  const handleNipSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setIsLoadingNip(true);

    try {
      const result = await loginWithNip(nip, password);
      if (!result.success) {
        setErrorMessage(result.message || 'NIP atau Password tidak valid.');
      } else if (onLoginSuccess) {
        onLoginSuccess();
      }
    } finally {
      setIsLoadingNip(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#1F2937] flex flex-col">
      {/* Top Header Ringkas dengan 2 Logo Resmi */}
      <header className="bg-white border-b border-zinc-200 px-4 sm:px-6 h-16 flex items-center">
        <div className="max-w-[1360px] w-full mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLobby}
            aria-label="Kembali ke beranda SMK Telkom Purwokerto"
            className="flex items-center shrink-0"
          >
            <img
              src="/logo-smk-telkom.png"
              alt="Logo SMK Telkom Purwokerto"
              className="h-9 sm:h-10 w-auto object-contain shrink-0"
            />
          </button>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs sm:text-sm font-medium text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Kembali ke Home</span>
            </button>

            <div className="hidden sm:block h-5 w-px bg-zinc-200 shrink-0" aria-hidden="true" />

            <img
              src="/logo-nextgen-telkom.png"
              alt="Logo NextGen Telkom"
              className="hidden sm:block h-7 sm:h-8 w-auto object-contain shrink-0"
            />
          </div>
        </div>
      </header>

      {/* Form Login Admin Khusus NIP & Password */}
      <main className="flex-1 flex flex-col justify-center items-center p-4 sm:p-6">
        <div className="w-full max-w-[400px] space-y-5">
          <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-sm overflow-hidden">
            <div className="h-1.5 w-full bg-[#CD0B20]" aria-hidden="true" />

            <div className="p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5 text-center">
                <p className="text-xs font-semibold text-[#CD0B20] tracking-wide">
                  SMK Telkom Purwokerto
                </p>
                <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
                  Login Internal Sekolah
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500">
                  Akses Kepala Sekolah, Admin TU, serta Bapak/Ibu Guru &amp; TPA (pengajuan surat
                  &amp; sertifikat) menggunakan NIP &amp; Password.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-[#CD0B20] flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Form NIP & Password */}
              <form onSubmit={handleNipSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="login-nip"
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    NIP / Username
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="login-nip"
                      type="text"
                      autoComplete="username"
                      value={nip}
                      onChange={(e) => setNip(e.target.value)}
                      placeholder="Masukkan NIP guru atau username"
                      className="w-full h-11 pl-10 pr-3.5 text-sm font-mono bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full h-11 pl-10 pr-11 text-sm bg-white border border-zinc-300 rounded-lg focus:border-[#CD0B20] focus:ring-2 focus:ring-red-100 outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 flex items-center justify-center transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoadingNip}
                  className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-[#CD0B20] hover:bg-[#A8091A] rounded-lg transition-colors disabled:opacity-60"
                >
                  {isLoadingNip ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" aria-hidden="true" />
                      <span>Masuk Portal Internal</span>
                    </>
                  )}
                </button>
              </form>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Pendaftaran akun hanya dapat dilakukan oleh Super Admin.</span>
              </div>

              {onGoToPublic && (
                <div className="pt-3 border-t border-zinc-100 text-center">
                  <p className="text-xs text-zinc-500 mb-1.5">
                    Tamu dari instansi luar atau masyarakat umum?
                  </p>
                  <button
                    type="button"
                    onClick={onGoToPublic}
                    className="text-xs font-semibold text-[#CD0B20] hover:text-[#A8091A] hover:underline"
                  >
                    Buka Portal Layanan Tamu / Umum →
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="text-center text-xs text-zinc-500">
            © 2026 SMK Telkom Purwokerto • Telkom Schools
          </p>
        </div>
      </main>
    </div>
  );
}
