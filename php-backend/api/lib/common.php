<?php
declare(strict_types=1);

const SPRAVODAJ_STANDARD = [
    'trimWidthMm' => 155,
    'trimHeightMm' => 227,
    'bleedMm' => 3,
    'rawWidthMm' => 161,
    'rawHeightMm' => 233,
    'marginInsideMm' => 12,
    'marginOutsideMm' => 8,
    'marginTopMm' => 10.8,
    'marginBottomMm' => 12,
    'headerOffsetMm' => 9.4,
    'footerBaselineMm' => 220.8,
    'columns' => 2,
    'columnWidthMm' => 65.5,
    'columnGutterMm' => 4.0,
    'textAreaWidthMm' => 135,
    'minPrintDpi' => 300,
    'warnPrintDpi' => 200,
    'webTargetDpi' => 150,
    'issn' => '1335-5023',
    'brandTitle' => 'SPRAVODAJ',
    'brandSubtitle' => 'slovenskej speleologickej spoločnosti',
    'defaultPaperGsm' => 90,
    'volumeBaseYear' => 1969,
];

const SPRAVODAJ_RUBRICS = [
    'Z DOMOVA',
    'VÝSKUM A PRIESKUM',
    'HISTÓRIA',
    'ZAHRANIČIE',
    'ZO ŽIVOTA SSS',
    'SPOLOČENSKÁ RUBRIKA',
    'ZO SVETA',
    'RECENZIE',
    'SPRÁVY ZO SKUPÍN',
    'OZNAMY',
];

function get_font_presets(): array {
    $sample = 'ľščťžýáíéúäôňďĺŕ ěříů űő ÁÉÍÓÚÄÖÜŐŰ';
    return [
        [
            'id' => 'source-serif-4',
            'name' => 'Source Serif 4 (Default)',
            'description' => 'Najbližšia moderná open-source náhrada za komerčný ITC Legacy Serif + IBM Plex Mono pre obálku.',
            'isDefault' => true,
            'license' => 'SIL OFL 1.1',
            'bodyFont' => "'Source Serif 4', Georgia, serif",
            'bodyTypstName' => 'Source Serif 4',
            'sansFont' => "'Source Sans 3', sans-serif",
            'sansTypstName' => 'Source Sans 3',
            'monoFont' => "'IBM Plex Mono', monospace",
            'monoTypstName' => 'IBM Plex Mono',
            'googleFontsUrl' => 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Source+Sans+3:ital,wght@0,400;0,600;0,700;1,400&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400;1,8..60,700&display=swap',
            'diacriticsSample' => $sample,
        ],
        [
            'id' => 'literata',
            'name' => 'Literata',
            'description' => 'Moderný časopisový serif s výbornou SK/CZ/HU diakritikou.',
            'isDefault' => false,
            'license' => 'SIL OFL 1.1',
            'bodyFont' => "'Literata', Georgia, serif",
            'bodyTypstName' => 'Literata',
            'sansFont' => "'Inter', sans-serif",
            'sansTypstName' => 'Inter',
            'monoFont' => "'JetBrains Mono', monospace",
            'monoTypstName' => 'JetBrains Mono',
            'googleFontsUrl' => 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@600;700&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;0,7..72,700;1,7..72,400;1,7..72,700&display=swap',
            'diacriticsSample' => $sample,
        ],
        [
            'id' => 'newsreader',
            'name' => 'Newsreader',
            'description' => 'Klasický periodický serif vhodný pre dvojstĺpcovú časopisovú sadzbu.',
            'isDefault' => false,
            'license' => 'SIL OFL 1.1',
            'bodyFont' => "'Newsreader', Georgia, serif",
            'bodyTypstName' => 'Newsreader',
            'sansFont' => "'Inter', sans-serif",
            'sansTypstName' => 'Inter',
            'monoFont' => "'IBM Plex Mono', monospace",
            'monoTypstName' => 'IBM Plex Mono',
            'googleFontsUrl' => 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Inter:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,700&display=swap',
            'diacriticsSample' => $sample,
        ],
        [
            'id' => 'eb-garamond',
            'name' => 'EB Garamond',
            'description' => 'Tradičný knižný humanistický serif s plnou SK/CZ/HU podporou.',
            'isDefault' => false,
            'license' => 'SIL OFL 1.1',
            'bodyFont' => "'EB Garamond', Georgia, serif",
            'bodyTypstName' => 'EB Garamond',
            'sansFont' => "'Source Sans 3', sans-serif",
            'sansTypstName' => 'Source Sans 3',
            'monoFont' => "'IBM Plex Mono', monospace",
            'monoTypstName' => 'IBM Plex Mono',
            'googleFontsUrl' => 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,700&family=IBM+Plex+Mono:wght@500;700&family=Source+Sans+3:wght@400;600;700&display=swap',
            'diacriticsSample' => $sample,
        ],
        [
            'id' => 'pt-serif',
            'name' => 'PT Serif',
            'description' => 'Odolný, výrazne čitateľný serif do užších stĺpcov a pre tlač na nenatieranom papieri.',
            'isDefault' => false,
            'license' => 'SIL OFL 1.1',
            'bodyFont' => "'PT Serif', Georgia, serif",
            'bodyTypstName' => 'PT Serif',
            'sansFont' => "'Inter', sans-serif",
            'sansTypstName' => 'Inter',
            'monoFont' => "'IBM Plex Mono', monospace",
            'monoTypstName' => 'IBM Plex Mono',
            'googleFontsUrl' => 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;700&family=Inter:wght@400;500;600;700&family=PT+Serif:ital,wght@0,400;0,700;1,400;1,700&display=swap',
            'diacriticsSample' => $sample,
        ],
    ];
}

function get_font_preset(?string $id): array {
    $presets = get_font_presets();
    foreach ($presets as $p) {
        if ($p['id'] === $id) return $p;
    }
    return $presets[0];
}

function load_env_map(): array {
    static $env = null;
    if ($env !== null) return $env;
    $env = [];
    $envFile = dirname(__DIR__, 2) . '/.env';
    if (is_file($envFile) && is_readable($envFile)) {
        $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
        foreach ($lines as $line) {
            $trim = trim($line);
            if ($trim === '' || str_starts_with($trim, '#')) continue;
            $pos = strpos($trim, '=');
            if ($pos === false) continue;
            $k = trim(substr($trim, 0, $pos));
            $v = trim(substr($trim, $pos + 1));
            $v = trim($v, "\"'");
            $env[$k] = $v;
        }
    }
    return $env;
}

function env_val(string $key, string $default = ''): string {
    $g = getenv($key);
    if ($g !== false && $g !== '') return (string)$g;
    $map = load_env_map();
    return $map[$key] ?? $default;
}

function data_dir(): string {
    $configured = env_val('DATA_DIR', '');
    $dir = $configured !== '' ? $configured : dirname(__DIR__, 2) . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return rtrim($dir, '/');
}

function issues_dir(): string {
    $dir = data_dir() . '/issues';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

function safe_id(string $id): string {
    return preg_replace('/[^a-zA-Z0-9_-]/', '', $id) ?: '';
}

function issue_dir(string $issueId): string {
    return issues_dir() . '/' . safe_id($issueId);
}

function media_dir(string $issueId): string {
    $dir = issue_dir($issueId) . '/media';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

function uuidv4(): string {
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function now_iso(): string {
    return gmdate('Y-m-d\TH:i:s.') . substr((string)microtime(true), -3) . 'Z';
}

function ascii_slug(string $input, int $maxLen = 48): string {
    $s = mb_strtolower($input, 'UTF-8');
    $trans = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s);
    if ($trans !== false && $trans !== '') $s = $trans;
    $s = preg_replace('/[^a-z0-9]+/', '-', $s) ?? '';
    $s = trim($s, '-');
    return substr($s, 0, $maxLen);
}

function article_file_slug(array $article): string {
    $slug = ascii_slug((string)($article['title'] ?? ''), 48);
    return $slug !== '' ? $slug : (string)($article['id'] ?? 'clanok');
}

function json_response($data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function atomic_write(string $path, string $content): void {
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    $tmp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    file_put_contents($tmp, $content, LOCK_EX);
    rename($tmp, $path);
}

function atomic_write_json(string $path, $data): void {
    atomic_write($path, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}

function to_roman(int $num): string {
    if ($num <= 0) return 'I';
    $map = [
        1000 => 'M', 900 => 'CM', 500 => 'D', 400 => 'CD',
        100 => 'C', 90 => 'XC', 50 => 'L', 40 => 'XL',
        10 => 'X', 9 => 'IX', 5 => 'V', 4 => 'IV', 1 => 'I',
    ];
    $out = '';
    foreach ($map as $val => $sym) {
        while ($num >= $val) {
            $out .= $sym;
            $num -= $val;
        }
    }
    return $out;
}

function calculate_volume_roman(int $year): string {
    return to_roman(max(1, $year - SPRAVODAJ_STANDARD['volumeBaseYear']));
}

function calculate_spine_width_mm(int $pageCount, int $paperGsm = 90): float {
    $safePages = max(4, (int)ceil($pageCount / 4) * 4);
    $safeGsm = max(60, min(200, $paperGsm ?: 90));
    $sheetThicknessMm = ($safeGsm / 90.0) * 0.105;
    $raw = ($safePages / 2.0) * $sheetThicknessMm + 0.5;
    return round($raw, 1);
}

function estimate_issue_pages(array $articles): int {
    $raw = 2.0;
    foreach ($articles as $art) {
        $plain = trim(preg_replace('/\s+/u', ' ', strip_tags((string)($art['bodyHtml'] ?? ''))) ?? '');
        $textPages = mb_strlen($plain, 'UTF-8') / 2600.0;
        $imgPages = 0.0;
        foreach (($art['images'] ?? []) as $img) {
            $pl = $img['placement'] ?? 'col1';
            if ($pl === 'col1') $imgPages += 0.22;
            elseif ($pl === 'col2') $imgPages += 0.45;
            else $imgPages += 1.0;
        }
        $raw += max(0.5, 0.25 + $textPages + $imgPages);
    }
    return max(8, (int)ceil($raw / 4) * 4);
}

function placement_width_mm(string $placement): float {
    return match ($placement) {
        'col2' => (float)SPRAVODAJ_STANDARD['textAreaWidthMm'],
        'full-bleed' => (float)SPRAVODAJ_STANDARD['rawWidthMm'],
        default => (float)SPRAVODAJ_STANDARD['columnWidthMm'],
    };
}

function calculate_asset_dpi(array $asset): ?int {
    if (!empty($asset['isSvg'])) return null;
    $w = (int)($asset['widthPx'] ?? 0);
    if ($w <= 0) return null;
    $widthMm = placement_width_mm((string)($asset['placement'] ?? 'col1'));
    return (int)round($w / ($widthMm / 25.4));
}

function analyze_typography_text(string $text): array {
    $plain = strip_tags($text);
    $quotes = preg_match_all('/"(?:[^"]+)"/u', $plain) ?: 0;
    $doubleSpaces = preg_match_all('/ {2,}/u', $plain) ?: 0;
    $hyphenRanges = preg_match_all('/\b\d{1,4}-\d{1,4}\b/u', $plain) ?: 0;
    return [
        'straightQuotes' => $quotes,
        'doubleSpaces' => $doubleSpaces,
        'hyphenRanges' => $hyphenRanges,
        'total' => $quotes + $doubleSpaces + $hyphenRanges,
    ];
}

function fix_plain_typography(string $text, string $lang = 'sk'): string {
    $close = $lang === 'hu' ? '”' : '“';
    $out = preg_replace('/ {2,}/u', ' ', $text) ?? $text;
    $out = preg_replace('/(\d)\s*-\s*(\d)/u', '$1–$2', $out) ?? $out;
    $out = preg_replace('/\s+-\s+/u', ' – ', $out) ?? $out;
    $out = preg_replace('/"([^"]+)"/u', '„$1' . $close, $out) ?? $out;
    // Non-breaking space after single-letter prepositions/conjunctions (SK/CZ/HU)
    $out = preg_replace('/(?<=^|[\s„(])([ksvzouiaKSVZOUIA])\s+(?=\S)/u', "$1\u{00A0}", $out) ?? $out;
    return $out;
}

function fix_html_typography(string $html, string $lang = 'sk'): string {
    $parts = preg_split('/(<[^>]+>)/u', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
    if (!is_array($parts)) return $html;
    foreach ($parts as $i => $part) {
        if ($part === '' || $part[0] === '<') continue;
        $parts[$i] = fix_plain_typography($part, $lang);
    }
    return implode('', $parts);
}

function run_article_preflight(array $article): array {
    $findings = [];
    $artId = (string)($article['id'] ?? '');
    $title = (string)($article['title'] ?? 'Bez názvu');

    if (trim((string)($article['authors'] ?? '')) === '') {
        $findings[] = [
            'id' => "author-$artId",
            'severity' => 'warning',
            'code' => 'MISSING_AUTHOR',
            'message' => 'Článok nemá uvedeného autora.',
            'suggestion' => 'Doplňte meno autora alebo použite AI analýzu importu.',
            'articleId' => $artId,
            'articleTitle' => $title,
            'fixType' => 'field',
        ];
    }
    if (trim((string)($article['rubric'] ?? '')) === '') {
        $findings[] = [
            'id' => "rubric-$artId",
            'severity' => 'warning',
            'code' => 'MISSING_RUBRIC',
            'message' => 'Článok nemá priradenú rubriku.',
            'suggestion' => 'Zvoľte rubriku Spravodaja SSS.',
            'articleId' => $artId,
            'articleTitle' => $title,
            'fixType' => 'field',
        ];
    }

    $typo = analyze_typography_text((string)($article['bodyHtml'] ?? ''));
    if ($typo['total'] > 0) {
        $findings[] = [
            'id' => "typo-$artId",
            'severity' => 'info',
            'code' => 'TYPOGRAPHY',
            'message' => "Typografia: {$typo['straightQuotes']} rovných úvodzoviek, {$typo['doubleSpaces']} zdvojených medzier, {$typo['hyphenRanges']} rozsahov so spojovníkom.",
            'suggestion' => 'Kliknite na „Opraviť SK/CZ/HU typografiu“ pre automatickú úpravu.',
            'articleId' => $artId,
            'articleTitle' => $title,
            'fixType' => 'typography',
        ];
    }

    foreach (($article['images'] ?? []) as $img) {
        $imgId = (string)($img['id'] ?? '');
        $fname = (string)($img['filename'] ?? 'obrázok');
        if (!empty($img['isSvg'])) {
            if (empty($img['svgHasViewBox'])) {
                $findings[] = [
                    'id' => "svg-vb-$imgId",
                    'severity' => 'warning',
                    'code' => 'SVG_NO_VIEWBOX',
                    'message' => "SVG „{$fname}“ nemá atribút viewBox.",
                    'suggestion' => 'Bez viewBox sa môže mapa/graf v PDF zle škálovať.',
                    'articleId' => $artId,
                    'articleTitle' => $title,
                    'assetId' => $imgId,
                ];
            }
            if (!empty($img['svgHasExternalLinks'])) {
                $findings[] = [
                    'id' => "svg-ext-$imgId",
                    'severity' => 'error',
                    'code' => 'SVG_EXTERNAL_LINKS',
                    'message' => "SVG „{$fname}“ obsahuje externé odkazy na rastrové súbory.",
                    'suggestion' => 'Vložte obrázky do SVG (embed) alebo odstráňte externé odkazy.',
                    'articleId' => $artId,
                    'articleTitle' => $title,
                    'assetId' => $imgId,
                ];
            }
        } else {
            $dpi = calculate_asset_dpi($img);
            if ($dpi !== null && $dpi < SPRAVODAJ_STANDARD['warnPrintDpi']) {
                $findings[] = [
                    'id' => "dpi-$imgId",
                    'severity' => 'error',
                    'code' => 'LOW_DPI',
                    'message' => "Obrázok „{$fname}“ má príliš nízke rozlíšenie ({$dpi} DPI pri zvolenej šírke).",
                    'suggestion' => 'Zmenšite šírku na 1 stĺpec alebo nahrajte originál vo vyššom rozlíšení.',
                    'articleId' => $artId,
                    'articleTitle' => $title,
                    'assetId' => $imgId,
                    'fixType' => 'image-placement',
                ];
            } elseif ($dpi !== null && $dpi < SPRAVODAJ_STANDARD['minPrintDpi']) {
                $findings[] = [
                    'id' => "dpi-$imgId",
                    'severity' => 'warning',
                    'code' => 'WARN_DPI',
                    'message' => "Obrázok „{$fname}“ má {$dpi} DPI (odporúča sa ≥ 300 DPI).",
                    'suggestion' => 'Zvážte zmenšenie šírky alebo použitie vyššieho rozlíšenia.',
                    'articleId' => $artId,
                    'articleTitle' => $title,
                    'assetId' => $imgId,
                    'fixType' => 'image-placement',
                ];
            }
        }

        if (trim((string)($img['caption'] ?? '')) === '') {
            $findings[] = [
                'id' => "cap-$imgId",
                'severity' => 'warning',
                'code' => 'IMAGE_MISSING_CAPTION',
                'message' => "Obrázok „{$fname}“ nemá popis (caption).",
                'articleId' => $artId,
                'articleTitle' => $title,
                'assetId' => $imgId,
                'fixType' => 'field',
            ];
        }
        if (trim((string)($img['credit'] ?? '')) === '') {
            $findings[] = [
                'id' => "cred-$imgId",
                'severity' => 'warning',
                'code' => 'IMAGE_MISSING_CREDIT',
                'message' => "Obrázok „{$fname}“ nemá autora (napr. Foto: / Mapa:).",
                'articleId' => $artId,
                'articleTitle' => $title,
                'assetId' => $imgId,
                'fixType' => 'field',
            ];
        }
    }

    return $findings;
}

function run_issue_preflight(array $issue): array {
    $findings = [];
    if (empty($issue['cover']['frontImageId'])) {
        $findings[] = [
            'id' => 'cover-front-missing',
            'severity' => 'warning',
            'code' => 'COVER_MISSING_IMAGE',
            'message' => 'Obálka nemá zvolenú fotografiu pre 1. stranu.',
        ];
    }
    if (trim((string)($issue['cover']['issn'] ?? '')) === '') {
        $findings[] = [
            'id' => 'cover-issn-missing',
            'severity' => 'error',
            'code' => 'MISSING_ISSN',
            'message' => 'Chýba ISSN na obálke/tiráži.',
            'suggestion' => 'Štandard SSS: ' . SPRAVODAJ_STANDARD['issn'],
            'fixType' => 'field',
        ];
    }
    foreach (($issue['articles'] ?? []) as $art) {
        $findings = array_merge($findings, run_article_preflight($art));
    }
    return $findings;
}

function get_issue(string $issueId): ?array {
    $file = issue_dir($issueId) . '/issue.json';
    if (!is_file($file)) return null;
    $raw = file_get_contents($file);
    if ($raw === false) return null;
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}

function save_issue(array $issue): array {
    $issue['updatedAt'] = now_iso();
    $articles = $issue['articles'] ?? [];
    usort($articles, fn($a, $b) => ((int)($a['order'] ?? 0)) <=> ((int)($b['order'] ?? 0)));
    $issue['articles'] = array_values($articles);
    $file = issue_dir((string)$issue['id']) . '/issue.json';
    atomic_write_json($file, $issue);
    return $issue;
}

function list_issues(): array {
    $dir = issues_dir();
    $entries = @scandir($dir) ?: [];
    $issues = [];
    foreach ($entries as $entry) {
        if ($entry === '.' || $entry === '..') continue;
        if (!is_dir($dir . '/' . $entry)) continue;
        $issue = get_issue($entry);
        if ($issue) $issues[] = $issue;
    }
    usort($issues, function ($a, $b) {
        if ((int)$b['year'] !== (int)$a['year']) return (int)$b['year'] <=> (int)$a['year'];
        return (int)$b['number'] <=> (int)$a['number'];
    });
    return $issues;
}

function create_issue(array $input): array {
    $now = now_iso();
    $year = (int)($input['year'] ?? date('Y'));
    $number = (int)($input['number'] ?? 1);
    $slug = sprintf('%d-%02d', $year, $number);
    $id = $slug . '-' . substr(uuidv4(), 0, 6);
    $issue = [
        'id' => $id,
        'slug' => $slug,
        'year' => $year,
        'number' => $number,
        'volumeRoman' => calculate_volume_roman($year),
        'title' => trim((string)($input['title'] ?? '')) ?: "Spravodaj SSS {$number}/{$year}",
        'fontPresetId' => $input['fontPresetId'] ?? 'source-serif-4',
        'paperGsm' => (int)($input['paperGsm'] ?? SPRAVODAJ_STANDARD['defaultPaperGsm']),
        'cover' => [
            'frontCaption' => "Spravodaj SSS {$number}/{$year}",
            'frontCredit' => '',
            'backCaption' => '',
            'backCredit' => '',
            'accentColor' => '#1f2937',
            'issn' => SPRAVODAJ_STANDARD['issn'],
            'showLogo' => true,
        ],
        'colophon' => [
            'publisher' => 'Slovenská speleologická spoločnosť',
            'address' => 'Hodžova 11, 031 01 Liptovský Mikuláš, Slovenská republika',
            'chiefEditor' => 'Hlavný redaktor',
            'editorialBoard' => 'Redakčná rada SSS',
            'typesetting' => 'Spravodaj SSS Studio (Typst / PHP)',
            'printHouse' => '',
            'circulation' => '500 ks',
            'registration' => 'EV 3616/09 · ISSN 1335-5023',
            'note' => 'Za jazykovú a odbornú stránku príspevkov zodpovedajú autori.',
        ],
        'articles' => [],
        'createdAt' => $now,
        'updatedAt' => $now,
    ];
    media_dir($id);
    return save_issue($issue);
}

function rrmdir(string $dir): void {
    if (!is_dir($dir)) return;
    $items = @scandir($dir) ?: [];
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $p = $dir . '/' . $item;
        if (is_dir($p)) rrmdir($p);
        else @unlink($p);
    }
    @rmdir($dir);
}

function delete_issue(string $issueId): bool {
    $dir = issue_dir($issueId);
    if (!is_dir($dir)) return false;
    rrmdir($dir);
    return !is_dir($dir);
}

function save_media_bytes(string $issueId, string $storedFilename, string $bytes): string {
    $safe = basename($storedFilename);
    $full = media_dir($issueId) . '/' . $safe;
    atomic_write($full, $bytes);
    return $full;
}

function read_media_bytes(string $issueId, string $storedFilename): ?string {
    $safe = basename($storedFilename);
    $full = media_dir($issueId) . '/' . $safe;
    if (!is_file($full)) return null;
    $bytes = file_get_contents($full);
    return $bytes === false ? null : $bytes;
}

function ensure_default_issue(): void {
    if (count(list_issues()) > 0) return;
    $year = (int)date('Y');
    $issue = create_issue([
        'year' => $year,
        'number' => 1,
        'title' => "Spravodaj SSS 1/{$year}",
    ]);
    $now = now_iso();
    $issue['articles'][] = [
        'id' => uuidv4(),
        'rubric' => 'VÝSKUM A PRIESKUM',
        'title' => 'Vitajte v Spravodaj SSS Studio',
        'subtitle' => 'Šablóna pripravená na formát 155 × 227 mm',
        'authors' => 'Redakcia SSS',
        'lead' => 'Pretiahnite sem svoj .docx, .odt, .md, .eml alebo .txt súbor a aplikácia ho upraví do štandardu Spravodaja SSS.',
        'bodyHtml' => '<p>Toto je ukážkový článok v čistom dvojstĺpcovom formáte <strong>155 × 227 mm</strong> (okraje 12/8 mm, stĺpce 65,5 + 4 + 65,5 mm). Môžete ho upraviť alebo zmazať a nahrať vlastný dokument.</p><h2>Export pre grafika a tlačiareň</h2><p>Využite tlačidlo <em>Exportovať článok</em> pre stiahnutie .docx, .icml (Adobe InDesign), .md, PDF alebo kompletného ZIP balíka s originálnymi fotkami a nekomprimovanými SVG mapami.</p>',
        'language' => 'sk',
        'images' => [],
        'status' => 'draft',
        'order' => 0,
        'notes' => '',
        'createdAt' => $now,
        'updatedAt' => $now,
    ];
    save_issue($issue);
}
