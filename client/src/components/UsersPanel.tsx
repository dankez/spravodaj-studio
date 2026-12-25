import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, KeyRound, Plus, Shield, Trash2, User } from 'lucide-react';
import type { PublicUser, UserRole } from '@spravodaj/shared';
import { api } from '../api.js';

interface Props {
  currentUser: PublicUser;
}

export function UsersPanel({ currentUser }: Props) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('editor');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice(null), 3000);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.addUser({
        email: email.trim(),
        name: name.trim() || undefined,
        role,
        password: password.trim() || undefined,
      });
      setEmail('');
      setName('');
      setPassword('');
      setRole('editor');
      await load();
      showNotice('Povolený e-mail pridaný.');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleActive = async (u: PublicUser) => {
    setError(null);
    try {
      await api.updateUser(u.id, { active: !u.active });
      await load();
      showNotice(u.active ? `Účet ${u.email} bol zablokovaný.` : `Účet ${u.email} bol aktivovaný.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleRole = async (u: PublicUser) => {
    setError(null);
    try {
      const nextRole: UserRole = u.role === 'admin' ? 'editor' : 'admin';
      await api.updateUser(u.id, { role: nextRole });
      await load();
      showNotice(`Rola pre ${u.email} zmenená na ${nextRole}.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const resetPassword = async (u: PublicUser) => {
    if (
      !window.confirm(
        `Resetovať heslo pre ${u.email}?\nUžívateľ si pri najbližšom prihlásení nastaví nové heslo sám.`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await api.updateUser(u.id, { password: null });
      await load();
      showNotice(`Heslo pre ${u.email} bolo resetované.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const removeUser = async (u: PublicUser) => {
    if (!window.confirm(`Odstrániť e-mail ${u.email} zo zoznamu povolených užívateľov?`)) {
      return;
    }
    setError(null);
    try {
      await api.deleteUser(u.id);
      await load();
      showNotice(`E-mail ${u.email} odstránený.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-stone-100 p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-stone-900">
            Správa povolených užívateľov (Whitelist)
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Len e-maily v tomto zozname sa môžu prihlásiť a upravovať Spravodaj SSS.
            Ak počiatočné heslo necháte prázdne, užívateľ si ho nastaví sám pri prvom prihlásení.
          </p>

          <form
            onSubmit={(e) => void handleAdd(e)}
            className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-5"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@sss.sk"
              className="rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none sm:col-span-2"
            />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Meno (voliteľné)"
              className="rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-xs focus:border-sss-600 focus:outline-none"
            >
              <option value="editor">Editor</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-md bg-sss-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sss-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Pridať
            </button>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Počiatočné heslo (voliteľné, min. 6 znakov — inak si nastaví užívateľ)"
              className="rounded-md border border-stone-300 px-2.5 py-1.5 text-xs focus:border-sss-600 focus:outline-none sm:col-span-5"
            />
          </form>

          {notice && (
            <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {notice}
            </div>
          )}
          {error && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
          {loading ? (
            <div className="p-6 text-center text-xs text-stone-600">Načítavam zoznam...</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 text-[11px] uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">Užívateľ</th>
                  <th className="px-3 py-2.5">Rola</th>
                  <th className="px-3 py-2.5">Stav / Heslo</th>
                  <th className="px-4 py-2.5 text-right">Akcie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {users.map((u) => {
                  const isMe = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className={!u.active ? 'bg-stone-50 opacity-65' : ''}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-stone-900">
                          {u.name} {isMe && <span className="text-[10px] text-sss-700">(vy)</span>}
                        </div>
                        <div className="font-mono text-[11px] text-stone-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          onClick={() => void toggleRole(u)}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${
                            u.role === 'admin'
                              ? 'bg-sss-100 text-sss-800'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                          title="Kliknutím prepnúť rolu"
                        >
                          {u.role === 'admin' ? (
                            <Shield className="h-3 w-3" />
                          ) : (
                            <User className="h-3 w-3" />
                          )}
                          {u.role === 'admin' ? 'Admin' : 'Editor'}
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {u.active ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              Aktívny
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                              <Ban className="h-2.5 w-2.5" />
                              Zablokovaný
                            </span>
                          )}
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600">
                            {u.hasPassword ? 'Má heslo' : 'Čaká na heslo'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => void resetPassword(u)}
                            className="rounded border border-stone-200 px-2 py-1 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                            title="Resetovať heslo (nastaví si nové)"
                          >
                            <KeyRound className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => void toggleActive(u)}
                            className="rounded border border-stone-200 px-2 py-1 text-[10px] font-semibold text-stone-700 hover:bg-stone-100"
                          >
                            {u.active ? 'Blokovať' : 'Povoliť'}
                          </button>
                          <button
                            onClick={() => void removeUser(u)}
                            className="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                            title="Odstrániť z whitelistu"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
