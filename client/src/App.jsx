import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { createClient } from '@supabase/supabase-js';
import schoolLogo from '../../Image/Logo.jpeg';
import {
  BookOpen, LayoutDashboard, Users, GraduationCap, LibraryBig, HandCoins,
  RotateCcw, Clock3, CircleUserRound, LogOut, Search, Plus, Pencil, Ban, Trash2,
  ChevronRight, AlertTriangle, Check, X, KeyRound, Camera
} from 'lucide-react';

const SCHOOL_NAME = 'Perpustakaan Karya Guna 2 Bekasi';
const SCHOOL_TAGLINE = 'Cerdas Berliterasi, Raih Masa Depan';
const MAX_ACTIVE_LOANS = 3;
const DEFAULT_LOAN_DAYS = 7;
const FINE_PER_DAY = 1000;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const AuthContext = createContext(null);

function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return undefined;
    }
    const load = async (authSession) => {
      setSession(authSession);
      if (!authSession?.user) {
        setProfile(null);
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', authSession.user.id).maybeSingle();
      if (error) console.error(error);
      setProfile(data);
      setLoading(false);
    };
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, authSession) => load(authSession));
    return () => subscription.subscription.unsubscribe();
  }, []);

  const signIn = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };
  const signUp = async ({ email, password, name, identifier }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, identifier },
        emailRedirectTo: `${window.location.origin}/login`
      }
    });
    if (error) throw error;
    if (data.user?.identities?.length === 0) {
      throw new Error('Email sudah terdaftar. Silakan masuk atau gunakan email lain.');
    }
    return data;
  };
  const resendSignupConfirmation = async (email) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/login` }
    });
    if (error) throw error;
  };
  const signOut = async () => supabase.auth.signOut();
  const refreshProfile = async () => {
    if (!session?.user) return null;
    const { data, error } = await supabase.from('profiles').select('*').eq('user_id', session.user.id).maybeSingle();
    if (error) throw error;
    setProfile(data);
    return data;
  };
  const updatePassword = async (password) => supabase.auth.updateUser({ password });

  return (
    <AuthContext.Provider value={{ supabase, session, profile, loading, signIn, signUp, resendSignupConfirmation, signOut, refreshProfile, updatePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

const useAuth = () => useContext(AuthContext);

function ConfigError() {
  return (
    <main className="setup-error" role="alert">
      <div className="setup-error-card">
        <AlertTriangle size={28} />
        <h1>Konfigurasi Supabase belum tersedia</h1>
        <p>Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY, lalu jalankan ulang aplikasi.</p>
      </div>
    </main>
  );
}

function Login() {
  const { signIn, signUp, resendSignupConfirmation, profile } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsEmailConfirmation, setNeedsEmailConfirmation] = useState(false);

  useEffect(() => {
    if (profile) navigate(profile.active ? `/${profile.role}` : '/pending', { replace: true });
  }, [profile, navigate]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setNeedsEmailConfirmation(false);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password);
      } else {
        const result = await signUp({
          email: email.trim(),
          password,
          name: name.trim(),
          identifier: identifier.trim()
        });
        setMessage(result.session
          ? 'Permintaan akun terkirim. Tunggu persetujuan admin sebelum menggunakan layanan.'
          : 'Permintaan akun tersimpan. Periksa email untuk konfirmasi, lalu tunggu persetujuan admin.');
        setPassword('');
        setMode('login');
      }
    } catch (err) {
      const errorCode = String(err.code || '').toLowerCase();
      const errorMessage = String(err.message || '');
      const emailNotConfirmed = errorCode === 'email_not_confirmed'
        || errorMessage.toLowerCase().includes('email not confirmed');
      const rateLimited = err.status === 429
        || errorCode.includes('rate_limit')
        || errorCode.includes('rate-limit')
        || errorMessage.toLowerCase().includes('rate limit');
      setNeedsEmailConfirmation(mode === 'login' && emailNotConfirmed);
      setError(emailNotConfirmed
        ? 'Email ini belum dikonfirmasi. Persetujuan admin tidak menggantikan konfirmasi email. Konfirmasi melalui tautan yang dikirim ke email, atau kirim ulang tautan di bawah.'
        : rateLimited
          ? 'Terlalu banyak permintaan pendaftaran atau email konfirmasi. Tunggu beberapa menit sebelum mencoba lagi. Admin dapat mengatur SMTP khusus di Supabase untuk batas email yang lebih sesuai.'
        : errorMessage === 'Invalid login credentials'
          ? 'Email atau kata sandi tidak sesuai.'
          : errorMessage);
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await resendSignupConfirmation(email.trim());
      setMessage('Tautan konfirmasi dikirim ulang. Periksa kotak masuk dan folder spam.');
      setNeedsEmailConfirmation(false);
    } catch (err) {
      const errorCode = String(err.code || '').toLowerCase();
      const rateLimited = err.status === 429
        || errorCode.includes('rate_limit')
        || errorCode.includes('rate-limit')
        || String(err.message || '').toLowerCase().includes('rate limit');
      setError(rateLimited
        ? 'Pengiriman email sedang dibatasi Supabase. Tunggu sebelum meminta tautan baru.'
        : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-aside" aria-label="Identitas perpustakaan">
        <div className="brand auth-brand">
          <span className="brand-logo"><img src={schoolLogo} alt="" /></span>
          <span>{SCHOOL_NAME}<small>{SCHOOL_TAGLINE}</small></span>
        </div>
        <div className="aside-content">
          <p className="eyebrow">Layanan perpustakaan</p>
          <h1>Satu tempat untuk koleksi dan aktivitas membaca.</h1>
          <p>Kelola peminjaman, pengembalian, dan katalog dalam satu tampilan yang mudah digunakan.</p>
        </div>
        <p className="aside-footer">Akses berdasarkan peran pengguna.</p>
      </section>
      <section className="auth-main">
        <form className="auth-form" onSubmit={submit}>
          <p className="eyebrow">{mode === 'login' ? 'Selamat datang kembali' : 'Akun perpustakaan'}</p>
          <h2>{mode === 'login' ? 'Masuk ke Pustaka' : 'Daftar sebagai Siswa'}</h2>
          <p className="form-intro">{mode === 'login'
            ? 'Masuk dengan akun perpustakaan atau ajukan akses baru.'
            : 'Akun baru menunggu persetujuan admin sebelum dapat digunakan.'}</p>
          {error && <div className="alert-error" role="alert"><AlertTriangle size={18} />{error}</div>}
          {message && <div className="success-state" role="status"><Check size={18} />{message}</div>}
          {needsEmailConfirmation && (
            <button type="button" className="secondary-button resend-button" onClick={resendConfirmation} disabled={busy || !email.trim()}>
              {busy ? 'Mengirim...' : 'Kirim ulang email konfirmasi'}
            </button>
          )}
          {mode === 'register' && <>
            <div className="field">
              <label htmlFor="register-name">Nama lengkap</label>
              <input id="register-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Nama sesuai data sekolah" />
            </div>
            <div className="field">
              <label htmlFor="register-identifier">NIS</label>
              <input id="register-identifier" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required placeholder="Nomor induk siswa" />
            </div>
          </>}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="nama@sekolah.id" />
          </div>
          <div className="field">
            <label htmlFor="password">{mode === 'login' ? 'Kata sandi' : 'Buat kata sandi'}</label>
            <input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required placeholder="Minimal 8 karakter" />
          </div>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Kirim Permintaan Akun'}</button>
          <p className="auth-switch">
            {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
            <button type="button" className="text-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setMessage(''); }}>
              {mode === 'login' ? 'Daftar sekarang' : 'Kembali ke login'}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}

function PendingApproval() {
  const { profile, signOut, refreshProfile } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const isPending = profile?.approval_status === 'pending';
  const checkStatus = async () => {
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const currentProfile = await refreshProfile();
      if (!currentProfile?.active) setStatusMessage('Akun masih menunggu persetujuan admin.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  const logout = async () => {
    setBusy(true);
    const { error: signOutError } = await signOut();
    if (signOutError) setError(signOutError.message);
    setBusy(false);
  };

  return (
    <main className="pending-screen">
      <section className="pending-card">
        <span className="brand-mark"><Clock3 size={22} aria-hidden="true" /></span>
        <p className="eyebrow">{isPending ? 'Permintaan diterima' : 'Akun tidak aktif'}</p>
        <h1>{isPending ? 'Akun menunggu persetujuan' : 'Akun belum dapat digunakan'}</h1>
        <p>{isPending
          ? `Hai ${profile?.name || 'pengguna'}, admin akan meninjau permintaan akun Anda. Anda baru dapat masuk setelah akun diaktifkan.`
          : `Hai ${profile?.name || 'pengguna'}, hubungi admin perpustakaan untuk informasi tentang status akun Anda.`}</p>
        {error && <div className="alert-error" role="alert">{error}</div>}
        {statusMessage && <div className="success-state" role="status">{statusMessage}</div>}
        <div className="pending-actions">
          <button type="button" className="secondary-button" onClick={checkStatus} disabled={busy}>Periksa Status</button>
          <button type="button" className="primary-button" onClick={logout} disabled={busy}>{busy ? 'Memproses...' : 'Keluar'}</button>
        </div>
      </section>
    </main>
  );
}

function RequireRole({ children, roles }) {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingState label="Memuat akun..." />;
  if (!profile) return <Navigate to="/login" replace />;
  if (!roles.includes(profile.role)) return <Navigate to={`/${profile.role}`} replace />;
  return children;
}

function LoadingState({ label = 'Memuat data...' }) {
  return <div className="state-box" role="status"><span className="spinner" />{label}</div>;
}

function EmptyState({ title, description, action }) {
  return (
    <div className="empty-state">
      <BookOpen size={30} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

function ErrorState({ error, retry }) {
  return (
    <div className="alert-error" role="alert">
      <AlertTriangle size={18} />
      <span>{error}</span>
      {retry && <button type="button" className="secondary-button" onClick={retry}>Coba lagi</button>}
    </div>
  );
}

function Modal({ open, title, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="Tutup" onClick={onClose}><X size={20} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function ProfileAvatar({ profile, className = '' }) {
  return profile?.avatar_url
    ? <img className={`avatar ${className}`} src={profile.avatar_url} alt="" />
    : <span className={`avatar ${className}`}>{profile?.name?.charAt(0)?.toUpperCase() || 'U'}</span>;
}

function AppShell({ children }) {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const role = profile?.role;
  const items = [
    { to: `/${role}`, label: 'Beranda', icon: LayoutDashboard, roles: ['admin', 'guru', 'siswa'] },
    { to: '/buku', label: 'Daftar Buku', icon: LibraryBig, roles: ['admin', 'guru', 'siswa'] },
    { to: '/pinjam', label: 'Pinjam Buku', icon: HandCoins, roles: ['admin', 'guru', 'siswa'] },
    { to: '/pengembalian', label: 'Pengembalian', icon: RotateCcw, roles: ['admin'] },
    { to: '/guru-daftar', label: 'Daftar Guru', icon: GraduationCap, roles: ['admin'] },
    { to: '/siswa-daftar', label: 'Daftar Siswa', icon: Users, roles: ['admin', 'guru'] },
    { to: '/riwayat', label: 'Riwayat Pinjaman', icon: Clock3, roles: ['admin', 'guru', 'siswa'] },
    { to: '/profil', label: 'Profil', icon: CircleUserRound, roles: ['admin', 'guru', 'siswa'] }
  ].filter((item) => item.roles.includes(role));

  const logout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <main className="app-screen">
      <aside className="sidebar">
        <div className="brand sidebar-brand">
          <span className="brand-logo"><img src={schoolLogo} alt="" /></span>
          <span>{SCHOOL_NAME}<small>Sistem perpustakaan sekolah</small></span>
        </div>
        <nav className="nav-list" aria-label="Navigasi utama">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
              <Icon size={20} aria-hidden="true" /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <button type="button" className="sidebar-profile" onClick={logout}>
          <ProfileAvatar profile={profile} />
          <span><strong>{profile?.name || 'Pengguna'}</strong><small>{role}</small></span>
          <LogOut size={18} aria-hidden="true" />
        </button>
      </aside>
      <section className="main-area">
        <header className="topbar">
          <div><p>{SCHOOL_NAME}</p><h1>{items.find((item) => location.pathname === item.to || location.pathname.startsWith(item.to + '/'))?.label || 'Beranda'}</h1></div>
          <div className="topbar-actions">
            <NavLink className="profile-button" to="/profil" aria-label="Buka profil">
              {profile?.avatar_url
                ? <img src={profile.avatar_url} alt="" />
                : <CircleUserRound size={18} />}
            </NavLink>
            <button type="button" className="logout-button" onClick={logout}><LogOut size={17} />Keluar</button>
          </div>
        </header>
        <div className="content">{children}</div>
      </section>
    </main>
  );
}

function Dashboard() {
  const { supabase, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({ books: 0, copies: 0, active: 0, overdue: 0, today: 0, mine: 0, popular: [] });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [booksRes, loansRes, popularRes] = await Promise.all([
        supabase.from('books').select('id,total_copies,available_copies'),
        supabase.from('loans').select('id,status,borrowed_at,due_at,borrower_id'),
        supabase.rpc('popular_books', { period_days: null })
      ]);
      if (booksRes.error) throw booksRes.error;
      if (loansRes.error) throw loansRes.error;
      if (popularRes.error) throw popularRes.error;
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const ownLoans = profile.role === 'admin'
        ? loansRes.data
        : loansRes.data.filter((loan) => loan.borrower_id === profile.user_id);
      const activeLoans = ownLoans.filter((loan) => loan.status === 'dipinjam');
      const overdue = activeLoans.filter((loan) => new Date(loan.due_at) < now).length;
      const todayCount = ownLoans.filter((loan) => loan.borrowed_at?.slice(0, 10) === today).length;
      setData({
        books: booksRes.data.length,
        copies: booksRes.data.reduce((sum, book) => sum + book.available_copies, 0),
        active: activeLoans.length,
        overdue,
        today: todayCount,
        mine: activeLoans.length,
        popular: popularRes.data || []
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [profile?.user_id]);

  if (loading) return <LoadingState label="Memuat ringkasan..." />;
  if (error) return <ErrorState error={error} retry={load} />;

  const cards = profile.role === 'admin'
    ? [
        ['Total judul', data.books],
        ['Stok tersedia', data.copies],
        ['Sedang dipinjam', data.active],
        ['Terlambat', data.overdue],
        ['Transaksi hari ini', data.today]
      ]
    : [
        ['Pinjaman saya', data.mine],
        ['Terlambat', data.overdue],
        ['Buku tersedia', data.copies]
      ];

  return (
    <div className="page-stack">
      <div className="metric-grid">
        {cards.map(([label, value]) => (
          <article className="metric-card" key={label}><p className="metric-label">{label}</p><p className="metric-value">{value}</p></article>
        ))}
      </div>
      <section className="content-card">
        <div className="content-card-head"><div><h2>Buku Populer</h2><p>Urutan berdasarkan jumlah peminjaman sepanjang waktu</p></div></div>
        {data.popular.length ? (
          <div className="top-book-list">
            {data.popular.map((book, index) => (
              <NavLink className="top-book-row" to={`/buku/${book.id}`} key={book.id}>
                <span className="rank-number">{index + 1}</span>
                <span><strong>{book.title}</strong><small>{book.author} · {book.borrow_count} peminjaman</small></span>
                <ChevronRight size={18} aria-hidden="true" />
              </NavLink>
            ))}
          </div>
        ) : <EmptyState title="Belum ada buku populer" description="Peminjaman yang tercatat akan muncul di daftar ini." />}
      </section>
      {profile.role === 'admin' && <PendingRequests />}
    </div>
  );
}

function PendingRequests() {
  const { supabase } = useAuth();
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error: requestError } = await supabase
      .from('profiles')
      .select('user_id,name,email,identifier,role,created_at')
      .eq('approval_status', 'pending')
      .in('role', ['guru', 'siswa'])
      .order('created_at');
    if (requestError) setError(requestError.message);
    else {
      setRequests(data || []);
      setSelected((current) => current.filter((id) => (data || []).some((request) => request.user_id === id)));
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggle = (id) => setSelected((current) =>
    current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
  );
  const selectAll = () => setSelected(selected.length === requests.length ? [] : requests.map((request) => request.user_id));

  const approveSelected = async () => {
    if (!selected.length) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { data, error: updateError } = await supabase
      .from('profiles')
      .update({ active: true, approval_status: 'approved' })
      .in('user_id', selected)
      .eq('approval_status', 'pending')
      .select('user_id');
    if (updateError) setError(updateError.message);
    else {
      setMessage(`${data.length} akun berhasil diaktifkan.`);
      setSelected([]);
      await load();
    }
    setBusy(false);
  };

  return (
    <section className="content-card">
      <div className="content-card-head">
        <div><h2>Permintaan Akses Akun</h2><p>{loading ? 'Memuat permintaan...' : `${requests.length} akun menunggu persetujuan`}</p></div>
        {!loading && requests.length > 0 && (
          <button type="button" className="primary-button" disabled={!selected.length || busy} onClick={approveSelected}>
            {busy ? 'Mengaktifkan...' : `Setujui ${selected.length} akun`}
          </button>
        )}
      </div>
      {error && <ErrorState error={error} retry={load} />}
      {message && <div className="success-state" role="status"><Check size={18} />{message}</div>}
      {loading ? <LoadingState label="Memuat permintaan akun..." /> : requests.length === 0 ? (
        <EmptyState title="Tidak ada permintaan tertunda" description="Permintaan akun baru akan muncul di sini." />
      ) : (
        <div className="table-wrap">
          <table className="data-table request-table">
            <thead>
              <tr>
                <th>
                  <label className="select-label">
                    <input type="checkbox" checked={selected.length === requests.length} onChange={selectAll} aria-label="Pilih semua permintaan" />
                    <span>Pilih</span>
                  </label>
                </th>
                <th>Nama</th><th>Email</th><th>NIS/NIP</th><th>Peran</th><th>Diajukan</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.user_id}>
                  <td><input type="checkbox" checked={selected.includes(request.user_id)} onChange={() => toggle(request.user_id)} aria-label={`Pilih ${request.name}`} /></td>
                  <td>{request.name}</td><td>{request.email}</td><td>{request.identifier || '-'}</td><td>{request.role}</td>
                  <td>{new Date(request.created_at).toLocaleDateString('id-ID')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Catalog() {
  const { supabase } = useAuth();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const { profile } = useAuth();

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error: requestError } = await supabase.from('books').select('*').order('title');
    if (requestError) setError(requestError.message);
    else setBooks(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const categories = useMemo(() => [...new Set(books.map((book) => book.category).filter(Boolean))].sort(), [books]);
  const filtered = books.filter((book) =>
    (!category || book.category === category) &&
    (!search || `${book.title} ${book.author}`.toLowerCase().includes(search.toLowerCase()))
  );

  const saveBook = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      title: form.get('title').trim(),
      author: form.get('author').trim(),
      category: form.get('category').trim(),
      isbn: form.get('isbn').trim() || null,
      cover_url: form.get('cover_url').trim() || null,
      total_copies: Number(form.get('total_copies')),
      available_copies: editing
        ? Math.min(Number(form.get('total_copies')), Number(editing.available_copies) + (Number(form.get('total_copies')) - editing.total_copies))
        : Number(form.get('total_copies'))
    };
    setMessage('');
    const result = editing
      ? await supabase.from('books').update(payload).eq('id', editing.id)
      : await supabase.from('books').insert(payload);
    if (result.error) setMessage(result.error.message);
    else {
      setModal(false);
      setEditing(null);
      await load();
    }
  };

  const deleteBook = async (book) => {
    if (!window.confirm(`Hapus "${book.title}" dari katalog?`)) return;
    const { error: requestError } = await supabase.from('books').delete().eq('id', book.id);
    if (requestError?.code === '23503' && requestError.message.includes('loans_book_id_fkey')) {
      setMessage('Buku ini memiliki riwayat pinjaman, sehingga tidak dapat dihapus. Riwayat transaksi tetap dipertahankan.');
    } else if (requestError) setMessage(requestError.message);
    else await load();
  };

  if (loading) return <LoadingState label="Memuat katalog..." />;
  if (error) return <ErrorState error={error} retry={load} />;

  return (
    <div className="catalog-panel">
      <div className="panel-heading">
        <div><h2>Katalog Buku</h2><p>{books.length} judul dalam koleksi</p></div>
        {profile.role === 'admin' && (
          <button type="button" className="add-button" onClick={() => { setEditing(null); setModal(true); }}>
            <Plus size={17} />Tambah Buku
          </button>
        )}
      </div>
      {message && <div className="inline-error" role="alert"><AlertTriangle size={16} />{message}</div>}
      <div className="search-row">
        <div className="search-box"><Search size={18} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari judul atau penulis" aria-label="Cari buku" /></div>
        <label className="filter-label" htmlFor="category">Kategori</label>
        <select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Semua kategori</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      {filtered.length ? (
        <div className="book-grid">
          {filtered.map((book) => (
            <article className="book-card" key={book.id}>
              {book.cover_url
                ? <img className="book-cover" src={book.cover_url} alt="" />
                : <div className="book-cover-placeholder"><LibraryBig size={34} /><span>Belum ada sampul</span></div>}
              <div className="book-info">
                <span className="category-tag">{book.category}</span>
                <h3><NavLink to={`/buku/${book.id}`}>{book.title}</NavLink></h3>
                <p>{book.author}</p>
                <div className="book-card-foot">
                  <span className="stock-tag">{book.available_copies} tersedia</span>
                  {profile.role === 'admin' && (
                    <span className="card-actions">
                      <button type="button" className="icon-button" aria-label={`Edit ${book.title}`} onClick={() => { setEditing(book); setModal(true); }}><Pencil size={16} /></button>
                      <button type="button" className="icon-button danger" aria-label={`Hapus ${book.title}`} onClick={() => deleteBook(book)}><Ban size={16} /></button>
                    </span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : <EmptyState title="Tidak ada buku ditemukan" description={books.length ? 'Coba kata kunci atau kategori lain.' : 'Belum ada buku dalam katalog.'} />}
      <Modal open={modal} title={editing ? 'Edit Buku' : 'Tambah Buku'} onClose={() => setModal(false)}>
        <form className="modal-form" onSubmit={saveBook}>
          <div className="field"><label htmlFor="title">Judul</label><input id="title" name="title" defaultValue={editing?.title || ''} required /></div>
          <div className="field"><label htmlFor="author">Penulis</label><input id="author" name="author" defaultValue={editing?.author || ''} required /></div>
          <div className="field"><label htmlFor="book-category">Kategori</label><input id="book-category" name="category" defaultValue={editing?.category || ''} required /></div>
          <div className="form-grid">
            <div className="field"><label htmlFor="isbn">ISBN</label><input id="isbn" name="isbn" defaultValue={editing?.isbn || ''} /></div>
            <div className="field"><label htmlFor="total_copies">Jumlah stok</label><input id="total_copies" name="total_copies" type="number" min="0" defaultValue={editing?.total_copies ?? 1} required /></div>
          </div>
          <div className="field"><label htmlFor="cover_url">URL sampul</label><input id="cover_url" name="cover_url" type="url" defaultValue={editing?.cover_url || ''} placeholder="https://..." /></div>
          <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setModal(false)}>Batal</button><button type="submit" className="primary-button">{editing ? 'Simpan Perubahan' : 'Simpan Buku'}</button></div>
        </form>
      </Modal>
    </div>
  );
}

function BookDetail() {
  const { supabase } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data, error: requestError } = await supabase.from('books').select('*').eq('id', id).maybeSingle();
      if (requestError) setError(requestError.message);
      else setBook(data);
      setLoading(false);
    };
    load();
  }, [id]);

  if (loading) return <LoadingState label="Memuat detail buku..." />;
  if (error) return <ErrorState error={error} />;
  if (!book) return <EmptyState title="Buku tidak ditemukan" description="Buku mungkin telah dihapus atau tautan tidak valid." action={<button type="button" className="secondary-button" onClick={() => navigate('/buku')}>Kembali ke katalog</button>} />;

  return (
    <article className="book-detail">
      {book.cover_url
        ? <img src={book.cover_url} alt={`Sampul ${book.title}`} />
        : <div className="book-detail-placeholder"><LibraryBig size={44} /><span>Belum ada sampul</span></div>}
      <div>
        <span className="category-tag">{book.category}</span>
        <h2>{book.title}</h2>
        <p className="detail-author">{book.author}</p>
        {book.isbn && <p><strong>ISBN:</strong> {book.isbn}</p>}
        <p><strong>Stok tersedia:</strong> {book.available_copies} dari {book.total_copies}</p>
        <NavLink className="primary-button detail-button" to="/pinjam" state={{ bookId: book.id }}>Pinjam Buku Ini</NavLink>
      </div>
    </article>
  );
}

function Borrow() {
  const { supabase, profile } = useAuth();
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [borrowers, setBorrowers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [bookId, setBookId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [borrowedAt, setBorrowedAt] = useState(new Date().toISOString().slice(0, 10));
  const [dueAt, setDueAt] = useState(new Date(Date.now() + DEFAULT_LOAN_DAYS * 86400000).toISOString().slice(0, 10));

  const load = async () => {
    setLoading(true);
    setError('');
    const [bookRes, profileRes] = await Promise.all([
      supabase.from('books').select('id,title,author,available_copies').gt('available_copies', 0).order('title'),
      profile.role === 'admin'
        ? supabase.from('profiles').select('user_id,name,role,identifier').in('role', ['guru', 'siswa']).eq('active', true).order('name')
        : Promise.resolve({ data: [], error: null })
    ]);
    if (bookRes.error) setError(bookRes.error.message);
    else setBooks(bookRes.data || []);
    if (profileRes.error) setError(profileRes.error.message);
    else setBorrowers(profileRes.data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    const borrower = profile.role === 'admin' ? borrowerId : profile.user_id;
    if (!borrower) {
      setError('Pilih peminjam terlebih dahulu.');
      setBusy(false);
      return;
    }
    const { error: requestError } = await supabase.rpc('borrow_book', {
      p_book_id: bookId,
      p_borrower_id: borrower,
      p_borrowed_at: borrowedAt,
      p_due_at: dueAt
    });
    if (requestError) setError(requestError.message);
    else {
      setMessage('Peminjaman berhasil dicatat.');
      await load();
    }
    setBusy(false);
  };

  if (loading) return <LoadingState label="Memuat formulir peminjaman..." />;
  return (
    <div className="form-card">
      <h2>Catat Peminjaman</h2>
      <p>Tanggal jatuh tempo bawaan adalah {DEFAULT_LOAN_DAYS} hari.</p>
      {error && <ErrorState error={error} retry={load} />}
      {message && <div className="success-state" role="status"><Check size={18} />{message}</div>}
      <form onSubmit={submit}>
        {profile.role === 'admin' && (
          <div className="field">
            <label htmlFor="borrower">Peminjam</label>
            <select id="borrower" value={borrowerId} onChange={(e) => setBorrowerId(e.target.value)} required>
              <option value="">Pilih guru atau siswa</option>
              {borrowers.map((person) => <option key={person.user_id} value={person.user_id}>{person.name} · {person.identifier}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="book">Buku</label>
          <select id="book" value={bookId} onChange={(e) => setBookId(e.target.value)} required>
            <option value="">Pilih buku</option>
            {books.map((book) => <option key={book.id} value={book.id}>{book.title} · {book.available_copies} tersedia</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="field"><label htmlFor="borrowed">Tanggal pinjam</label><input id="borrowed" type="date" value={borrowedAt} onChange={(e) => setBorrowedAt(e.target.value)} required /></div>
          <div className="field"><label htmlFor="due">Tanggal jatuh tempo</label><input id="due" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} required /></div>
        </div>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Memproses...' : 'Pinjam Buku Ini'}</button>
      </form>
    </div>
  );
}

function History() {
  const { supabase, profile } = useAuth();
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    let query = supabase
      .from('loans')
      .select('id,borrowed_at,due_at,returned_at,status,fine,book:books(title),borrower:profiles(name,identifier,role)')
      .order('borrowed_at', { ascending: false });
    if (status) query = query.eq('status', status);
    const { data, error: requestError } = await query;
    if (requestError) setError(requestError.message);
    else setLoans(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, [status]);

  const deleteLoan = async (loan) => {
    if (loan.status !== 'dikembalikan') return;
    if (!window.confirm(`Hapus riwayat peminjaman "${loan.book?.title || 'buku'}"? Tindakan ini tidak dapat dibatalkan.`)) return;

    setActionError('');
    setActionSuccess('');
    setDeletingId(loan.id);
    const { data, error: requestError } = await supabase
      .from('loans')
      .delete()
      .eq('id', loan.id)
      .eq('status', 'dikembalikan')
      .select('id')
      .maybeSingle();
    if (requestError) setActionError(requestError.message);
    else if (!data) setActionError('Riwayat tidak dihapus. Pastikan pinjaman sudah dikembalikan lalu muat ulang halaman.');
    else {
      setActionSuccess('Riwayat pinjaman berhasil dihapus.');
      await load();
    }
    setDeletingId(null);
  };

  return (
    <section className="content-card">
      <div className="content-card-head">
        <div><h2>Riwayat Pinjaman</h2><p>{profile.role === 'admin' ? 'Seluruh transaksi perpustakaan' : 'Pinjaman milik Anda'}</p></div>
        <select className="status-filter" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter status">
          <option value="">Semua status</option>
          <option value="dipinjam">Sedang dipinjam</option>
          <option value="dikembalikan">Sudah kembali</option>
          <option value="terlambat">Terlambat</option>
        </select>
      </div>
      {actionError && <div className="inline-error" role="alert"><AlertTriangle size={16} />{actionError}</div>}
      {actionSuccess && <div className="success-state" role="status"><Check size={18} />{actionSuccess}</div>}
      {loading ? <LoadingState label="Memuat riwayat..." /> : error ? <ErrorState error={error} retry={load} /> : loans.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Buku</th>{profile.role === 'admin' && <th>Peminjam</th>}<th>Pinjam</th><th>Jatuh tempo</th><th>Status</th><th>Denda</th>{profile.role === 'admin' && <th>Tindakan</th>}</tr></thead>
            <tbody>
              {loans.map((loan) => {
                const overdue = loan.status === 'dipinjam' && new Date(loan.due_at) < new Date();
                return (
                  <tr key={loan.id}>
                    <td>{loan.book?.title || '-'}</td>
                    {profile.role === 'admin' && <td>{loan.borrower?.name || '-'}</td>}
                    <td>{loan.borrowed_at?.slice(0, 10)}</td>
                    <td>{loan.due_at?.slice(0, 10)}</td>
                    <td><span className={`status-pill${overdue ? ' warning' : loan.status === 'dikembalikan' ? ' muted' : ''}`}>{overdue ? 'Terlambat' : loan.status}</span></td>
                    <td>Rp {Number(loan.fine || 0).toLocaleString('id-ID')}</td>
                    {profile.role === 'admin' && (
                      <td>
                        <button
                          type="button"
                          className="icon-button danger"
                          aria-label={`Hapus riwayat ${loan.book?.title || 'pinjaman'}`}
                          title={loan.status === 'dikembalikan' ? 'Hapus riwayat' : 'Hanya pinjaman yang sudah dikembalikan dapat dihapus'}
                          disabled={loan.status !== 'dikembalikan' || deletingId !== null}
                          onClick={() => deleteLoan(loan)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="Belum ada riwayat pinjaman" description="Riwayat peminjaman yang sesuai akan tampil di sini." />}
    </section>
  );
}

function Returns() {
  const { supabase } = useAuth();
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error: requestError } = await supabase
      .from('loans')
      .select('id,borrowed_at,due_at,status,fine,book:books(id,title),borrower:profiles(name,identifier)')
      .in('status', ['dipinjam', 'terlambat'])
      .order('due_at');
    if (requestError) setError(requestError.message);
    else setLoans(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const processReturn = async (loan) => {
    setMessage('');
    setError('');
    const { error: requestError } = await supabase.rpc('return_book', { p_loan_id: loan.id });
    if (requestError) setError(requestError.message);
    else {
      setMessage(`Pengembalian "${loan.book?.title}" berhasil diproses.`);
      await load();
    }
  };

  if (loading) return <LoadingState label="Memuat peminjaman aktif..." />;
  return (
    <section className="content-card">
      <div className="content-card-head"><div><h2>Proses Pengembalian</h2><p>Denda dihitung Rp {FINE_PER_DAY.toLocaleString('id-ID')} per hari</p></div></div>
      {error && <ErrorState error={error} retry={load} />}
      {message && <div className="success-state" role="status"><Check size={18} />{message}</div>}
      {loans.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Peminjam</th><th>Buku</th><th>Jatuh tempo</th><th>Status</th><th>Tindakan</th></tr></thead>
            <tbody>
              {loans.map((loan) => {
                const overdue = new Date(loan.due_at) < new Date();
                return (
                  <tr key={loan.id}>
                    <td>{loan.borrower?.name}</td>
                    <td>{loan.book?.title}</td>
                    <td>{loan.due_at?.slice(0, 10)}</td>
                    <td><span className={`status-pill${overdue ? ' warning' : ''}`}>{overdue ? 'Terlambat' : 'Dipinjam'}</span></td>
                    <td><button type="button" className="small-action" onClick={() => processReturn(loan)}>Proses Pengembalian</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="Tidak ada peminjaman aktif" description="Belum ada buku yang perlu diproses kembali." />}
    </section>
  );
}

function People({ role }) {
  const { supabase, profile } = useAuth();
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const { data, error: requestError } = await supabase.from('profiles').select('*').eq('role', role).eq('active', true).order('name');
    if (requestError) setError(requestError.message);
    else setPeople(data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, [role]);

  const save = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: form.get('name').trim(),
      identifier: form.get('identifier').trim(),
      active: form.get('active') === 'on'
    };
    setSaveError('');
    setSaveSuccess('');
    setSaving(true);
    try {
      if (editing) {
        const { error: requestError } = await supabase.from('profiles').update(payload).eq('user_id', editing.user_id);
        if (requestError) throw requestError;
      } else {
        const email = form.get('email').trim();
        const password = form.get('password');
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const { error: requestError } = await supabase.functions.invoke('create-user', {
          headers: { Authorization: `Bearer ${sessionData.session?.access_token}` },
          body: { email, password, name: payload.name, identifier: payload.identifier, role }
        });
        if (requestError) throw requestError;
      }
    } catch (requestError) {
      let message = requestError.message || 'Akun gagal disimpan. Coba lagi.';
      if (requestError.context instanceof Response) {
        try {
          const body = await requestError.context.clone().json();
          if (body?.error) message = body.error;
        } catch {
          // Keep the SDK error message when the response is not JSON.
        }
      }
      setSaveError(message);
      setSaving(false);
      return;
    }
    setModal(false);
    setEditing(null);
    setSaveSuccess(editing ? 'Perubahan akun berhasil disimpan.' : 'Akun berhasil dibuat dan diaktifkan.');
    await load();
    setSaving(false);
  };

  if (loading) return <LoadingState label={`Memuat daftar ${role}...`} />;
  if (error) return <ErrorState error={error} retry={load} />;

  const filtered = people.filter((person) => `${person.name} ${person.identifier}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="page-stack">
      {role === 'siswa' && profile.role === 'admin' && <PendingRequests />}
      <section className="content-card">
        <div className="panel-heading">
          <div><h2>Daftar {role === 'guru' ? 'Guru' : 'Siswa'}</h2><p>{people.length} akun aktif</p></div>
          {profile.role === 'admin' && role === 'guru' && <button type="button" className="add-button" onClick={() => { setEditing(null); setSaveError(''); setModal(true); }}><Plus size={17} />Tambah Guru</button>}
        </div>
        {saveSuccess && <div className="success-state" role="status"><Check size={18} />{saveSuccess}</div>}
        <div className="search-row single">
          <div className="search-box"><Search size={18} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Cari nama atau ${role === 'guru' ? 'NIP' : 'NIS'}`} /></div>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Nama</th><th>{role === 'guru' ? 'NIP' : 'NIS'}</th><th>Status</th>{profile.role === 'admin' && <th>Tindakan</th>}</tr></thead>
              <tbody>
                {filtered.map((person) => (
                  <tr key={person.user_id}>
                    <td>{person.name}</td><td>{person.identifier}</td>
                    <td><span className="status-pill">Aktif</span></td>
                    {profile.role === 'admin' && <td><button type="button" className="small-action" onClick={() => { setEditing(person); setModal(true); }}><Pencil size={14} /> Edit</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title={`Belum ada ${role === 'guru' ? 'guru' : 'siswa'}`} description={search ? 'Tidak ada hasil untuk pencarian ini.' : 'Akun aktif akan tampil di sini.'} />}
      </section>
      <Modal open={modal} title={`${editing ? 'Edit' : 'Tambah'} ${role === 'guru' ? 'Guru' : 'Siswa'}`} onClose={() => !saving && setModal(false)}>
        <form className="modal-form" onSubmit={save}>
          {saveError && <div className="alert-error" role="alert"><AlertTriangle size={18} />{saveError}</div>}
          <div className="field"><label htmlFor="person-name">Nama</label><input id="person-name" name="name" defaultValue={editing?.name || ''} required /></div>
          <div className="field"><label htmlFor="identifier">{role === 'guru' ? 'NIP' : 'NIS'}</label><input id="identifier" name="identifier" defaultValue={editing?.identifier || ''} required /></div>
          {!editing && <>
            <div className="field"><label htmlFor="person-email">Email</label><input id="person-email" name="email" type="email" required /></div>
            <div className="field"><label htmlFor="person-password">Kata sandi awal</label><input id="person-password" name="password" type="password" minLength="8" required /></div>
          </>}
          <label className="check-label"><input name="active" type="checkbox" defaultChecked={editing ? editing.active : true} /> Akun aktif</label>
          <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setModal(false)} disabled={saving}>Batal</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : `Tambahkan ${role === 'guru' ? 'Guru' : 'Siswa'}`}</button></div>
        </form>
      </Modal>
    </div>
  );
}

function ProfilePage() {
  const { supabase, session, profile, refreshProfile, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [photoMessage, setPhotoMessage] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const allowedPhotoTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

  const choosePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoMessage('');
    setPhotoError('');
    if (!allowedPhotoTypes.includes(file.type)) {
      setPhotoError('Pilih foto JPG, PNG, GIF, atau WebP.');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Ukuran foto maksimal 5 MB.');
      event.target.value = '';
      return;
    }
    setPhotoPreview(URL.createObjectURL(file));
  };

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  const savePhoto = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = form.elements.photo?.files?.[0];
    if (!file) {
      setPhotoError('Pilih foto profil terlebih dahulu.');
      return;
    }
    setPhotoBusy(true);
    setPhotoMessage('');
    setPhotoError('');
    let photoStep = 'mengunggah foto';
    try {
      if (!allowedPhotoTypes.includes(file.type)) {
        throw new Error('Pilih foto JPG, PNG, GIF, atau WebP.');
      }
      const extensionByType = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/gif': 'gif',
        'image/webp': 'webp'
      };
      const extension = extensionByType[file.type];
      const path = `${session.user.id}/avatar-${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { contentType: file.type });
      if (uploadError) throw uploadError;

      const { data: publicUrl } = supabase.storage.from('avatars').getPublicUrl(path);
      const avatarUrl = `${publicUrl.publicUrl}?t=${Date.now()}`;
      photoStep = 'menyimpan foto profil';
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('user_id', session.user.id);
      if (updateError) throw updateError;

      photoStep = 'memuat ulang profil';
      await refreshProfile();
      setPhotoPreview('');
      form.reset();
      setPhotoMessage('Foto profil berhasil diperbarui.');
    } catch (requestError) {
      setPhotoError(`Gagal ${photoStep}: ${requestError.message}`);
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setPasswordMessage('');
    setPasswordError('');
    const { error: requestError } = await updatePassword(password);
    if (requestError) setPasswordError(requestError.message);
    else {
      setPassword('');
      setPasswordMessage('Kata sandi berhasil diperbarui.');
    }
  };

  return (
    <div className="two-column">
      <section className="content-card form-card">
        <h2>Foto Profil</h2>
        <p>Pilih foto JPG, PNG, GIF, atau WebP maksimal 5 MB.</p>
        {photoError && <ErrorState error={photoError} />}
        {photoMessage && <div className="success-state" role="status"><Check size={18} />{photoMessage}</div>}
        <form className="profile-photo-form" onSubmit={savePhoto}>
          <div className="profile-photo-preview">
            {photoPreview || profile.avatar_url
              ? <img src={photoPreview || profile.avatar_url} alt={`Foto profil ${profile.name}`} />
              : <span>{profile.name?.charAt(0)?.toUpperCase() || 'U'}</span>}
          </div>
          <div className="photo-actions">
            <label className="secondary-button photo-upload-button" htmlFor="profile-photo">
              <Camera size={17} />Pilih Foto
            </label>
            <input id="profile-photo" name="photo" type="file" accept="image/*" onChange={choosePhoto} />
            <button type="submit" className="primary-button" disabled={photoBusy}>
              {photoBusy ? 'Mengunggah...' : 'Simpan Foto'}
            </button>
          </div>
        </form>
        <h2 className="profile-data-heading">Data Pengguna</h2>
        <p>Informasi akun yang terhubung dengan identitas sekolah.</p>
        <dl className="profile-data">
          <div><dt>Nama</dt><dd>{profile.name}</dd></div>
          <div><dt>Email</dt><dd>{profile.email}</dd></div>
          <div><dt>Peran</dt><dd>{profile.role}</dd></div>
          <div><dt>Identitas sekolah</dt><dd>{profile.identifier}</dd></div>
        </dl>
      </section>
      <section className="content-card form-card">
        <h2>Ganti Kata Sandi</h2>
        <p>Gunakan kata sandi minimal delapan karakter.</p>
        {passwordError && <ErrorState error={passwordError} />}
        {passwordMessage && <div className="success-state" role="status"><Check size={18} />{passwordMessage}</div>}
        <form onSubmit={submit}>
          <div className="field"><label htmlFor="new-password">Kata sandi baru</label><input id="new-password" type="password" minLength="8" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          <button type="submit" className="primary-button"><KeyRound size={17} />Perbarui Kata Sandi</button>
        </form>
      </section>
    </div>
  );
}

function ProtectedApp() {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingState label="Memuat akun..." />;
  if (!profile) return <Navigate to="/login" replace />;
  if (!profile.active) return <PendingApproval />;
  return (
    <AppShell>
      <Routes>
        <Route path="/admin" element={<RequireRole roles={['admin']}><Dashboard /></RequireRole>} />
        <Route path="/guru" element={<RequireRole roles={['guru']}><Dashboard /></RequireRole>} />
        <Route path="/siswa" element={<RequireRole roles={['siswa']}><Dashboard /></RequireRole>} />
        <Route path="/buku" element={<RequireRole roles={['admin', 'guru', 'siswa']}><Catalog /></RequireRole>} />
        <Route path="/buku/:id" element={<RequireRole roles={['admin', 'guru', 'siswa']}><BookDetail /></RequireRole>} />
        <Route path="/pinjam" element={<RequireRole roles={['admin', 'guru', 'siswa']}><Borrow /></RequireRole>} />
        <Route path="/pengembalian" element={<RequireRole roles={['admin']}><Returns /></RequireRole>} />
        <Route path="/riwayat" element={<RequireRole roles={['admin', 'guru', 'siswa']}><History /></RequireRole>} />
        <Route path="/guru-daftar" element={<RequireRole roles={['admin']}><People role="guru" /></RequireRole>} />
        <Route path="/siswa-daftar" element={<RequireRole roles={['admin', 'guru']}><People role="siswa" /></RequireRole>} />
        <Route path="/profil" element={<RequireRole roles={['admin', 'guru', 'siswa']}><ProfilePage /></RequireRole>} />
        <Route path="*" element={<Navigate to={`/${profile.role}`} replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  if (!supabase) return <ConfigError />;
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<ProtectedApp />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
