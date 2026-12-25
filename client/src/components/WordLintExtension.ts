import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { LintFinding } from '../api.js';

export const wordLintPluginKey = new PluginKey<{
  findings: LintFinding[];
  enabled: boolean;
  decorations: DecorationSet;
}>('wordLint');

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDecorations(doc: PmNode, findings: LintFinding[], enabled: boolean): DecorationSet {
  if (!enabled || findings.length === 0) {
    return DecorationSet.empty;
  }

  const decorations: Decoration[] = [];
  const spellingMap = new Map<string, LintFinding>();
  let checkQuotes = false;
  let checkDoubleSpaces = false;
  let checkSpaceBeforePunct = false;
  const rangeFindings: LintFinding[] = [];

  for (const f of findings) {
    if (f.type === 'spelling') {
      spellingMap.set(f.word, f);
    } else if (f.word === '"') {
      checkQuotes = true;
    } else if (f.word === '  ') {
      checkDoubleSpaces = true;
    } else if (f.word === ' ,') {
      checkSpaceBeforePunct = true;
    } else if (/^\d{1,4}\s*-\s*\d{1,4}$/.test(f.word)) {
      rangeFindings.push(f);
    }
  }

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const text = node.text;

    // 1. Pravopisné chyby (červená vlnovka)
    if (spellingMap.size > 0) {
      const wordRegex = /\p{L}+/gu;
      let m: RegExpExecArray | null;
      while ((m = wordRegex.exec(text)) !== null) {
        const w = m[0];
        const finding = spellingMap.get(w);
        if (!finding) continue;
        const from = pos + m.index;
        const to = from + w.length;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'sss-lint-spelling',
            'data-lint-type': 'spelling',
            'data-lint-word': w,
            'data-lint-from': String(from),
            'data-lint-to': String(to),
            title: finding.message,
          }),
        );
      }
    }

    // 2. Typografické chyby (modrá vlnovka)
    if (checkQuotes) {
      const qRegex = /"/g;
      let m: RegExpExecArray | null;
      while ((m = qRegex.exec(text)) !== null) {
        const from = pos + m.index;
        const to = from + 1;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'sss-lint-typography',
            'data-lint-type': 'typography',
            'data-lint-word': '"',
            'data-lint-from': String(from),
            'data-lint-to': String(to),
            title: 'Rovná úvodzovka — použite slovenské „…“.',
          }),
        );
      }
    }

    if (checkDoubleSpaces) {
      const spRegex = / {2,}/g;
      let m: RegExpExecArray | null;
      while ((m = spRegex.exec(text)) !== null) {
        const from = pos + m.index;
        const to = from + m[0].length;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'sss-lint-typography',
            'data-lint-type': 'typography',
            'data-lint-word': '  ',
            'data-lint-from': String(from),
            'data-lint-to': String(to),
            title: 'Zdvojená medzera — kliknite pre opravu na jednu.',
          }),
        );
      }
    }

    if (checkSpaceBeforePunct) {
      const pRegex = / [,.!?;:]/g;
      let m: RegExpExecArray | null;
      while ((m = pRegex.exec(text)) !== null) {
        const from = pos + m.index;
        const to = from + 1;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'sss-lint-typography',
            'data-lint-type': 'typography',
            'data-lint-word': ' ,',
            'data-lint-from': String(from),
            'data-lint-to': String(to),
            title: 'Medzera pred interpunkciou.',
          }),
        );
      }
    }

    for (const rf of rangeFindings) {
      const rRegex = new RegExp(`\\b${escapeRegex(rf.word)}\\b`, 'g');
      let m: RegExpExecArray | null;
      while ((m = rRegex.exec(text)) !== null) {
        const from = pos + m.index;
        const to = from + m[0].length;
        decorations.push(
          Decoration.inline(from, to, {
            class: 'sss-lint-typography',
            'data-lint-type': 'typography',
            'data-lint-word': rf.word,
            'data-lint-from': String(from),
            'data-lint-to': String(to),
            title: rf.message,
          }),
        );
      }
    }
  });

  return DecorationSet.create(doc, decorations);
}

export const WordLintExtension = Extension.create({
  name: 'wordLint',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: wordLintPluginKey,
        state: {
          init: (_, state) => ({
            findings: [] as LintFinding[],
            enabled: true,
            decorations: buildDecorations(state.doc, [], true),
          }),
          apply: (tr, prev) => {
            const meta = tr.getMeta(wordLintPluginKey) as
              | { findings?: LintFinding[]; enabled?: boolean }
              | undefined;
            if (meta) {
              const findings = meta.findings ?? prev.findings;
              const enabled = meta.enabled ?? prev.enabled;
              return {
                findings,
                enabled,
                decorations: buildDecorations(tr.doc, findings, enabled),
              };
            }
            if (tr.docChanged) {
              return {
                ...prev,
                decorations: prev.decorations.map(tr.mapping, tr.doc),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return wordLintPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
