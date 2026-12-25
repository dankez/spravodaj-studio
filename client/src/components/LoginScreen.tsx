import { useState } from 'react';
import { KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import type { PublicUser } from '@spravodaj/shared';
import { api } from '../api.js';
import { ThemeToggleButton } from './ThemeToggleButton.js';

interface Props {
  initialized: boolean;
  onAuthenticated: (user: PublicUser) => void;
}

export function LoginScreen({ initialized, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'setup' | 'login' | 'set-password'>(
    initialized ? 'login' : 'setup',
  );
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'setup') {
        if (password.length < 6) {
          throw new Error('Heslo musí mať aspoň 6 znakov.');
        }
        if (password !== password2) {
          throw new Error('Heslá sa nezhodujú.');
        }
        const res = await api.authSetup({ email: email.trim(), name: name.trim(), password });
        onAuthenticated(res.user);
      } else if (mode === 'set-password') {
        if (password.length < 6) {
          throw new Error('Heslo musí mať aspoň 6 znakov.');
        }
        if (password !== password2) {
          throw new Error('Heslá sa nezhodujú.');
        }
        const res = await api.authSetPassword({ email: email.trim(), password });
        onAuthenticated(res.user);
      } else {
        const res = await api.authLogin({ email: email.trim(), password });
        onAuthenticated(res.user);
      }
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'NEEDS_PASSWORD_SETUP') {
        setMode('set-password');
        setPassword('');
        setPassword2('');
        setError('Váš e-mail je povolený. Nastavte si svoje prvé heslo.');
      } else {
        setError(typed.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-stone-100 p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggleButton />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-xl">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sss-700 text-white">
            {mode === 'setup' ? (
              <ShieldCheck className="h-6 w-6" />
            ) : mode === 'set-password' ? (
              <KeyRound className="h-6 w-6" />
            ) : (
              <Lock className="h-5 w-5" />
            )}
          </div>
          <div className="font-mono text-sm font-bold tracking-wider text-stone-900">
            SPRAVODAJ SSS STUDIO
          </div>
          <h1 className="mt-1 text-lg font-bold text-stone-900">
            {mode === 'setup'
              ? 'Prvotné nastavenie správcu'
              : mode === 'set-password'
                ? 'Nastavenie prvého hesla'
                : 'Prihlásenie do redakcie'}
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            {mode === 'setup'
              ? 'Vytvorte prvý správcovský účet. Následne budete môcť pridávať ďalšie povolené e-maily.'
              : mode === 'set-password'
                ? 'Správca váš e-mail povolil. Zvoľte si heslo na prihlasovanie.'
                : 'Prístup majú iba povolené e-mailové adresy.'}
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-xs font-semibold text-stone-700">E-mail</label>
            <input
              id="login-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={mode === 'set-password'}
              placeholder="redaktor@sss.sk"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-sss-600 focus:outline-none disabled:bg-stone-100"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label htmlFor="login-name" className="mb-1 block text-xs font-semibold text-stone-700">Meno</label>
              <input
                id="login-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ján Novák"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-sss-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="login-password" className="mb-1 block text-xs font-semibold text-stone-700">
              {mode === 'login' ? 'Heslo' : 'Nové heslo (min. 6 znakov)'}
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-sss-600 focus:outline-none"
            />
          </div>

          {mode !== 'login' && (
            <div>
              <label htmlFor="login-password2" className="mb-1 block text-xs font-semibold text-stone-700">
                Potvrdenie hesla
              </label>
              <input
                id="login-password2"
                type="password"
                required
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-sss-600 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-sss-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sss-800 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'setup'
              ? 'Vytvoriť správcu a vstúpiť'
              : mode === 'set-password'
                ? 'Uložiť heslo a vstúpiť'
                : 'Prihlásiť sa'}
          </button>

          {mode === 'set-password' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="w-full rounded-lg py-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800"
            >
              Späť na prihlásenie
            </button>
          )}
        </form>

        {/* Dočasné demo/test tlačidlo pre rýchly vstup pri vývoji */}
        <div className="mt-4 border-t border-stone-200 pt-4">
          <button
            type="button"
            disabled={loading}
            onClick={async () => {
              setError(null);
              setLoading(true);
              try {
                const res = await api.authDemoLogin();
                onAuthenticated(res.user);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setLoading(false);
              }
            }}
            className="w-full rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            Demo / Test vstup (Full access)
          </button>
          <p className="mt-1 text-center text-[10px] text-stone-600">
            Dočasné tlačidlo pre testovanie bez hesla
          </p>
        </div>
      </div>
    </main>
  );
}
