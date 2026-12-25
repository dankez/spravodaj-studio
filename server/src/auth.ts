import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import type { PublicUser, UserRole } from '@spravodaj/shared';

interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  passwordHash?: string;
  createdAt: string;
  lastLoginAt?: string;
}

interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  exp: number;
}

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dní

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, keyBuf.length);
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function toPublicUser(u: StoredUser): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    active: u.active,
    hasPassword: Boolean(u.passwordHash),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

export class AuthError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Jednoduchá autentifikácia (e-mail + heslo) a správa povolených e-mailov (whitelist).
 * Používa iba vstavaný node:crypto + data/users.json (funguje aj na WebSupporte bez DB).
 */
export class AuthService {
  private readonly baseDir: string;
  private readonly usersFile: string;
  private readonly secretFile: string;
  private users: StoredUser[] = [];
  private secret = '';

  constructor(dataDir?: string) {
    this.baseDir = path.resolve(dataDir || process.env.DATA_DIR || './data');
    this.usersFile = path.join(this.baseDir, 'users.json');
    this.secretFile = path.join(this.baseDir, '.auth-secret');
  }

  async init(): Promise<void> {
    await fs.mkdir(this.baseDir, { recursive: true });

    // Načítať alebo vygenerovať podpisovací kľúč pre session tokeny
    const envSecret = process.env.AUTH_SECRET?.trim();
    if (envSecret && envSecret.length >= 16) {
      this.secret = envSecret;
    } else {
      try {
        this.secret = (await fs.readFile(this.secretFile, 'utf8')).trim();
      } catch {
        this.secret = crypto.randomBytes(32).toString('hex');
        await this.atomicWrite(this.secretFile, this.secret);
      }
    }

    // Načítať uložených užívateľov
    try {
      const raw = await fs.readFile(this.usersFile, 'utf8');
      const parsed = JSON.parse(raw) as StoredUser[];
      this.users = Array.isArray(parsed) ? parsed : [];
    } catch {
      this.users = [];
    }

    // Voliteľné automatické vytvorenie admina z .env pri prvom štarte
    const envEmail = process.env.ADMIN_EMAIL?.trim();
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (this.users.length === 0 && envEmail && envPass && envPass.length >= 6) {
      await this.setupFirstAdmin(envEmail, process.env.ADMIN_NAME?.trim() || 'Admin SSS', envPass);
    }
  }

  private async atomicWrite(filePath: string, content: string): Promise<void> {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${uuidv4()}.tmp`;
    await fs.writeFile(tmp, content, 'utf8');
    await fs.rename(tmp, filePath);
  }

  private async persist(): Promise<void> {
    await this.atomicWrite(this.usersFile, JSON.stringify(this.users, null, 2));
  }

  isInitialized(): boolean {
    return this.users.length > 0;
  }

  private signToken(user: StoredUser): string {
    const payload: TokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      exp: Date.now() + TOKEN_TTL_MS,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyToken(token: string): PublicUser | null {
    if (!token || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
      if (!payload.exp || payload.exp < Date.now()) return null;
      const user = this.users.find((u) => u.id === payload.sub && u.active);
      return user ? toPublicUser(user) : null;
    } catch {
      return null;
    }
  }

  async setupFirstAdmin(
    emailInput: string,
    nameInput: string,
    password: string,
  ): Promise<{ token: string; user: PublicUser }> {
    if (this.isInitialized()) {
      throw new AuthError('Portál je už inicializovaný. Prihláste sa.', 409);
    }
    const email = normalizeEmail(emailInput);
    if (!email || !email.includes('@')) {
      throw new AuthError('Zadajte platnú e-mailovú adresu.', 400);
    }
    if (!password || password.length < 6) {
      throw new AuthError('Heslo musí mať aspoň 6 znakov.', 400);
    }
    const user: StoredUser = {
      id: `usr-${uuidv4().slice(0, 8)}`,
      email,
      name: nameInput.trim() || email.split('@')[0],
      role: 'admin',
      active: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    this.users.push(user);
    await this.persist();
    return { token: this.signToken(user), user: toPublicUser(user) };
  }

  async login(
    emailInput: string,
    password: string,
  ): Promise<{ token: string; user: PublicUser }> {
    const email = normalizeEmail(emailInput);
    const user = this.users.find((u) => u.email === email);
    if (!user) {
      throw new AuthError('Tento e-mail nemá povolený prístup do portálu.', 403, 'NOT_ALLOWED');
    }
    if (!user.active) {
      throw new AuthError('Účet je zablokovaný. Kontaktujte správcu portálu.', 403, 'DISABLED');
    }
    if (!user.passwordHash) {
      throw new AuthError(
        'Váš e-mail je povolený, ale ešte nemáte nastavené heslo.',
        403,
        'NEEDS_PASSWORD_SETUP',
      );
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw new AuthError('Nesprávny e-mail alebo heslo.', 401, 'INVALID_CREDENTIALS');
    }
    user.lastLoginAt = new Date().toISOString();
    await this.persist();
    return { token: this.signToken(user), user: toPublicUser(user) };
  }

  async completeFirstPassword(
    emailInput: string,
    password: string,
  ): Promise<{ token: string; user: PublicUser }> {
    const email = normalizeEmail(emailInput);
    const user = this.users.find((u) => u.email === email);
    if (!user) {
      throw new AuthError('Tento e-mail nemá povolený prístup do portálu.', 403);
    }
    if (!user.active) {
      throw new AuthError('Účet je zablokovaný.', 403);
    }
    if (user.passwordHash) {
      throw new AuthError('Tento účet už má nastavené heslo. Prihláste sa.', 409);
    }
    if (!password || password.length < 6) {
      throw new AuthError('Heslo musí mať aspoň 6 znakov.', 400);
    }
    user.passwordHash = hashPassword(password);
    user.lastLoginAt = new Date().toISOString();
    await this.persist();
    return { token: this.signToken(user), user: toPublicUser(user) };
  }

  listUsers(): PublicUser[] {
    return this.users
      .map(toPublicUser)
      .sort((a, b) => a.email.localeCompare(b.email));
  }

  async addUser(input: {
    email: string;
    name?: string;
    role?: UserRole;
    password?: string;
  }): Promise<PublicUser> {
    const email = normalizeEmail(input.email || '');
    if (!email || !email.includes('@')) {
      throw new AuthError('Zadajte platný e-mail.', 400);
    }
    if (this.users.some((u) => u.email === email)) {
      throw new AuthError('Tento e-mail je už v zozname povolených užívateľov.', 409);
    }
    if (input.password && input.password.trim().length > 0 && input.password.trim().length < 6) {
      throw new AuthError('Počiatočné heslo musí mať aspoň 6 znakov.', 400);
    }
    const user: StoredUser = {
      id: `usr-${uuidv4().slice(0, 8)}`,
      email,
      name: input.name?.trim() || email.split('@')[0],
      role: input.role === 'admin' ? 'admin' : 'editor',
      active: true,
      passwordHash: input.password?.trim() ? hashPassword(input.password.trim()) : undefined,
      createdAt: new Date().toISOString(),
    };
    this.users.push(user);
    await this.persist();
    return toPublicUser(user);
  }

  async updateUser(
    userId: string,
    patch: { name?: string; role?: UserRole; active?: boolean; password?: string | null },
  ): Promise<PublicUser> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) {
      throw new AuthError('Užívateľ sa nenašiel.', 404);
    }

    const willBeActive = typeof patch.active === 'boolean' ? patch.active : user.active;
    const willBeRole = patch.role === 'admin' || patch.role === 'editor' ? patch.role : user.role;

    // Ochrana posledného aktívneho admina
    if (user.role === 'admin' && user.active && (!willBeActive || willBeRole !== 'admin')) {
      const otherAdmins = this.users.filter(
        (u) => u.id !== user.id && u.role === 'admin' && u.active,
      );
      if (otherAdmins.length === 0) {
        throw new AuthError('Nemôžete zablokovať alebo degradovať posledného aktívneho správcu.', 400);
      }
    }

    if (typeof patch.name === 'string' && patch.name.trim()) {
      user.name = patch.name.trim();
    }
    user.role = willBeRole;
    user.active = willBeActive;

    if (patch.password === null) {
      // Reset hesla — užívateľ si nastaví nové pri ďalšom prihlásení
      user.passwordHash = undefined;
    } else if (typeof patch.password === 'string' && patch.password.trim()) {
      if (patch.password.trim().length < 6) {
        throw new AuthError('Nové heslo musí mať aspoň 6 znakov.', 400);
      }
      user.passwordHash = hashPassword(patch.password.trim());
    }

    await this.persist();
    return toPublicUser(user);
  }

  async deleteUser(userId: string): Promise<boolean> {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return false;
    if (user.role === 'admin' && user.active) {
      const otherAdmins = this.users.filter(
        (u) => u.id !== user.id && u.role === 'admin' && u.active,
      );
      if (otherAdmins.length === 0) {
        throw new AuthError('Nemôžete zmazať posledného aktívneho správcu.', 400);
      }
    }
    this.users = this.users.filter((u) => u.id !== userId);
    await this.persist();
    return true;
  }

  /**
   * DOČASNÉ PRE DEV/TESTOVANIE: 1-klik full access vstup bez hesla.
   * Vypínateľné cez ALLOW_DEMO_LOGIN=false alebo neskôr na odstránenie.
   */
  async demoLogin(): Promise<{ token: string; user: PublicUser }> {
    let admin = this.users.find((u) => u.role === 'admin' && u.active);
    if (!admin) {
      admin = {
        id: `usr-demo`,
        email: 'demo@sss.sk',
        name: 'Demo Admin',
        role: 'admin',
        active: true,
        passwordHash: undefined,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
      this.users.push(admin);
    } else {
      admin.lastLoginAt = new Date().toISOString();
    }
    await this.persist();
    return { token: this.signToken(admin), user: toPublicUser(admin) };
  }
}
