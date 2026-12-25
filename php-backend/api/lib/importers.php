<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

function detect_mime_from_ext(string $ext, string $fallback = 'application/octet-stream'): string {
    return match (strtolower($ext)) {
        'jpg', 'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'svg' => 'image/svg+xml',
        'webp' => 'image/webp',
        'gif' => 'image/gif',
        default => $fallback,
    };
}

function process_and_store_media(
    string $issueId,
    string $bytes,
    string $originalFilename,
    string $mimeType,
    string $articleId,
    int $figureNumber
): array {
    $ext = strtolower(pathinfo($originalFilename, PATHINFO_EXTENSION));
    $isSvg = $ext === 'svg' || str_contains(strtolower($mimeType), 'svg');
    $safeBase = ascii_slug(pathinfo($originalFilename, PATHINFO_FILENAME), 36) ?: 'image';
    $assetId = uuidv4();
    $shortId = substr($assetId, 0, 8);
    $storedExt = $isSvg ? 'svg' : ($ext ?: 'jpg');
    $storedFilename = "{$safeBase}-{$shortId}.{$storedExt}";
    $actualMime = $isSvg ? 'image/svg+xml' : detect_mime_from_ext($storedExt, $mimeType);

    // SVG: Uložiť bajt-po-bajte bez kompresie alebo úprav!
    save_media_bytes($issueId, $storedFilename, $bytes);

    $widthPx = null;
    $heightPx = null;
    $webFilename = null;
    $svgHasViewBox = null;
    $svgHasExternalLinks = null;

    if ($isSvg) {
        $svgHasViewBox = (bool)preg_match('/viewBox\s*=\s*["\'][^"\']+["\']/i', $bytes);
        $svgHasExternalLinks = (bool)preg_match('/(?:xlink:)?href\s*=\s*["\'](?:https?:|file:|\/)/i', $bytes);
    } else {
        $info = @getimagesizefromstring($bytes);
        if (is_array($info)) {
            $widthPx = (int)$info[0];
            $heightPx = (int)$info[1];
            if (!empty($info['mime'])) $actualMime = $info['mime'];
        }
        // Vytvoriť web kópiu (~150 DPI pre max 135 mm = ~800 px šírka) cez GD
        if (function_exists('imagecreatefromstring') && $widthPx && $heightPx) {
            $src = @imagecreatefromstring($bytes);
            if ($src !== false) {
                $targetMaxW = 900;
                $scale = $widthPx > $targetMaxW ? ($targetMaxW / $widthPx) : 1.0;
                $nw = max(1, (int)round($widthPx * $scale));
                $nh = max(1, (int)round($heightPx * $scale));
                $dst = imagecreatetruecolor($nw, $nh);
                if ($dst !== false) {
                    $white = imagecolorallocate($dst, 255, 255, 255);
                    imagefill($dst, 0, 0, $white);
                    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $widthPx, $heightPx);
                    ob_start();
                    imagejpeg($dst, null, 82);
                    $webBytes = ob_get_clean();
                    imagedestroy($dst);
                    if (is_string($webBytes) && strlen($webBytes) > 0) {
                        $webFilename = "web-{$safeBase}-{$shortId}.jpg";
                        save_media_bytes($issueId, $webFilename, $webBytes);
                    }
                }
                imagedestroy($src);
            }
        }
    }

    return [
        'id' => $assetId,
        'articleId' => $articleId,
        'filename' => $originalFilename,
        'storedFilename' => $storedFilename,
        'webFilename' => $webFilename ?: undefined_null(),
        'mimeType' => $actualMime,
        'isSvg' => $isSvg,
        'sizeBytes' => strlen($bytes),
        'widthPx' => $widthPx,
        'heightPx' => $heightPx,
        'svgHasViewBox' => $svgHasViewBox,
        'svgHasExternalLinks' => $svgHasExternalLinks,
        'placement' => 'col1',
        'caption' => '',
        'credit' => '',
        'figureNumber' => $figureNumber,
        'createdAt' => now_iso(),
    ];
}

function undefined_null() {
    return null;
}

function is_layout_table_inner(string $inner): bool {
    if (!preg_match_all('/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/i', $inner, $m)) {
        return false;
    }
    $cells = $m[1];
    $rowCount = preg_match_all('/<tr\b/i', $inner) ?: 0;
    $hasHeadingOrImg = false;
    foreach ($cells as $c) {
        if (preg_match('/<(?:h1|h2|h3|img|figure)\b/i', $c)) {
            $hasHeadingOrImg = true;
            break;
        }
    }
    if ($hasHeadingOrImg) return true;

    // Jednoriadkové tabuľky s dlhým textom sú takmer vždy Word layout tabuľky (aj keď majú <th>)
    if ($rowCount === 1) {
        foreach ($cells as $c) {
            $textLen = mb_strlen(trim(preg_replace('/\s+/u', ' ', strip_tags($c)) ?? ''), 'UTF-8');
            $pCount = preg_match_all('/<p\b/i', $c) ?: 0;
            if ($textLen > 120 || $pCount >= 2) {
                return true;
            }
        }
    }

    // Skutočné dátové tabuľky s <thead> alebo <th> (a ≥ 2 riadkami) vždy zachovať
    if ($rowCount >= 2 && preg_match('/<(?:thead|th)\b/i', $inner)) return false;

    foreach ($cells as $c) {
        $textLen = mb_strlen(trim(preg_replace('/\s+/u', ' ', strip_tags($c)) ?? ''), 'UTF-8');
        $pCount = preg_match_all('/<p\b/i', $c) ?: 0;
        if ($textLen > 260 || (count($cells) <= 2 && $pCount >= 2)) {
            return true;
        }
    }
    return false;
}

function is_running_header_or_footer(string $plain): bool {
    if ($plain === '') return true;
    // Opakujúce sa hlavičky / päty Spravodaja SSS
    if (preg_match('/^spravodaj\s*\/\s*slovensk[aá]\s+speleologick[aá]\s+spolo[cč]nos[tť]/iu', $plain)) {
        return true;
    }
    if (preg_match('/^(?:spravodaj\s+sss\s+\d+\/\d{4}|issn\s+1335-5023|\d{1,3})$/iu', $plain)) {
        return true;
    }
    if (preg_match('/^speleofotografia\s+20\d{2}$/iu', $plain)) {
        return true;
    }
    return false;
}

function extract_first_paragraph_as_lead(string $html): array {
    $blockRe = '/<(h[1-6]|p|table|ul|ol|blockquote|figure)\b[^>]*>[\s\S]*?<\/\1>/i';
    if (!preg_match_all($blockRe, $html, $matches, PREG_OFFSET_CAPTURE)) {
        return ['lead' => '', 'bodyHtml' => $html];
    }
    $blocks = $matches[0];
    if (count($blocks) < 2) {
        return ['lead' => '', 'bodyHtml' => $html];
    }

    foreach ($blocks as $idx => $cap) {
        $blockHtml = $cap[0];
        $tag = strtolower($matches[1][$idx][0]);
        // Zastaviť pri prvom medzinadpise / tabuľke / zozname — perex je len úvodný odsek článku
        if ($tag === 'h2' || $tag === 'h3' || $tag === 'table' || $tag === 'ul' || $tag === 'ol') {
            break;
        }
        if ($tag !== 'p') {
            continue;
        }
        // Preskočiť čisté obrázkové odseky (<p><figure>...</figure></p>)
        $withoutFigures = preg_replace('/<figure\b[^>]*>[\s\S]*?<\/figure>|<img\b[^>]*>/i', '', $blockHtml) ?? $blockHtml;
        $plain = trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($withoutFigures), ENT_QUOTES | ENT_HTML5, 'UTF-8')) ?? '');
        $len = mb_strlen($plain, 'UTF-8');
        if ($len < 25 || $len > 700) {
            continue;
        }
        // Musí nasledovať ešte ďalší obsah článku
        if ($idx >= count($blocks) - 1) {
            break;
        }
        // Zachovať prípadný <figure> vo vnútri odseku, odstrániť len textový úvod
        $replacement = '';
        if (preg_match_all('/<figure\b[^>]*>[\s\S]*?<\/figure>/i', $blockHtml, $fm)) {
            $replacement = implode("\n", $fm[0]);
        }
        $nextBody = substr($html, 0, $cap[1]) . $replacement . substr($html, $cap[1] + strlen($blockHtml));
        $nextBody = trim(preg_replace("/\n{3,}/", "\n\n", $nextBody) ?? $nextBody);
        return ['lead' => $plain, 'bodyHtml' => $nextBody];
    }

    return ['lead' => '', 'bodyHtml' => $html];
}

function clean_article_html(string $html, array $images = []): array {
    // Odstrániť style/class/width/height/border/bgcolor atribúty
    $out = preg_replace('/\s(?:style|class|width|height|border|cellpadding|cellspacing|bgcolor|align|valign|face|color)\s*=\s*"[^"]*"/i', '', $html) ?? $html;
    $out = preg_replace("/\s(?:style|class|width|height|border|cellpadding|cellspacing|bgcolor|align|valign|face|color)\s*=\s*'[^']*'/i", '', $out) ?? $out;
    // Rozbaliť <span>, <font>, <div>
    $out = preg_replace('/<\/?(?:span|font)\b[^>]*>/i', '', $out) ?? $out;
    $out = preg_replace('/<\/?div\b[^>]*>/i', "\n", $out) ?? $out;

    // Rozbaliť layoutové tabuľky (zachovať dátové tabuľky)
    $out = preg_replace_callback('/<table\b[^>]*>([\s\S]*?)<\/table>/i', function ($m) {
        $inner = $m[1];
        if (!is_layout_table_inner($inner)) {
            return '<table>' . $inner . '</table>';
        }
        preg_match_all('/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/i', $inner, $cm);
        $blocks = [];
        foreach ($cm[1] as $cell) {
            $trimCell = trim($cell);
            if ($trimCell === '') continue;
            // Ak bunka neobsahuje blokové tagy (<p>, <h2>, <figure>), obal ju do <p> (nikdy nenechať <th>!)
            if (!preg_match('/<(?:p|h[1-6]|ul|ol|blockquote|figure)\b/i', $trimCell)) {
                $blocks[] = '<p>' . $trimCell . '</p>';
            } else {
                $blocks[] = $trimCell;
            }
        }
        return "\n" . implode("\n", $blocks) . "\n";
    }, $out) ?? $out;

    // Odstrániť prázdne <p></p> a falošné opakujúce sa hlavičky/päty (zachovať <img> / <figure>)
    $out = preg_replace_callback('/<p\b[^>]*>([\s\S]*?)<\/p>/i', function ($m) {
        $inner = $m[1];
        if (preg_match('/<(?:img|figure)\b/i', $inner)) return $m[0];
        $plain = trim(html_entity_decode(strip_tags($inner), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        if (is_running_header_or_footer($plain)) {
            return '';
        }
        return '<p>' . trim($inner) . '</p>';
    }, $out) ?? $out;

    $out = trim(preg_replace("/\n{3,}/", "\n\n", $out) ?? $out);
    return extract_first_paragraph_as_lead($out);
}

function parse_markdown_inline(string $text): string {
    $s = htmlspecialchars($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $s = preg_replace('/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/u', '<a href="$2">$1</a>', $s) ?? $s;
    $s = preg_replace('/\*\*([^*]+)\*\*/u', '<strong>$1</strong>', $s) ?? $s;
    $s = preg_replace('/__([^_]+)__/u', '<strong>$1</strong>', $s) ?? $s;
    $s = preg_replace('/\*([^*]+)\*/u', '<em>$1</em>', $s) ?? $s;
    $s = preg_replace('/`([^`]+)`/u', '<code>$1</code>', $s) ?? $s;
    return $s;
}

function markdown_to_article(string $raw, string $filename): array {
    $meta = ['title' => '', 'authors' => '', 'rubric' => '', 'subtitle' => ''];
    $body = str_replace("\r\n", "\n", $raw);
    if (preg_match('/^---\n([\s\S]*?)\n---\n([\s\S]*)$/u', $body, $fm)) {
        foreach (explode("\n", $fm[1]) as $line) {
            if (preg_match('/^([a-zA-Z_]+):\s*(.+)$/', trim($line), $kv)) {
                $val = trim($kv[2], "\"' ");
                $meta[strtolower($kv[1])] = $val;
            }
        }
        $body = $fm[2];
    }

    $lines = explode("\n", $body);
    $html = [];
    $i = 0;
    $n = count($lines);
    while ($i < $n) {
        $line = trim($lines[$i]);
        if ($line === '' || preg_match('/^[-*_]{3,}$/', $line)) {
            $i++;
            continue;
        }
        // GFM table
        if (str_contains($line, '|') && ($i + 1) < $n && preg_match('/^\|?[\s:\-|]+\|[\s:\-|]*$/', trim($lines[$i + 1]))) {
            $parseRow = fn(string $r): array => array_map('trim', explode('|', trim($r, " \t|")));
            $headers = $parseRow($line);
            $i += 2;
            $rows = [];
            while ($i < $n && str_contains(trim($lines[$i]), '|') && trim($lines[$i]) !== '') {
                $rows[] = $parseRow($lines[$i]);
                $i++;
            }
            $t = '<table><thead><tr>';
            foreach ($headers as $h) $t .= '<th>' . parse_markdown_inline($h) . '</th>';
            $t .= '</tr></thead><tbody>';
            foreach ($rows as $row) {
                $t .= '<tr>';
                for ($c = 0; $c < count($headers); $c++) {
                    $t .= '<td>' . parse_markdown_inline($row[$c] ?? '') . '</td>';
                }
                $t .= '</tr>';
            }
            $t .= '</tbody></table>';
            $html[] = $t;
            continue;
        }
        // Headings
        if (preg_match('/^(#{1,3})\s+(.+)$/u', $line, $hm)) {
            $lvl = strlen($hm[1]);
            if ($lvl === 1 && $meta['title'] === '') {
                $meta['title'] = trim($hm[2]);
            } else {
                $tag = $lvl <= 2 ? 'h2' : 'h3';
                $html[] = "<{$tag}>" . parse_markdown_inline(trim($hm[2])) . "</{$tag}>";
            }
            $i++;
            continue;
        }
        // Unordered list
        if (preg_match('/^[-*+]\s+(.+)$/u', $line)) {
            $items = [];
            while ($i < $n && preg_match('/^[-*+]\s+(.+)$/u', trim($lines[$i]), $lm)) {
                $items[] = '<li>' . parse_markdown_inline($lm[1]) . '</li>';
                $i++;
            }
            $html[] = '<ul>' . implode('', $items) . '</ul>';
            continue;
        }
        // Ordered list
        if (preg_match('/^\d+\.\s+(.+)$/u', $line)) {
            $items = [];
            while ($i < $n && preg_match('/^\d+\.\s+(.+)$/u', trim($lines[$i]), $lm)) {
                $items[] = '<li>' . parse_markdown_inline($lm[1]) . '</li>';
                $i++;
            }
            $html[] = '<ol>' . implode('', $items) . '</ol>';
            continue;
        }
        // Blockquote
        if (str_starts_with($line, '>')) {
            $q = [];
            while ($i < $n && str_starts_with(trim($lines[$i]), '>')) {
                $q[] = parse_markdown_inline(ltrim(trim($lines[$i]), '> '));
                $i++;
            }
            $html[] = '<blockquote>' . implode(' ', $q) . '</blockquote>';
            continue;
        }
        // Paragraph
        $p = [];
        while ($i < $n && trim($lines[$i]) !== '' && !preg_match('/^(#{1,3}\s|[-*+]\s|\d+\.\s|>|\|)/', trim($lines[$i]))) {
            $p[] = parse_markdown_inline(trim($lines[$i]));
            $i++;
        }
        if (count($p) > 0) $html[] = '<p>' . implode(' ', $p) . '</p>';
    }

    if ($meta['title'] === '') {
        $meta['title'] = pathinfo($filename, PATHINFO_FILENAME);
    }

    return [
        'title' => $meta['title'],
        'subtitle' => $meta['subtitle'],
        'authors' => $meta['authors'],
        'lead' => $meta['lead'] ?? '',
        'rubric' => $meta['rubric'] ?: 'Z DOMOVA',
        'bodyHtml' => implode("\n", $html),
    ];
}

function import_docx_bytes(string $issueId, string $articleId, string $bytes, string $filename): array {
    $tmp = tempnam(sys_get_temp_dir(), 'docx_');
    file_put_contents($tmp, $bytes);
    $zip = new ZipArchive();
    $images = [];
    $warnings = [];
    $htmlParts = [];
    $title = pathinfo($filename, PATHINFO_FILENAME);
    $titleFound = false;

    try {
        if ($zip->open($tmp) !== true) {
            throw new RuntimeException('Nepodarilo sa otvoriť .docx súbor.');
        }
        $docXml = $zip->getFromName('word/document.xml');
        if ($docXml === false) {
            throw new RuntimeException('Chýba word/document.xml v .docx súbore.');
        }

        // Load relationships for images
        $rels = [];
        $relsXml = $zip->getFromName('word/_rels/document.xml.rels');
        if ($relsXml !== false) {
            $rd = new DOMDocument();
            @$rd->loadXML($relsXml);
            foreach ($rd->getElementsByTagName('Relationship') as $rel) {
                $rels[$rel->getAttribute('Id')] = $rel->getAttribute('Target');
            }
        }

        $assetByRid = [];
        $dom = new DOMDocument();
        @$dom->loadXML($docXml);
        $xp = new DOMXPath($dom);
        $xp->registerNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main');
        $xp->registerNamespace('a', 'http://schemas.openxmlformats.org/drawingml/2006/main');
        $xp->registerNamespace('r', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships');

        $renderRuns = function (DOMNode $p) use ($xp, $zip, $rels, &$assetByRid, &$images, $issueId, $articleId): string {
            $out = '';
            $children = $xp->query('.//w:r|.//w:hyperlink//w:r', $p);
            if ($children) {
                foreach ($children as $r) {
                    $blips = $xp->query('.//a:blip', $r);
                    if ($blips && $blips->length > 0) {
                        foreach ($blips as $blip) {
                            $rid = $blip->getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
                            if ($rid && isset($rels[$rid]) && !isset($assetByRid[$rid])) {
                                $target = 'word/' . ltrim($rels[$rid], '/');
                                $imgBytes = $zip->getFromName($target);
                                if ($imgBytes !== false) {
                                    $base = basename($target);
                                    $mime = detect_mime_from_ext(pathinfo($base, PATHINFO_EXTENSION));
                                    $asset = process_and_store_media($issueId, $imgBytes, $base, $mime, $articleId, count($images) + 1);
                                    $images[] = $asset;
                                    $assetByRid[$rid] = $asset;
                                    $out .= '<figure data-asset-id="' . $asset['id'] . '" data-placement="col1"></figure>';
                                }
                            }
                        }
                    }
                    $tNodes = $xp->query('w:t', $r);
                    $txt = '';
                    if ($tNodes) {
                        foreach ($tNodes as $tn) $txt .= $tn->nodeValue;
                    }
                    if ($txt === '') continue;
                    $esc = htmlspecialchars($txt, ENT_QUOTES | ENT_HTML5, 'UTF-8');
                    $isBold = $xp->query('w:rPr/w:b[not(@w:val="0") and not(@w:val="false")]', $r)->length > 0;
                    $isItal = $xp->query('w:rPr/w:i[not(@w:val="0") and not(@w:val="false")]', $r)->length > 0;
                    if ($isBold && $isItal) $out .= "<strong><em>{$esc}</em></strong>";
                    elseif ($isBold) $out .= "<strong>{$esc}</strong>";
                    elseif ($isItal) $out .= "<em>{$esc}</em>";
                    else $out .= $esc;
                }
            }
            return $out;
        };

        $renderParagraph = function (DOMNode $p) use ($xp, $renderRuns, &$titleFound, &$title, &$images): ?string {
            $styleNode = $xp->query('w:pPr/w:pStyle', $p)->item(0);
            $style = $styleNode ? strtolower($styleNode->getAttribute('w:val')) : '';
            $content = trim($renderRuns($p));
            if ($content === '') return null;
            $plain = trim(html_entity_decode(strip_tags($content), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            if (!str_contains($content, '<figure') && is_running_header_or_footer($plain)) {
                return null;
            }
            if (str_contains($style, 'heading1') || str_contains($style, 'title')) {
                if (!$titleFound) {
                    $title = $plain;
                    $titleFound = true;
                    return null;
                }
                return "<h2>{$content}</h2>";
            }
            if (str_contains($style, 'heading2')) {
                return "<h2>{$content}</h2>";
            }
            if (str_contains($style, 'heading3')) {
                return "<h3>{$content}</h3>";
            }
            if (str_contains($style, 'caption') && count($images) > 0) {
                $lastIdx = count($images) - 1;
                if ($images[$lastIdx]['caption'] === '') {
                    $images[$lastIdx]['caption'] = $plain;
                }
                return null;
            }
            return "<p>{$content}</p>";
        };

        $body = $xp->query('//w:body')->item(0);
        if ($body) {
            foreach ($body->childNodes as $node) {
                if ($node->localName === 'p') {
                    $rendered = $renderParagraph($node);
                    if ($rendered !== null) $htmlParts[] = $rendered;
                } elseif ($node->localName === 'tbl') {
                    $rows = $xp->query('w:tr', $node);
                    if (!$rows || $rows->length === 0) continue;

                    $parsedRows = [];
                    $maxCols = 0;
                    $isLayout = false;
                    $row0HasTblHeader = false;

                    foreach ($rows as $rIdx => $tr) {
                        if ($rIdx === 0 && $xp->query('w:trPr/w:tblHeader', $tr)->length > 0) {
                            $row0HasTblHeader = true;
                        }
                        $cells = $xp->query('w:tc', $tr);
                        $rowCells = [];
                        if ($cells) {
                            if ($cells->length > $maxCols) $maxCols = $cells->length;
                            foreach ($cells as $tc) {
                                $blocks = [];
                                $cellPlainLen = 0;
                                foreach ($xp->query('w:p', $tc) as $cp) {
                                    $r = $renderParagraph($cp);
                                    if ($r !== null) {
                                        $blocks[] = $r;
                                        $cellPlainLen += mb_strlen(trim(html_entity_decode(strip_tags($r), ENT_QUOTES | ENT_HTML5, 'UTF-8')), 'UTF-8');
                                        if (preg_match('/<(?:h1|h2|h3|figure)\b/i', $r)) {
                                            $isLayout = true;
                                        }
                                    }
                                }
                                if ($rows->length === 1 && ($cellPlainLen > 120 || count($blocks) >= 2)) {
                                    $isLayout = true;
                                }
                                if ($cellPlainLen > 260) {
                                    $isLayout = true;
                                }
                                $rowCells[] = ['blocks' => $blocks, 'len' => $cellPlainLen];
                            }
                        }
                        $parsedRows[] = $rowCells;
                    }

                    if ($maxCols <= 2) {
                        foreach ($parsedRows as $pr) {
                            foreach ($pr as $cell) {
                                if (count($cell['blocks']) >= 2) $isLayout = true;
                            }
                        }
                    }

                    if ($isLayout) {
                        foreach ($parsedRows as $pr) {
                            foreach ($pr as $cell) {
                                foreach ($cell['blocks'] as $blk) {
                                    $htmlParts[] = $blk;
                                }
                            }
                        }
                    } else {
                        $row0Short = count($parsedRows) >= 2 && count(array_filter($parsedRows[0], fn($c) => $c['len'] > 80)) === 0;
                        $useHeader = $row0HasTblHeader || $row0Short;
                        $t = '<table>';
                        if ($useHeader) $t .= '<thead>';
                        foreach ($parsedRows as $rIdx => $pr) {
                            if ($useHeader && $rIdx === 1) $t .= '</thead><tbody>';
                            $t .= '<tr>';
                            $tag = ($useHeader && $rIdx === 0) ? 'th' : 'td';
                            foreach ($pr as $cell) {
                                $cellText = implode(' ', array_map(
                                    fn($blk) => preg_replace('/^<p>([\s\S]*)<\/p>$/i', '$1', $blk) ?? $blk,
                                    $cell['blocks']
                                ));
                                $t .= "<{$tag}>{$cellText}</{$tag}>";
                            }
                            $t .= '</tr>';
                        }
                        if ($useHeader) $t .= count($parsedRows) > 1 ? '</tbody>' : '</thead>';
                        $t .= '</table>';
                        $htmlParts[] = $t;
                    }
                }
            }
        }
        $zip->close();
    } finally {
        @unlink($tmp);
    }

    $cleaned = clean_article_html(implode("\n", $htmlParts), $images);
    return [
        'title' => $title,
        'subtitle' => '',
        'authors' => '',
        'lead' => $cleaned['lead'],
        'rubric' => 'Z DOMOVA',
        'bodyHtml' => $cleaned['bodyHtml'],
        'images' => $images,
        'warnings' => $warnings,
    ];
}

function import_odt_bytes(string $issueId, string $articleId, string $bytes, string $filename): array {
    $tmp = tempnam(sys_get_temp_dir(), 'odt_');
    file_put_contents($tmp, $bytes);
    $zip = new ZipArchive();
    $images = [];
    $htmlParts = [];
    $title = pathinfo($filename, PATHINFO_FILENAME);

    try {
        if ($zip->open($tmp) !== true) {
            throw new RuntimeException('Nepodarilo sa otvoriť .odt súbor.');
        }
        $contentXml = $zip->getFromName('content.xml');
        if ($contentXml === false) {
            throw new RuntimeException('Chýba content.xml v .odt súbore.');
        }
        $dom = new DOMDocument();
        @$dom->loadXML($contentXml);
        $xp = new DOMXPath($dom);
        $xp->registerNamespace('text', 'urn:oasis:names:tc:opendocument:xmlns:text:1.0');
        $xp->registerNamespace('draw', 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0');
        $xp->registerNamespace('xlink', 'http://www.w3.org/1999/xlink');

        foreach ($xp->query('//text:h | //text:p') as $node) {
            $txt = trim($node->textContent);
            if ($txt !== '') {
                $esc = htmlspecialchars($txt, ENT_QUOTES | ENT_HTML5, 'UTF-8');
                if ($node->localName === 'h') {
                    $lvl = (int)($node->getAttribute('text:outline-level') ?: 2);
                    if ($lvl === 1 && $title === pathinfo($filename, PATHINFO_FILENAME)) {
                        $title = $txt;
                    } else {
                        $tag = $lvl <= 2 ? 'h2' : 'h3';
                        $htmlParts[] = "<{$tag}>{$esc}</{$tag}>";
                    }
                } else {
                    $htmlParts[] = "<p>{$esc}</p>";
                }
            }
        }
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $name = $zip->getNameIndex($i);
            if (is_string($name) && str_starts_with($name, 'Pictures/') && !str_ends_with($name, '/')) {
                $imgBytes = $zip->getFromIndex($i);
                if ($imgBytes !== false) {
                    $base = basename($name);
                    $mime = detect_mime_from_ext(pathinfo($base, PATHINFO_EXTENSION));
                    $asset = process_and_store_media($issueId, $imgBytes, $base, $mime, $articleId, count($images) + 1);
                    $images[] = $asset;
                    $htmlParts[] = '<figure data-asset-id="' . $asset['id'] . '" data-placement="col1"></figure>';
                }
            }
        }
        $zip->close();
    } finally {
        @unlink($tmp);
    }

    return [
        'title' => $title,
        'subtitle' => '',
        'authors' => '',
        'rubric' => 'Z DOMOVA',
        'bodyHtml' => implode("\n", $htmlParts),
        'images' => $images,
        'warnings' => [],
    ];
}

function import_document_bytes(string $issueId, string $bytes, string $filename, int $order): array {
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    $articleId = uuidv4();
    $now = now_iso();
    $images = [];
    $warnings = [];
    $parsed = [
        'title' => pathinfo($filename, PATHINFO_FILENAME),
        'subtitle' => '',
        'authors' => '',
        'lead' => '',
        'rubric' => 'Z DOMOVA',
        'bodyHtml' => '',
    ];

    if ($ext === 'docx') {
        $res = import_docx_bytes($issueId, $articleId, $bytes, $filename);
        $parsed = array_merge($parsed, $res);
        $images = $res['images'];
        $warnings = $res['warnings'];
    } elseif ($ext === 'odt') {
        $res = import_odt_bytes($issueId, $articleId, $bytes, $filename);
        $parsed = array_merge($parsed, $res);
        $images = $res['images'];
    } elseif ($ext === 'md' || $ext === 'markdown') {
        $parsed = array_merge($parsed, markdown_to_article($bytes, $filename));
    } elseif ($ext === 'html' || $ext === 'htm') {
        if (preg_match('/<title[^>]*>([\s\S]*?)<\/title>/i', $bytes, $tm)) {
            $parsed['title'] = trim(strip_tags($tm[1]));
        }
        $body = preg_match('/<body[^>]*>([\s\S]*?)<\/body>/i', $bytes, $bm) ? $bm[1] : $bytes;
        $cleaned = clean_article_html($body);
        $parsed['bodyHtml'] = $cleaned['bodyHtml'];
        if ($cleaned['lead'] !== '') $parsed['lead'] = $cleaned['lead'];
    } elseif ($ext === 'eml') {
        $parts = preg_split("/\r?\n\r?\n/", $bytes, 2);
        $headersRaw = $parts[0] ?? '';
        $bodyRaw = $parts[1] ?? '';
        if (preg_match('/^Subject:\s*(.+)$/mi', $headersRaw, $sm)) {
            $parsed['title'] = trim(mb_decode_mimeheader(trim($sm[1])));
        }
        if (preg_match('/^From:\s*(.+)$/mi', $headersRaw, $fm)) {
            $parsed['authors'] = trim(preg_replace('/<[^>]+>/', '', mb_decode_mimeheader(trim($fm[1]))) ?? '');
        }
        $lines = preg_split("/\r?\n\r?\n/", trim($bodyRaw)) ?: [];
        $parsed['bodyHtml'] = implode("\n", array_map(
            fn($p) => '<p>' . nl2br(htmlspecialchars(trim($p), ENT_QUOTES | ENT_HTML5, 'UTF-8')) . '</p>',
            array_filter($lines, fn($p) => trim($p) !== '')
        ));
    } else {
        $text = str_replace("\r\n", "\n", $bytes);
        $paras = preg_split("/\n{2,}/", trim($text)) ?: [];
        if (count($paras) > 0 && mb_strlen(trim($paras[0]), 'UTF-8') < 120) {
            $parsed['title'] = trim($paras[0]);
            array_shift($paras);
        }
        $parsed['bodyHtml'] = implode("\n", array_map(
            fn($p) => '<p>' . nl2br(htmlspecialchars(trim($p), ENT_QUOTES | ENT_HTML5, 'UTF-8')) . '</p>',
            array_filter($paras, fn($p) => trim($p) !== '')
        ));
    }

    // Automaticky použiť prvý textový odsek ako perex (lead), ak ešte nie je nastavený
    if (trim((string)($parsed['lead'] ?? '')) === '') {
        $extracted = extract_first_paragraph_as_lead((string)$parsed['bodyHtml']);
        if ($extracted['lead'] !== '') {
            $parsed['lead'] = $extracted['lead'];
            $parsed['bodyHtml'] = $extracted['bodyHtml'];
        }
    }

    $article = [
        'id' => $articleId,
        'rubric' => $parsed['rubric'] ?: 'Z DOMOVA',
        'title' => $parsed['title'] ?: pathinfo($filename, PATHINFO_FILENAME),
        'subtitle' => $parsed['subtitle'] ?? '',
        'authors' => $parsed['authors'] ?? '',
        'lead' => $parsed['lead'] ?? '',
        'bodyHtml' => $parsed['bodyHtml'],
        'language' => 'sk',
        'images' => $images,
        'status' => 'draft',
        'order' => $order,
        'notes' => '',
        'sourceFilename' => $filename,
        'createdAt' => $now,
        'updatedAt' => $now,
    ];

    return [
        'article' => $article,
        'warnings' => $warnings,
        'extractedMediaCount' => count($images),
    ];
}
