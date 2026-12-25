<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

function users_file(): string {
    return data_dir() . '/users.json';
}

function auth_secret(): string {
    $envSecret = env_val('AUTH_SECRET', '');
    if ($envSecret !== '') return $envSecret;
    $file = data_dir() . '/.auth-secret';
    if (is_file($file)) {
        $s = trim((string)file_get_contents($file));
        if ($s !== '') return $s;
    }
    $s = bin2hex(random_bytes(32));
    atomic_write($file, $s);
    @chmod($file, 0600);
    return $s;
}

function load_users(): array {
    $file = users_file();
    if (!is_file($file)) return [];
    $raw = file_get_contents($file);
    $data = $raw !== false ? json_decode($raw, true) : null;
    return is_array($data) ? $data : [];
}

function save_users(array $users): void {
    atomic_write_json(users_file(), array_values($users));
}

function public_user(array $u): array {
    return [
        'id' => $u['id'],
        'email' => $u['email'],
        'name' => $u['name'],
        'role' => $u['role'],
        'active' => (bool)($u['active'] ?? true),
        'hasPassword' => !empty($u['passwordHash']),
        'createdAt' => $u['createdAt'] ?? now_iso(),
        'lastLoginAt' => $u['lastLoginAt'] ?? null,
    ];
}

function auth_is_initialized(): bool {
    return count(load_users()) > 0;
}

function b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function b64url_decode(string $data): string {
    $pad = strlen($data) % 4;
    if ($pad) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

function sign_token(array $user): string {
    $payload = [
        'sub' => $user['id'],
        'email' => $user['email'],
        'role' => $user['role'],
        'exp' => time() + (30 * 86400),
    ];
    $p = b64url_encode((string)json_encode($payload));
    $sig = b64url_encode(hash_hmac('sha256', $p, auth_secret(), true));
    return $p . '.' . $sig;
}

function extract_request_token(): string {
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (function_exists('getallheaders') && $auth === '') {
        foreach (getallheaders() as $k => $v) {
            if (strtolower((string)$k) === 'authorization') {
                $auth = (string)$v;
                break;
            }
        }
    }
    if (str_starts_with($auth, 'Bearer ')) {
        return trim(substr($auth, 7));
    }
    if (isset($_GET['token']) && is_string($_GET['token'])) {
        return trim($_GET['token']);
    }
    return '';
}

function verify_token(string $token): ?array {
    if ($token === '' || !str_contains($token, '.')) return null;
    [$p, $sig] = explode('.', $token, 2);
    $expected = b64url_encode(hash_hmac('sha256', $p, auth_secret(), true));
    if (!hash_equals($expected, $sig)) return null;
    $payload = json_decode(b64url_decode($p), true);
    if (!is_array($payload) || empty($payload['sub']) || (int)($payload['exp'] ?? 0) < time()) {
        return null;
    }
    if (($payload['sub'] ?? '') === 'demo-user') {
        return [
            'id' => 'demo-user',
            'email' => 'demo@sss.sk',
            'name' => 'Demo Redaktor (Full access)',
            'role' => 'admin',
            'active' => true,
            'hasPassword' => true,
            'createdAt' => now_iso(),
        ];
    }
    foreach (load_users() as $u) {
        if ($u['id'] === $payload['sub'] && !empty($u['active'])) {
            return public_user($u);
        }
    }
    return null;
}

function current_user(): ?array {
    return verify_token(extract_request_token());
}

function auth_demo_allowed(): bool {
    $flag = env_val('ALLOW_DEMO_LOGIN', '');
    if ($flag === 'true') return true;
    if ($flag === 'false') return false;
    return env_val('NODE_ENV', 'production') !== 'production';
}

function auth_setup_first_admin(string $email, string $name, string $password): array {
    if (auth_is_initialized()) {
        throw new RuntimeException('Systém už má vytvoreného správcu.', 409);
    }
    $email = mb_strtolower(trim($email), 'UTF-8');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Zadajte platný e-mail.', 400);
    }
    if (strlen($password) < 6) {
        throw new RuntimeException('Heslo musí mať aspoň 6 znakov.', 400);
    }
    $user = [
        'id' => uuidv4(),
        'email' => $email,
        'name' => trim($name) ?: $email,
        'role' => 'admin',
        'active' => true,
        'passwordHash' => password_hash($password, PASSWORD_DEFAULT),
        'createdAt' => now_iso(),
        'lastLoginAt' => now_iso(),
    ];
    save_users([$user]);
    return ['token' => sign_token($user), 'user' => public_user($user)];
}

function auth_login(string $email, string $password): array {
    $email = mb_strtolower(trim($email), 'UTF-8');
    $users = load_users();
    foreach ($users as $idx => $u) {
        if (mb_strtolower($u['email'], 'UTF-8') === $email) {
            if (empty($u['active'])) {
                throw new RuntimeException('Váš účet je zablokovaný.', 403);
            }
            if (empty($u['passwordHash'])) {
                $e = new RuntimeException('Váš e-mail je povolený, ale ešte nemá nastavené heslo.', 403);
                $GLOBALS['__AUTH_CODE'] = 'NEEDS_PASSWORD_SETUP';
                throw $e;
            }
            if (!password_verify($password, $u['passwordHash'])) {
                throw new RuntimeException('Nesprávny e-mail alebo heslo.', 401);
            }
            $users[$idx]['lastLoginAt'] = now_iso();
            save_users($users);
            return ['token' => sign_token($users[$idx]), 'user' => public_user($users[$idx])];
        }
    }
    throw new RuntimeException('Tento e-mail nie je na zozname povolených používateľov.', 403);
}

function auth_set_password(string $email, string $password): array {
    $email = mb_strtolower(trim($email), 'UTF-8');
    if (strlen($password) < 6) {
        throw new RuntimeException('Heslo musí mať aspoň 6 znakov.', 400);
    }
    $users = load_users();
    foreach ($users as $idx => $u) {
        if (mb_strtolower($u['email'], 'UTF-8') === $email) {
            if (empty($u['active'])) {
                throw new RuntimeException('Účet je zablokovaný.', 403);
            }
            if (!empty($u['passwordHash'])) {
                throw new RuntimeException('Heslo už je nastavené.', 409);
            }
            $users[$idx]['passwordHash'] = password_hash($password, PASSWORD_DEFAULT);
            $users[$idx]['lastLoginAt'] = now_iso();
            save_users($users);
            return ['token' => sign_token($users[$idx]), 'user' => public_user($users[$idx])];
        }
    }
    throw new RuntimeException('Tento e-mail nie je povolený.', 403);
}

function auth_demo_login(): array {
    $user = [
        'id' => 'demo-user',
        'email' => 'demo@sss.sk',
        'name' => 'Demo Redaktor (Full access)',
        'role' => 'admin',
        'active' => true,
        'hasPassword' => true,
        'createdAt' => now_iso(),
    ];
    return ['token' => sign_token($user), 'user' => $user];
}

function require_auth(): ?array {
    if (!auth_is_initialized()) return null;
    $user = current_user();
    if (!$user) {
        json_response(['error' => 'Vyžaduje sa prihlásenie.'], 401);
    }
    return $user;
}

function require_admin(): array {
    $user = current_user();
    if (!$user) {
        json_response(['error' => 'Vyžaduje sa prihlásenie.'], 401);
    }
    if (($user['role'] ?? '') !== 'admin') {
        json_response(['error' => 'Prístup povolený len administrátorovi.'], 403);
    }
    return $user;
}
