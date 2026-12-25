<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/common.php';
require_once __DIR__ . '/lib/auth.php';
require_once __DIR__ . '/lib/importers.php';
require_once __DIR__ . '/lib/exporters.php';
require_once __DIR__ . '/lib/ai_github.php';

ensure_default_issue();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$route = preg_replace('#^/api/v1#', '', $uriPath) ?: '/';
if ($route === '') $route = '/';

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function send_download(string $bytes, string $contentType, string $filename): never {
    header('Content-Type: ' . $contentType);
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    header('Content-Length: ' . strlen($bytes));
    echo $bytes;
    exit;
}

function enrich_issue(array $issue): array {
    $pages = estimate_issue_pages($issue['articles'] ?? []);
    $issue['estimatedPages'] = $pages;
    $issue['spineWidthMm'] = calculate_spine_width_mm($pages, (int)($issue['paperGsm'] ?? 90));
    $issue['preflight'] = run_issue_preflight($issue);
    return $issue;
}

function ensure_unlocked(array $issue): void {
    if (!empty($issue['locked'])) {
        json_response(['error' => 'Spravodaj je uzamknutý pre tlač. Najprv ho odomknite.'], 423);
    }
}

try {
    // --- PUBLIC ENDPOINTS ---
    if ($route === '/health' && $method === 'GET') {
        json_response([
            'ok' => true,
            'runtime' => 'php-' . PHP_VERSION,
            'capabilities' => [
                'typst' => false,
                'ghostscript' => false,
                'cmykServerExport' => false,
                'epub3' => class_exists('ZipArchive'),
                'openArchiveZip' => class_exists('ZipArchive'),
                'svgPassthrough' => true,
                'yjsCollab' => false,
            ],
            'authRequired' => auth_is_initialized(),
        ]);
    }

    if ($route === '/meta/standard' && $method === 'GET') {
        json_response([
            'standard' => SPRAVODAJ_STANDARD,
            'rubrics' => SPRAVODAJ_RUBRICS,
            'fontPresets' => get_font_presets(),
        ]);
    }

    if ($route === '/auth/status' && $method === 'GET') {
        $u = current_user();
        json_response([
            'initialized' => auth_is_initialized(),
            'authenticated' => $u !== null,
            'user' => $u ?: null,
            'demoAutoLogin' => auth_demo_allowed(),
        ]);
    }

    if ($route === '/auth/setup' && $method === 'POST') {
        $b = read_json_body();
        json_response(auth_setup_first_admin((string)($b['email'] ?? ''), (string)($b['name'] ?? ''), (string)($b['password'] ?? '')), 201);
    }

    if ($route === '/auth/login' && $method === 'POST') {
        $b = read_json_body();
        try {
            json_response(auth_login((string)($b['email'] ?? ''), (string)($b['password'] ?? '')));
        } catch (RuntimeException $e) {
            $payload = ['error' => $e->getMessage()];
            if (!empty($GLOBALS['__AUTH_CODE'])) $payload['code'] = $GLOBALS['__AUTH_CODE'];
            json_response($payload, $e->getCode() ?: 400);
        }
    }

    if ($route === '/auth/set-password' && $method === 'POST') {
        $b = read_json_body();
        json_response(auth_set_password((string)($b['email'] ?? ''), (string)($b['password'] ?? '')));
    }

    if ($route === '/auth/demo' && $method === 'POST') {
        if (!auth_demo_allowed()) {
            json_response(['error' => 'Demo prihlásenie je vypnuté.'], 403);
        }
        json_response(auth_demo_login());
    }

    // --- AUTH REQUIRED ---
    require_auth();

    // --- USERS (ADMIN ONLY) ---
    if ($route === '/users' && $method === 'GET') {
        require_admin();
        json_response(['users' => array_map('public_user', load_users())]);
    }

    if ($route === '/users' && $method === 'POST') {
        require_admin();
        $b = read_json_body();
        $email = mb_strtolower(trim((string)($b['email'] ?? '')), 'UTF-8');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            json_response(['error' => 'Neplatný e-mail.'], 400);
        }
        $users = load_users();
        foreach ($users as $existing) {
            if (mb_strtolower($existing['email'], 'UTF-8') === $email) {
                json_response(['error' => 'Tento e-mail už existuje.'], 409);
            }
        }
        $pw = trim((string)($b['password'] ?? ''));
        $u = [
            'id' => uuidv4(),
            'email' => $email,
            'name' => trim((string)($b['name'] ?? '')) ?: $email,
            'role' => ($b['role'] ?? 'editor') === 'admin' ? 'admin' : 'editor',
            'active' => true,
            'passwordHash' => $pw !== '' ? password_hash($pw, PASSWORD_DEFAULT) : null,
            'createdAt' => now_iso(),
            'lastLoginAt' => null,
        ];
        $users[] = $u;
        save_users($users);
        json_response(public_user($u), 201);
    }

    if (preg_match('#^/users/([^/]+)$#', $route, $m)) {
        require_admin();
        $uid = $m[1];
        $users = load_users();
        $idx = -1;
        foreach ($users as $i => $u) if ($u['id'] === $uid) $idx = $i;
        if ($idx === -1) json_response(['error' => 'Užívateľ sa nenašiel.'], 404);
        if ($method === 'PUT') {
            $b = read_json_body();
            if (isset($b['name'])) $users[$idx]['name'] = trim((string)$b['name']);
            if (isset($b['role'])) $users[$idx]['role'] = $b['role'] === 'admin' ? 'admin' : 'editor';
            if (isset($b['active'])) $users[$idx]['active'] = (bool)$b['active'];
            if (array_key_exists('password', $b)) {
                $users[$idx]['passwordHash'] = ($b['password'] === null || $b['password'] === '') ? null : password_hash((string)$b['password'], PASSWORD_DEFAULT);
            }
            save_users($users);
            json_response(public_user($users[$idx]));
        }
        if ($method === 'DELETE') {
            array_splice($users, $idx, 1);
            save_users($users);
            json_response(['ok' => true]);
        }
    }

    // --- ISSUES ---
    if ($route === '/issues' && $method === 'GET') {
        json_response(array_map('enrich_issue', list_issues()));
    }

    if ($route === '/issues' && $method === 'POST') {
        $b = read_json_body();
        json_response(enrich_issue(create_issue($b)), 201);
    }

    if (preg_match('#^/issues/([^/]+)$#', $route, $m)) {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        if ($method === 'GET') json_response(enrich_issue($issue));
        if ($method === 'PUT') {
            ensure_unlocked($issue);
            $b = read_json_body();
            foreach (['title', 'fontPresetId', 'paperGsm', 'cover', 'colophon', 'articles'] as $k) {
                if (array_key_exists($k, $b)) $issue[$k] = $b[$k];
            }
            json_response(save_issue($issue));
        }
        if ($method === 'DELETE') {
            ensure_unlocked($issue);
            delete_issue((string)$issue['id']);
            json_response(['ok' => true]);
        }
    }

    if (preg_match('#^/issues/([^/]+)/lock$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        $b = read_json_body();
        $locked = (bool)($b['locked'] ?? false);
        $issue['locked'] = $locked;
        $issue['lockedAt'] = $locked ? now_iso() : null;
        $issue['lockedBy'] = $locked ? (string)($b['lockedBy'] ?? 'Redakcia') : null;
        json_response(save_issue($issue));
    }

    if (preg_match('#^/issues/([^/]+)/preflight$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        json_response(['findings' => run_issue_preflight($issue)]);
    }

    // --- ARTICLES ---
    if (preg_match('#^/issues/([^/]+)/articles$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        $b = read_json_body();
        $now = now_iso();
        $article = array_merge([
            'id' => uuidv4(),
            'rubric' => 'Z DOMOVA',
            'title' => 'Nový článok',
            'subtitle' => '',
            'authors' => '',
            'lead' => '',
            'bodyHtml' => '<p></p>',
            'language' => 'sk',
            'images' => [],
            'status' => 'draft',
            'order' => count($issue['articles'] ?? []),
            'notes' => '',
            'createdAt' => $now,
            'updatedAt' => $now,
        ], $b);
        $issue['articles'][] = $article;
        save_issue($issue);
        json_response($article, 201);
    }

    if (preg_match('#^/issues/([^/]+)/articles/import$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        if (empty($_FILES['file']) || ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            json_response(['error' => 'Chýba nahraný súbor.'], 400);
        }
        $bytes = (string)file_get_contents($_FILES['file']['tmp_name']);
        $origName = (string)$_FILES['file']['name'];
        $result = import_document_bytes((string)$issue['id'], $bytes, $origName, count($issue['articles'] ?? []));
        $issue['articles'][] = $result['article'];
        save_issue($issue);
        json_response($result, 201);
    }

    if (preg_match('#^/issues/([^/]+)/articles/([^/]+)$#', $route, $m)) {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        $artId = $m[2];
        $idx = -1;
        foreach (($issue['articles'] ?? []) as $i => $a) if ($a['id'] === $artId) $idx = $i;
        if ($idx === -1) json_response(['error' => 'Článok sa nenašiel.'], 404);
        if ($method === 'PUT') {
            $b = read_json_body();
            $updated = array_merge($issue['articles'][$idx], $b, ['id' => $artId, 'updatedAt' => now_iso()]);
            $issue['articles'][$idx] = $updated;
            save_issue($issue);
            json_response($updated);
        }
        if ($method === 'DELETE') {
            array_splice($issue['articles'], $idx, 1);
            foreach ($issue['articles'] as $i => $a) $issue['articles'][$i]['order'] = $i;
            save_issue($issue);
            json_response(['ok' => true]);
        }
    }

    if (preg_match('#^/issues/([^/]+)/articles/([^/]+)/strip-formatting$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        foreach ($issue['articles'] as $i => $a) {
            if ($a['id'] === $m[2]) {
                $cleaned = clean_article_html((string)$a['bodyHtml'], $a['images'] ?? []);
                $issue['articles'][$i]['bodyHtml'] = $cleaned['bodyHtml'];
                if (trim((string)($a['lead'] ?? '')) === '' && ($cleaned['lead'] ?? '') !== '') {
                    $issue['articles'][$i]['lead'] = $cleaned['lead'];
                }
                $issue['articles'][$i]['updatedAt'] = now_iso();
                save_issue($issue);
                json_response($issue['articles'][$i]);
            }
        }
        json_response(['error' => 'Článok sa nenašiel.'], 404);
    }

    if (preg_match('#^/issues/([^/]+)/articles/([^/]+)/fix-typography$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        foreach ($issue['articles'] as $i => $a) {
            if ($a['id'] === $m[2]) {
                $lang = (string)($a['language'] ?? 'sk');
                foreach (['bodyHtml', 'title', 'subtitle', 'lead'] as $field) {
                    $issue['articles'][$i][$field] = fix_html_typography((string)($a[$field] ?? ''), $lang);
                }
                $issue['articles'][$i]['updatedAt'] = now_iso();
                save_issue($issue);
                json_response($issue['articles'][$i]);
            }
        }
        json_response(['error' => 'Článok sa nenašiel.'], 404);
    }

    // --- MEDIA ---
    if (preg_match('#^/issues/([^/]+)/articles/([^/]+)/media$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        ensure_unlocked($issue);
        if (empty($_FILES['file']) || ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            json_response(['error' => 'Chýba nahraný obrázok.'], 400);
        }
        foreach ($issue['articles'] as $i => $a) {
            if ($a['id'] === $m[2]) {
                $bytes = (string)file_get_contents($_FILES['file']['tmp_name']);
                $asset = process_and_store_media(
                    (string)$issue['id'],
                    $bytes,
                    (string)$_FILES['file']['name'],
                    (string)($_FILES['file']['type'] ?? 'application/octet-stream'),
                    (string)$a['id'],
                    count($a['images'] ?? []) + 1
                );
                $issue['articles'][$i]['images'][] = $asset;
                $issue['articles'][$i]['updatedAt'] = now_iso();
                save_issue($issue);
                json_response($asset, 201);
            }
        }
        json_response(['error' => 'Článok sa nenašiel.'], 404);
    }

    if (preg_match('#^/issues/([^/]+)/media/([^/]+)/(raw|web)$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        $asset = null;
        foreach (($issue['articles'] ?? []) as $a) {
            foreach (($a['images'] ?? []) as $img) {
                if ($img['id'] === $m[2]) $asset = $img;
            }
        }
        if (!$asset) json_response(['error' => 'Médium sa nenašlo.'], 404);
        $useWeb = $m[3] === 'web' && empty($asset['isSvg']) && !empty($asset['webFilename']);
        $fname = $useWeb ? (string)$asset['webFilename'] : (string)$asset['storedFilename'];
        $bytes = read_media_bytes((string)$issue['id'], $fname);
        if ($bytes === null) json_response(['error' => 'Súbor na disku chýba.'], 404);
        header('Content-Type: ' . ($useWeb ? 'image/jpeg' : (string)$asset['mimeType']));
        if (!empty($asset['isSvg'])) header('X-Spravodaj-Svg-Uncompressed: true');
        header('Content-Length: ' . strlen($bytes));
        echo $bytes;
        exit;
    }

    // --- EXPORTS ---
    if (preg_match('#^/issues/([^/]+)/export/typst$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        json_response(generate_typst_files($issue));
    }

    if (preg_match('#^/issues/([^/]+)/export/epub$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        send_download(generate_epub3($issue), 'application/epub+zip', "spravodaj-sss-{$issue['slug']}.epub");
    }

    if (preg_match('#^/issues/([^/]+)/export/archive$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        send_download(generate_open_archive_zip($issue), 'application/zip', "spravodaj-sss-{$issue['slug']}-archive.zip");
    }

    if (preg_match('#^/issues/([^/]+)/export/pdf$#', $route, $m) && $method === 'GET') {
        json_response(['error' => 'Na WebSupport PHP hostingu nie je binárka Typst. Použite tlačový náhľad PDF (155×227 mm) v prehliadači alebo GitHub Sync.'], 501);
    }

    if (preg_match('#^/issues/([^/]+)/articles/([^/]+)/export/(docx|icml|md|zip|pdf)$#', $route, $m) && $method === 'GET') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        $article = null;
        foreach (($issue['articles'] ?? []) as $a) if ($a['id'] === $m[2]) $article = $a;
        if (!$article) json_response(['error' => 'Článok sa nenašiel.'], 404);
        $slug = article_file_slug($article);
        switch ($m[3]) {
            case 'docx':
                send_download(generate_article_docx($issue, $article), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', "clanok-{$slug}.docx");
            case 'icml':
                send_download(generate_article_icml($article), 'application/xml; charset=utf-8', "clanok-{$slug}.icml");
            case 'md':
                send_download(article_to_markdown($article), 'text/markdown; charset=utf-8', "clanok-{$slug}.md");
            case 'zip':
                send_download(generate_single_article_zip($issue, $article), 'application/zip', "clanok-{$slug}.zip");
            case 'pdf':
                json_response(['error' => 'Na WebSupport PHP hostingu nie je binárka Typst. Použite tlačidlo „PDF článku (155×227 mm)“ v prehliadači.'], 501);
        }
    }

    // --- SPELLCHECK / TYPOGRAPHY LINT ---
    if ($route === '/spellcheck' && $method === 'POST') {
        $b = read_json_body();
        $lang = in_array($b['language'] ?? '', ['cs', 'hu'], true) ? $b['language'] : 'sk';
        $findings = check_text_typography_lint((string)($b['text'] ?? ''), $lang);
        json_response(['language' => $lang, 'count' => count($findings), 'findings' => $findings]);
    }
    if ($route === '/spellcheck/suggest' && $method === 'GET') {
        json_response(['word' => (string)($_GET['word'] ?? ''), 'language' => (string)($_GET['language'] ?? 'sk'), 'suggestions' => []]);
    }
    if ($route === '/spellcheck/ignore' && $method === 'POST') {
        $b = read_json_body();
        $w = trim((string)($b['word'] ?? ''));
        $words = add_custom_word($w);
        json_response(['ok' => true, 'word' => $w, 'customCount' => count($words)]);
    }
    if ($route === '/spellcheck/dictionary' && $method === 'GET') {
        json_response(['words' => get_custom_words()]);
    }

    // --- AI ---
    if ($route === '/ai/selection' && $method === 'POST') {
        json_response(run_ai_selection(read_json_body()));
    }
    if (preg_match('#^/issues/([^/]+)/ai$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        $b = read_json_body();
        $art = null;
        foreach (($issue['articles'] ?? []) as $a) if ($a['id'] === ($b['articleId'] ?? '')) $art = $a;
        if (!$art) json_response(['error' => 'Článok sa nenašiel.'], 404);
        json_response(run_ai_editor($art, $b));
    }

    // --- GITHUB SYNC ---
    if (preg_match('#^/issues/([^/]+)/sync/github$#', $route, $m) && $method === 'POST') {
        $issue = get_issue($m[1]);
        if (!$issue) json_response(['error' => 'Číslo sa nenašlo.'], 404);
        json_response(sync_issue_to_github($issue, read_json_body()));
    }

    json_response(['error' => "Endpoint sa nenašiel: {$method} {$route}"], 404);
} catch (RuntimeException $e) {
    $code = $e->getCode();
    json_response(['error' => $e->getMessage()], ($code >= 400 && $code < 600) ? $code : 400);
} catch (Throwable $e) {
    json_response(['error' => 'Interná chyba servera: ' . $e->getMessage()], 500);
}
