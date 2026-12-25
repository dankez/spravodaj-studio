<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

function xml_esc(string $s): string {
    return htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

function html_to_plain_text(string $html): string {
    $t = preg_replace('/<br\s*\/?>/i', "\n", $html) ?? $html;
    $t = strip_tags($t);
    return html_entity_decode($t, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function inline_html_to_md(string $html): string {
    $s = preg_replace('/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i', '[$2]($1)', $html) ?? $html;
    $s = preg_replace('/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/i', '**$1**', $s) ?? $s;
    $s = preg_replace('/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/i', '*$1*', $s) ?? $s;
    $s = preg_replace('/<br\s*\/?>/i', "\n", $s) ?? $s;
    $s = strip_tags($s);
    $s = html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    return trim(preg_replace('/[ \t]+/u', ' ', $s) ?? $s);
}

function placement_label(string $placement): string {
    return match ($placement) {
        'full-bleed' => 'celá strana',
        'col2' => 'celá šírka (2 stĺpce)',
        default => '1 stĺpec',
    };
}

function figure_caption_text(array $asset, int $idx): string {
    $num = (int)($asset['figureNumber'] ?? $idx);
    $parts = [];
    if (trim((string)($asset['caption'] ?? '')) !== '') $parts[] = trim((string)$asset['caption']);
    if (trim((string)($asset['credit'] ?? '')) !== '') $parts[] = '(' . trim((string)$asset['credit']) . ')';
    return count($parts) > 0 ? "Obr. {$num}: " . implode(' ', $parts) : "Obr. {$num}: " . ($asset['filename'] ?? '');
}

function parse_html_blocks(string $bodyHtml): array {
    $blocks = [];
    $re = '/<(h2|h3|p|blockquote|ul|ol|table|figure)\b([^>]*)>([\s\S]*?)<\/\1>/i';
    $offset = 0;
    while (preg_match($re, $bodyHtml, $m, PREG_OFFSET_CAPTURE, $offset)) {
        $start = $m[0][1];
        $len = strlen($m[0][0]);
        $tag = strtolower($m[1][0]);
        $attrs = $m[2][0];
        $inner = $m[3][0];

        if ($tag === 'h2' || $tag === 'h3' || $tag === 'p' || $tag === 'blockquote') {
            if (trim(html_to_plain_text($inner)) !== '') {
                $blocks[] = ['kind' => $tag, 'html' => $inner];
            }
        } elseif ($tag === 'ul' || $tag === 'ol') {
            $items = [];
            if (preg_match_all('/<li\b[^>]*>([\s\S]*?)<\/li>/i', $inner, $lm)) {
                foreach ($lm[1] as $li) {
                    if (trim(html_to_plain_text($li)) !== '') $items[] = trim($li);
                }
            }
            if ($items) $blocks[] = ['kind' => 'list', 'ordered' => $tag === 'ol', 'items' => $items];
        } elseif ($tag === 'table') {
            $rows = [];
            $theadEnd = -1;
            if (preg_match('/<thead\b[^>]*>[\s\S]*?<\/thead>/i', $inner, $thm, PREG_OFFSET_CAPTURE)) {
                $theadEnd = $thm[0][1] + strlen($thm[0][0]);
            }
            if (preg_match_all('/<tr\b[^>]*>([\s\S]*?)<\/tr>/i', $inner, $rm, PREG_OFFSET_CAPTURE)) {
                foreach ($rm[1] as $rowCap) {
                    $rowHtml = $rowCap[0];
                    $isHeader = ($theadEnd > 0 && $rowCap[1] < $theadEnd);
                    $cells = [];
                    if (preg_match_all('/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/i', $rowHtml, $cm)) {
                        foreach ($cm[1] as $ci => $ctag) {
                            if (strtolower($ctag) === 'th') $isHeader = true;
                            $cells[] = trim($cm[2][$ci]);
                        }
                    }
                    if ($cells) $rows[] = ['isHeader' => $isHeader, 'cells' => $cells];
                }
            }
            if ($rows) $blocks[] = ['kind' => 'table', 'rows' => $rows];
        } elseif ($tag === 'figure') {
            if (preg_match('/data-asset-id="([^"]+)"/i', $attrs, $idm)) {
                $pl = preg_match('/data-placement="([^"]+)"/i', $attrs, $pm) ? $pm[1] : null;
                $blocks[] = ['kind' => 'figure', 'assetId' => $idm[1], 'placement' => $pl];
            }
        }
        $offset = $start + $len;
    }
    return $blocks;
}

function article_to_markdown(array $article): string {
    $assets = [];
    foreach (($article['images'] ?? []) as $idx => $m) $assets[$m['id']] = ['asset' => $m, 'idx' => $idx + 1];
    $placed = [];
    $out = [];

    foreach (parse_html_blocks((string)($article['bodyHtml'] ?? '')) as $b) {
        if ($b['kind'] === 'h2') $out[] = '## ' . inline_html_to_md($b['html']);
        elseif ($b['kind'] === 'h3') $out[] = '### ' . inline_html_to_md($b['html']);
        elseif ($b['kind'] === 'p') $out[] = inline_html_to_md($b['html']);
        elseif ($b['kind'] === 'blockquote') $out[] = '> ' . str_replace("\n", "\n> ", inline_html_to_md($b['html']));
        elseif ($b['kind'] === 'list') {
            $lines = [];
            foreach ($b['items'] as $i => $item) {
                $lines[] = ($b['ordered'] ? ($i + 1) . '. ' : '- ') . inline_html_to_md($item);
            }
            $out[] = implode("\n", $lines);
        } elseif ($b['kind'] === 'table') {
            $cols = max(array_map(fn($r) => count($r['cells']), $b['rows']));
            $fmt = function (array $cells) use ($cols): string {
                $arr = [];
                for ($c = 0; $c < $cols; $c++) {
                    $arr[] = str_replace('|', '\\|', preg_replace('/\n+/u', ' ', inline_html_to_md($cells[$c] ?? '')) ?? '');
                }
                return '| ' . implode(' | ', $arr) . ' |';
            };
            $tbl = [$fmt($b['rows'][0]['cells']), '| ' . implode(' | ', array_fill(0, $cols, '---')) . ' |'];
            for ($r = 1; $r < count($b['rows']); $r++) $tbl[] = $fmt($b['rows'][$r]['cells']);
            $out[] = implode("\n", $tbl);
        } elseif ($b['kind'] === 'figure' && isset($assets[$b['assetId']])) {
            $info = $assets[$b['assetId']];
            $placed[$b['assetId']] = true;
            $a = $info['asset'];
            $cap = figure_caption_text($a, $info['idx']);
            $out[] = "![{$a['caption']}](Links/{$a['storedFilename']})\n*{$cap}*";
        }
    }

    foreach ($assets as $id => $info) {
        if (isset($placed[$id])) continue;
        $a = $info['asset'];
        $cap = figure_caption_text($a, $info['idx']);
        $out[] = "![{$a['caption']}](Links/{$a['storedFilename']})\n*{$cap}*";
    }

    $esc = fn(string $v): string => str_replace('"', '\\"', $v);
    $fm = [
        '---',
        'rubric: "' . $esc((string)($article['rubric'] ?? '')) . '"',
        'title: "' . $esc((string)($article['title'] ?? '')) . '"',
        'authors: "' . $esc((string)($article['authors'] ?? '')) . '"',
        'status: "' . ($article['status'] ?? 'draft') . '"',
        'language: "' . ($article['language'] ?? 'sk') . '"',
        '---',
    ];
    $hdr = ['# ' . ($article['title'] ?? '')];
    if (!empty($article['subtitle'])) $hdr[] = '*' . $article['subtitle'] . '*';
    if (!empty($article['authors'])) $hdr[] = '**Autori:** ' . $article['authors'];
    if (!empty($article['lead'])) $hdr[] = '**' . $article['lead'] . '**';
    return implode("\n", $fm) . "\n\n" . implode("\n\n", $hdr) . "\n\n" . implode("\n\n", $out) . "\n";
}

function generate_figures_text(array $article): string {
    $lines = [
        'Zoznam príloh a popiskov — ' . ($article['title'] ?? ''),
        'Rubrika: ' . ($article['rubric'] ?? ''),
        'Autori: ' . (($article['authors'] ?? '') ?: '—'),
        str_repeat('=', 64),
        '',
    ];
    $images = $article['images'] ?? [];
    if (!$images) {
        $lines[] = 'Článok neobsahuje žiadne obrazové prílohy.';
        return implode("\n", $lines) . "\n";
    }
    foreach ($images as $i => $a) {
        $num = (int)($a['figureNumber'] ?? ($i + 1));
        $dim = !empty($a['isSvg']) ? 'vektor SVG (bez kompresie)'
            : ((!empty($a['widthPx']) && !empty($a['heightPx'])) ? "{$a['widthPx']} × {$a['heightPx']} px" : 'neznáme rozlíšenie');
        $lines[] = "Obr. {$num} | Links/{$a['storedFilename']} | " . placement_label((string)($a['placement'] ?? 'col1')) . " | {$dim}";
        $lines[] = '  Pôvodný názov: ' . ($a['filename'] ?? '');
        $lines[] = '  Popis: ' . (trim((string)($a['caption'] ?? '')) ?: '— CHÝBA —');
        $lines[] = '  Autor / Kredit: ' . (trim((string)($a['credit'] ?? '')) ?: '— CHÝBA —');
        $lines[] = '';
    }
    return implode("\n", $lines);
}

function generate_article_icml(array $article): string {
    $assets = [];
    foreach (($article['images'] ?? []) as $idx => $m) $assets[$m['id']] = ['asset' => $m, 'idx' => $idx + 1];
    $placed = [];
    $para = function (string $style, string $text, string $charStyle = 'Normal'): string {
        $t = xml_esc($text);
        $s = xml_esc($style);
        return "\t<ParagraphStyleRange AppliedParagraphStyle=\"ParagraphStyle/{$s}\">\n"
            . "\t\t<CharacterStyleRange AppliedCharacterStyle=\"CharacterStyle/{$charStyle}\"><Content>{$t}</Content></CharacterStyleRange>\n"
            . "\t\t<CharacterStyleRange AppliedCharacterStyle=\"CharacterStyle/Normal\"><Br /></CharacterStyleRange>\n"
            . "\t</ParagraphStyleRange>";
    };

    $blocks = [];
    if (!empty($article['rubric'])) $blocks[] = $para('Rubrika', mb_strtoupper((string)$article['rubric'], 'UTF-8'));
    $blocks[] = $para('Nadpis', (string)($article['title'] ?? ''));
    if (!empty($article['subtitle'])) $blocks[] = $para('Podnadpis', (string)$article['subtitle']);
    if (!empty($article['authors'])) $blocks[] = $para('Autori', (string)$article['authors']);
    if (!empty($article['lead'])) $blocks[] = $para('Perex', (string)$article['lead']);

    foreach (parse_html_blocks((string)($article['bodyHtml'] ?? '')) as $b) {
        if ($b['kind'] === 'h2') $blocks[] = $para('Medzinadpis H2', html_to_plain_text($b['html']));
        elseif ($b['kind'] === 'h3') $blocks[] = $para('Medzinadpis H3', html_to_plain_text($b['html']));
        elseif ($b['kind'] === 'p') $blocks[] = $para('Text', html_to_plain_text($b['html']));
        elseif ($b['kind'] === 'blockquote') $blocks[] = $para('Citát', html_to_plain_text($b['html']), 'Italic');
        elseif ($b['kind'] === 'list') {
            foreach ($b['items'] as $i => $item) {
                $prefix = $b['ordered'] ? ($i + 1) . '. ' : '• ';
                $blocks[] = $para('Odrážka', $prefix . html_to_plain_text($item));
            }
        } elseif ($b['kind'] === 'table') {
            foreach ($b['rows'] as $row) {
                $line = implode("\t", array_map(fn($c) => trim(preg_replace('/\s+/u', ' ', html_to_plain_text($c)) ?? ''), $row['cells']));
                $blocks[] = $para('Text', $line, $row['isHeader'] ? 'Bold' : 'Normal');
            }
        } elseif ($b['kind'] === 'figure' && isset($assets[$b['assetId']])) {
            $info = $assets[$b['assetId']];
            $placed[$b['assetId']] = true;
            $a = $info['asset'];
            $blocks[] = $para('Popis obrázka', "[SÚBOR: Links/{$a['storedFilename']}] " . figure_caption_text($a, $info['idx']), 'Italic');
        }
    }
    foreach ($assets as $id => $info) {
        if (isset($placed[$id])) continue;
        $a = $info['asset'];
        $blocks[] = $para('Popis obrázka', "[SÚBOR: Links/{$a['storedFilename']}] " . figure_caption_text($a, $info['idx']), 'Italic');
    }

    $styleDefs = '';
    foreach (['Rubrika', 'Nadpis', 'Podnadpis', 'Autori', 'Perex', 'Medzinadpis H2', 'Medzinadpis H3', 'Text', 'Odrážka', 'Citát', 'Popis obrázka'] as $st) {
        $es = xml_esc($st);
        $styleDefs .= "\t\t<ParagraphStyle Self=\"ParagraphStyle/{$es}\" Name=\"{$es}\" />\n";
    }

    $titleEsc = xml_esc((string)($article['title'] ?? ''));
    return "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n"
        . "<?aid style=\"50\" type=\"snippet\" readerVersion=\"6.0\" featureSet=\"513\" product=\"8.0(370)\" ?>\n"
        . "<Document DOMVersion=\"8.0\" Self=\"d\">\n"
        . "\t<RootCharacterStyleGroup Self=\"rcsg\">\n"
        . "\t\t<CharacterStyle Self=\"CharacterStyle/Normal\" Name=\"Normal\" />\n"
        . "\t\t<CharacterStyle Self=\"CharacterStyle/Bold\" Name=\"Bold\" FontStyle=\"Bold\" />\n"
        . "\t\t<CharacterStyle Self=\"CharacterStyle/Italic\" Name=\"Italic\" FontStyle=\"Italic\" />\n"
        . "\t</RootCharacterStyleGroup>\n"
        . "\t<RootParagraphStyleGroup Self=\"rpsg\">\n{$styleDefs}\t</RootParagraphStyleGroup>\n"
        . "\t<Story Self=\"s1\" AppliedTOCStyle=\"n\" TrackChanges=\"false\" StoryTitle=\"{$titleEsc}\">\n"
        . implode("\n", $blocks) . "\n\t</Story>\n</Document>\n";
}

function generate_article_docx(array $issue, array $article): string {
    $tmp = tempnam(sys_get_temp_dir(), 'art_docx_');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE);

    $pXml = function (string $text, int $size = 20, bool $bold = false, bool $italic = false, string $color = '1C1917', string $font = 'Georgia', string $style = ''): string {
        $pPr = $style !== '' ? "<w:pPr><w:pStyle w:val=\"{$style}\"/></w:pPr>" : '';
        $rPr = "<w:rFonts w:ascii=\"{$font}\" w:hAnsi=\"{$font}\"/><w:sz w:val=\"{$size}\"/><w:color w:val=\"{$color}\"/>"
            . ($bold ? '<w:b/>' : '') . ($italic ? '<w:i/>' : '');
        return "<w:p>{$pPr}<w:r><w:rPr>{$rPr}</w:rPr><w:t xml:space=\"preserve\">" . xml_esc($text) . '</w:t></w:r></w:p>';
    };

    $body = '';
    if (!empty($article['rubric'])) $body .= $pXml(mb_strtoupper((string)$article['rubric'], 'UTF-8'), 17, true, false, '7C2D12', 'Arial');
    $body .= $pXml((string)($article['title'] ?? ''), 36, true, false, '1C1917', 'Georgia', 'Heading1');
    if (!empty($article['subtitle'])) $body .= $pXml((string)$article['subtitle'], 22, false, true, '44403C', 'Georgia');
    if (!empty($article['authors'])) $body .= $pXml((string)$article['authors'], 19, true, false, '292524', 'Arial');
    if (!empty($article['lead'])) $body .= $pXml((string)$article['lead'], 21, true, false, '292524', 'Georgia');

    $assets = [];
    foreach (($article['images'] ?? []) as $idx => $m) $assets[$m['id']] = ['asset' => $m, 'idx' => $idx + 1];
    $placed = [];

    foreach (parse_html_blocks((string)($article['bodyHtml'] ?? '')) as $b) {
        if ($b['kind'] === 'h2') $body .= $pXml(html_to_plain_text($b['html']), 24, true, false, '1C1917', 'Arial', 'Heading2');
        elseif ($b['kind'] === 'h3') $body .= $pXml(html_to_plain_text($b['html']), 21, true, false, '292524', 'Arial', 'Heading3');
        elseif ($b['kind'] === 'p') $body .= $pXml(html_to_plain_text($b['html']), 20, false, false, '1C1917', 'Georgia');
        elseif ($b['kind'] === 'blockquote') $body .= $pXml(html_to_plain_text($b['html']), 20, false, true, '44403C', 'Georgia');
        elseif ($b['kind'] === 'list') {
            foreach ($b['items'] as $i => $item) {
                $prefix = $b['ordered'] ? ($i + 1) . '. ' : '• ';
                $body .= $pXml($prefix . html_to_plain_text($item), 20, false, false, '1C1917', 'Georgia');
            }
        } elseif ($b['kind'] === 'table') {
            $body .= '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="6" w:color="18181B"/><w:bottom w:val="single" w:sz="6" w:color="18181B"/><w:insideH w:val="single" w:sz="2" w:color="D6D3D1"/></w:tblBorders></w:tblPr>';
            foreach ($b['rows'] as $row) {
                $body .= '<w:tr>';
                foreach ($row['cells'] as $c) {
                    $txt = html_to_plain_text($c);
                    $body .= '<w:tc>' . $pXml($txt, 17, $row['isHeader'], false, '1C1917', 'Arial') . '</w:tc>';
                }
                $body .= '</w:tr>';
            }
            $body .= '</w:tbl>';
        } elseif ($b['kind'] === 'figure' && isset($assets[$b['assetId']])) {
            $info = $assets[$b['assetId']];
            $placed[$b['assetId']] = true;
            $a = $info['asset'];
            $label = !empty($a['isSvg']) ? "[VEKTOROVÝ SVG SÚBOR: Links/{$a['storedFilename']} — priložený bez kompresie v ZIP balíku]" : "[OBRÁZOK: Links/{$a['storedFilename']}]";
            $body .= $pXml($label, 17, true, false, '44403C', 'Arial');
            $body .= $pXml(figure_caption_text($a, $info['idx']), 16, false, true, '44403C', 'Arial');
        }
    }
    foreach ($assets as $id => $info) {
        if (isset($placed[$id])) continue;
        $a = $info['asset'];
        $label = !empty($a['isSvg']) ? "[VEKTOROVÝ SVG SÚBOR: Links/{$a['storedFilename']} — priložený bez kompresie v ZIP balíku]" : "[OBRÁZOK: Links/{$a['storedFilename']}]";
        $body .= $pXml($label, 17, true, false, '44403C', 'Arial');
        $body .= $pXml(figure_caption_text($a, $info['idx']), 16, false, true, '44403C', 'Arial');
    }

    // 155 x 227 mm in twips (1 mm ≈ 56.6929 twip)
    $documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
        . $body
        . '<w:sectPr><w:pgSz w:w="8787" w:h="12869"/><w:pgMar w:top="794" w:right="454" w:bottom="794" w:left="680"/></w:sectPr>'
        . '</w:body></w:document>';

    $contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        . '<Default Extension="xml" ContentType="application/xml"/>'
        . '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        . '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        . '</Types>';

    $rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        . '</Relationships>';

    $docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        . '</Relationships>';

    $stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        . '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>'
        . '</w:styles>';

    $zip->addFromString('[Content_Types].xml', $contentTypes);
    $zip->addFromString('_rels/.rels', $rootRels);
    $zip->addFromString('word/_rels/document.xml.rels', $docRels);
    $zip->addFromString('word/styles.xml', $stylesXml);
    $zip->addFromString('word/document.xml', $documentXml);
    $zip->close();
    $bytes = (string)file_get_contents($tmp);
    @unlink($tmp);
    return $bytes;
}

function generate_typst_files(array $issue): array {
    $preset = get_font_preset($issue['fontPresetId'] ?? 'source-serif-4');
    $s = SPRAVODAJ_STANDARD;
    $helper = "#let sss-setup(body) = {\n"
        . "  set page(width: {$s['trimWidthMm']}mm, height: {$s['trimHeightMm']}mm, margin: (inside: {$s['marginInsideMm']}mm, outside: {$s['marginOutsideMm']}mm, top: {$s['marginTopMm']}mm, bottom: {$s['marginBottomMm']}mm))\n"
        . "  set text(font: \"{$preset['bodyTypstName']}\", size: 8.4pt, lang: \"sk\")\n"
        . "  body\n}\n";

    $main = "#import \"spravodaj-sss.typ\": sss-setup\n#show: sss-setup\n\n";
    foreach (($issue['articles'] ?? []) as $art) {
        $title = str_replace('"', '\\"', (string)($art['title'] ?? ''));
        $rubric = str_replace('"', '\\"', (string)($art['rubric'] ?? ''));
        $authors = str_replace('"', '\\"', (string)($art['authors'] ?? ''));
        $main .= "// {$rubric}\n= {$title}\n_{$authors}_\n\n";
        $main .= "#columns(2, gutter: 4mm)[\n" . html_to_plain_text((string)($art['bodyHtml'] ?? '')) . "\n]\n\n#pagebreak()\n";
    }
    return [
        'typst/spravodaj-sss.typ' => $helper,
        'typst/main.typ' => $main,
    ];
}

function generate_single_article_zip(array $issue, array $article): string {
    $tmp = tempnam(sys_get_temp_dir(), 'art_zip_');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE);

    $zip->addFromString('clanok.docx', generate_article_docx($issue, $article));
    $zip->addFromString('clanok.icml', generate_article_icml($article));
    $zip->addFromString('article.md', article_to_markdown($article));
    $zip->addFromString('article.json', (string)json_encode($article, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    $zip->addFromString('popisky.txt', generate_figures_text($article));

    $typst = generate_typst_files(array_merge($issue, ['articles' => [$article]]));
    foreach ($typst as $p => $c) $zip->addFromString($p, $c);

    foreach (($article['images'] ?? []) as $img) {
        $bytes = read_media_bytes((string)$issue['id'], (string)$img['storedFilename']);
        if ($bytes !== null) {
            foreach (["Links/{$img['storedFilename']}", "media/{$img['storedFilename']}"] as $entryName) {
                $zip->addFromString($entryName, $bytes);
                if (!empty($img['isSvg'])) {
                    $zip->setCompressionName($entryName, ZipArchive::CM_STORE);
                }
            }
        }
    }

    $zip->addFromString('README.txt', "Spravodaj SSS — Balík jedného článku pre grafika\nČlánok: {$article['title']}\n\nObsah: clanok.docx, clanok.icml (InDesign), article.md, article.json, popisky.txt, Links/ (originálne fotky + nekomprimované SVG), typst/.\n");
    $zip->close();
    $out = (string)file_get_contents($tmp);
    @unlink($tmp);
    return $out;
}

function generate_open_archive_zip(array $issue): string {
    $tmp = tempnam(sys_get_temp_dir(), 'iss_zip_');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    $zip->addFromString('issue.json', (string)json_encode($issue, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    foreach (generate_typst_files($issue) as $p => $c) $zip->addFromString($p, $c);
    foreach (($issue['articles'] ?? []) as $i => $art) {
        $num = sprintf('%02d', $i + 1);
        $zip->addFromString("articles/{$num}-{$art['id']}.md", article_to_markdown($art));
        foreach (($art['images'] ?? []) as $img) {
            $bytes = read_media_bytes((string)$issue['id'], (string)$img['storedFilename']);
            if ($bytes !== null) {
                $name = "media/{$img['storedFilename']}";
                $zip->addFromString($name, $bytes);
                if (!empty($img['isSvg'])) $zip->setCompressionName($name, ZipArchive::CM_STORE);
            }
        }
    }
    $zip->close();
    $out = (string)file_get_contents($tmp);
    @unlink($tmp);
    return $out;
}

function generate_epub3(array $issue): string {
    $tmp = tempnam(sys_get_temp_dir(), 'epub_');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    $zip->addFromString('mimetype', 'application/epub+zip');
    $zip->setCompressionName('mimetype', ZipArchive::CM_STORE);
    $zip->addFromString('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');

    $manifest = '';
    $spine = '';
    foreach (($issue['articles'] ?? []) as $i => $art) {
        $n = $i + 1;
        $chap = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><html xmlns=\"http://www.w3.org/1999/xhtml\" lang=\"sk\"><head><title>" . xml_esc((string)$art['title']) . "</title></head><body><h1>" . xml_esc((string)$art['title']) . "</h1><p><em>" . xml_esc((string)$art['authors']) . "</em></p>" . ($art['bodyHtml'] ?? '') . "</body></html>";
        $zip->addFromString("OEBPS/chapter-{$n}.xhtml", $chap);
        $manifest .= "<item id=\"c{$n}\" href=\"chapter-{$n}.xhtml\" media-type=\"application/xhtml+xml\"/>";
        $spine .= "<itemref idref=\"c{$n}\"/>";
        foreach (($art['images'] ?? []) as $img) {
            $bytes = read_media_bytes((string)$issue['id'], (string)$img['storedFilename']);
            if ($bytes !== null) {
                $p = "OEBPS/media/{$img['storedFilename']}";
                $zip->addFromString($p, $bytes);
                if (!empty($img['isSvg'])) $zip->setCompressionName($p, ZipArchive::CM_STORE);
                $manifest .= "<item id=\"m{$img['id']}\" href=\"media/{$img['storedFilename']}\" media-type=\"" . xml_esc((string)$img['mimeType']) . "\"/>";
            }
        }
    }
    $opf = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><package xmlns=\"http://www.idpf.org/2007/opf\" version=\"3.0\" unique-identifier=\"uid\"><metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\"><dc:identifier id=\"uid\">urn:uuid:{$issue['id']}</dc:identifier><dc:title>" . xml_esc((string)$issue['title']) . "</dc:title><dc:language>sk</dc:language></metadata><manifest>{$manifest}</manifest><spine>{$spine}</spine></package>";
    $zip->addFromString('OEBPS/content.opf', $opf);
    $zip->close();
    $out = (string)file_get_contents($tmp);
    @unlink($tmp);
    return $out;
}
