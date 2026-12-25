<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

function custom_dict_file(): string {
    return data_dir() . '/dictionary.json';
}

function get_custom_words(): array {
    $file = custom_dict_file();
    if (!is_file($file)) return [];
    $data = json_decode((string)file_get_contents($file), true);
    return is_array($data) ? array_values($data) : [];
}

function add_custom_word(string $word): array {
    $words = get_custom_words();
    $w = trim($word);
    if ($w !== '' && !in_array($w, $words, true)) {
        $words[] = $w;
        atomic_write_json(custom_dict_file(), $words);
    }
    return $words;
}

function check_text_typography_lint(string $text, string $language = 'sk'): array {
    $findings = [];
    // Double spaces
    if (preg_match_all('/ {2,}/u', $text, $m)) {
        foreach (array_slice($m[0], 0, 20) as $hit) {
            $findings[] = [
                'type' => 'typography',
                'word' => $hit,
                'message' => 'Zdvojená medzera.',
                'suggestions' => [' '],
                'source' => 'typography',
            ];
        }
    }
    // Straight quotes
    if (preg_match_all('/"[^"]{1,80}"/u', $text, $m)) {
        $close = $language === 'hu' ? '”' : '“';
        foreach (array_slice($m[0], 0, 20) as $hit) {
            $inner = trim($hit, '"');
            $findings[] = [
                'type' => 'typography',
                'word' => $hit,
                'message' => 'Rovné úvodzovky — použiť SK/CZ/HU typografické.',
                'suggestions' => ['„' . $inner . $close],
                'source' => 'typography',
            ];
        }
    }
    // Space before punctuation
    if (preg_match_all('/\s+[,.;:!?]/u', $text, $m)) {
        foreach (array_slice($m[0], 0, 15) as $hit) {
            $findings[] = [
                'type' => 'typography',
                'word' => $hit,
                'message' => 'Medzera pred interpunkčným znamienkom.',
                'suggestions' => [trim($hit)],
                'source' => 'typography',
            ];
        }
    }
    // Hyphen numeric ranges
    if (preg_match_all('/\b(\d{1,4})-(\d{1,4})\b/u', $text, $m, PREG_SET_ORDER)) {
        foreach (array_slice($m, 0, 15) as $hit) {
            $findings[] = [
                'type' => 'typography',
                'word' => $hit[0],
                'message' => 'Rozsah so spojovníkom — odporúča sa pomlčka (–).',
                'suggestions' => [$hit[1] . '–' . $hit[2]],
                'source' => 'typography',
            ];
        }
    }
    return $findings;
}

function curl_json_post(string $url, array $headers, array $payload): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT => 60,
    ]);
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false) {
        throw new RuntimeException('HTTP požiadavka zlyhala: ' . $err);
    }
    $data = json_decode($raw, true);
    if ($status >= 400) {
        $msg = is_array($data) ? ($data['error']['message'] ?? $data['error'] ?? $raw) : $raw;
        throw new RuntimeException('Chyba AI/API (' . $status . '): ' . (is_string($msg) ? $msg : json_encode($msg)));
    }
    return is_array($data) ? $data : [];
}

function call_ai_text(string $provider, string $apiKey, string $model, string $system, string $userPrompt): array {
    $key = trim($apiKey);
    if ($provider === 'gemini') {
        if ($key === '') $key = env_val('GEMINI_API_KEY', '');
        if ($key === '') throw new RuntimeException('Chýba API kľúč pre Google Gemini.');
        $mdl = $model !== '' ? $model : 'gemini-2.0-flash';
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$mdl}:generateContent?key=" . urlencode($key);
        $res = curl_json_post($url, [], [
            'systemInstruction' => ['parts' => [['text' => $system]]],
            'contents' => [['role' => 'user', 'parts' => [['text' => $userPrompt]]]],
            'generationConfig' => ['temperature' => 0.25],
        ]);
        $text = (string)($res['candidates'][0]['content']['parts'][0]['text'] ?? '');
        return ['provider' => 'gemini', 'model' => $mdl, 'text' => $text];
    }
    if ($provider === 'openrouter') {
        if ($key === '') $key = env_val('OPENROUTER_API_KEY', '');
        if ($key === '') throw new RuntimeException('Chýba API kľúč pre OpenRouter.');
        $mdl = $model !== '' ? $model : 'google/gemini-2.0-flash-001';
        $res = curl_json_post('https://openrouter.ai/api/v1/chat/completions', [
            'Authorization: Bearer ' . $key,
        ], [
            'model' => $mdl,
            'temperature' => 0.25,
            'messages' => [
                ['role' => 'system', 'content' => $system],
                ['role' => 'user', 'content' => $userPrompt],
            ],
        ]);
        $text = (string)($res['choices'][0]['message']['content'] ?? '');
        return ['provider' => 'openrouter', 'model' => $mdl, 'text' => $text];
    }
    if ($key === '') $key = env_val('OPENAI_API_KEY', '');
    if ($key === '') throw new RuntimeException('Chýba API kľúč pre OpenAI.');
    $mdl = $model !== '' ? $model : 'gpt-4o-mini';
    $res = curl_json_post('https://api.openai.com/v1/chat/completions', [
        'Authorization: Bearer ' . $key,
    ], [
        'model' => $mdl,
        'temperature' => 0.25,
        'messages' => [
            ['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => $userPrompt],
        ],
    ]);
    $text = (string)($res['choices'][0]['message']['content'] ?? '');
    return ['provider' => 'openai', 'model' => $mdl, 'text' => $text];
}

function strip_code_fences(string $text): string {
    $t = trim($text);
    if (preg_match('/^```(?:html|json)?\s*([\s\S]*?)\s*```$/i', $t, $m)) {
        return trim($m[1]);
    }
    return $t;
}

function run_ai_selection(array $req): array {
    $selectedText = trim((string)($req['selectedText'] ?? ''));
    $instruction = trim((string)($req['instruction'] ?? ''));
    if ($selectedText === '' || $instruction === '') {
        throw new RuntimeException('Chýba označený text alebo pokyn pre AI.');
    }
    $provider = in_array($req['provider'] ?? '', ['openai', 'openrouter'], true) ? $req['provider'] : 'gemini';
    $system = 'Si skúsený redaktor časopisu Spravodaj SSS. Vráť IBA čisté HTML (<p>, <h2>, <h3>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <em>) bez markdown backticks.';
    $prompt = "Pokyn redaktora: {$instruction}\n\nOznačený text:\n{$selectedText}";
    $res = call_ai_text($provider, (string)($req['apiKey'] ?? ''), (string)($req['model'] ?? ''), $system, $prompt);
    return [
        'provider' => $res['provider'],
        'model' => $res['model'],
        'summary' => 'AI úprava pripravená',
        'replacementHtml' => strip_code_fences($res['text']),
    ];
}

function run_ai_editor(array $article, array $req): array {
    $provider = in_array($req['provider'] ?? '', ['openai', 'openrouter'], true) ? $req['provider'] : 'gemini';
    $instruction = trim((string)($req['instruction'] ?? 'Skontroluj článok a navrhni opravy.'));
    $system = 'Si redaktor Spravodaj SSS. Odpovedz stručne po slovensky. Vráť JSON: {"summary":"...","actions":[{"type":"replace_html","label":"...","newHtml":"..."}]} alebo čistý text.';
    $prompt = "Článok: {$article['title']}\nAutor: {$article['authors']}\nRubrika: {$article['rubric']}\n\nPokyn: {$instruction}\n\nObsah HTML:\n{$article['bodyHtml']}";
    $res = call_ai_text($provider, (string)($req['apiKey'] ?? ''), (string)($req['model'] ?? ''), $system, $prompt);
    $raw = strip_code_fences($res['text']);
    $decoded = json_decode($raw, true);
    if (is_array($decoded) && isset($decoded['summary'])) {
        return [
            'provider' => $res['provider'],
            'model' => $res['model'],
            'summary' => (string)$decoded['summary'],
            'actions' => is_array($decoded['actions'] ?? null) ? $decoded['actions'] : [],
        ];
    }
    return [
        'provider' => $res['provider'],
        'model' => $res['model'],
        'summary' => $raw,
        'actions' => [],
    ];
}

function sync_issue_to_github(array $issue, array $payload): array {
    $token = trim((string)($payload['token'] ?? ''));
    $repo = trim((string)($payload['repo'] ?? ''));
    $branch = trim((string)($payload['branch'] ?? 'main')) ?: 'main';
    $message = trim((string)($payload['commitMessage'] ?? '')) ?: "Sync Spravodaj SSS {$issue['number']}/{$issue['year']}";
    if ($token === '' || !str_contains($repo, '/')) {
        throw new RuntimeException('Zadajte GitHub token a repozitár vo formáte owner/repo.');
    }
    $headers = [
        'Authorization: Bearer ' . $token,
        'Accept: application/vnd.github+json',
        'User-Agent: Spravodaj-SSS-Studio-PHP',
    ];
    $files = generate_typst_files($issue);
    $files['issue.json'] = (string)json_encode($issue, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    $uploaded = 0;
    $lastSha = '';

    foreach ($files as $relPath => $content) {
        $url = "https://api.github.com/repos/{$repo}/contents/issues/{$issue['slug']}/{$relPath}";
        // Try fetch existing SHA
        $ch = curl_init($url . '?ref=' . urlencode($branch));
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 20]);
        $existingRaw = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $body = [
            'message' => $message,
            'content' => base64_encode($content),
            'branch' => $branch,
        ];
        if ($code === 200 && is_string($existingRaw)) {
            $ex = json_decode($existingRaw, true);
            if (!empty($ex['sha'])) $body['sha'] = $ex['sha'];
        }
        $ch2 = curl_init($url);
        curl_setopt_array($ch2, [
            CURLOPT_CUSTOMREQUEST => 'PUT',
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
            CURLOPT_POSTFIELDS => json_encode($body),
            CURLOPT_TIMEOUT => 30,
        ]);
        $putRaw = curl_exec($ch2);
        $putCode = (int)curl_getinfo($ch2, CURLINFO_HTTP_CODE);
        curl_close($ch2);
        if ($putCode >= 400) {
            throw new RuntimeException("GitHub upload zlyhal pre {$relPath} (HTTP {$putCode}).");
        }
        $putJson = json_decode((string)$putRaw, true);
        if (!empty($putJson['commit']['sha'])) $lastSha = $putJson['commit']['sha'];
        $uploaded++;
    }

    return [
        'repo' => $repo,
        'branch' => $branch,
        'commitSha' => $lastSha,
        'filesUploaded' => $uploaded,
        'url' => "https://github.com/{$repo}/tree/{$branch}/issues/{$issue['slug']}",
    ];
}
