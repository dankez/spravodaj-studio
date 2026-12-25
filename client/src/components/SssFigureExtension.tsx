import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Columns2, Maximize2, RectangleHorizontal, ShieldCheck, X } from 'lucide-react';
import type { ImagePlacement, MediaAsset } from '@spravodaj/shared';

import { api } from '../api.js';

export interface SssFigureStorage {
  issueId: string;
  images: MediaAsset[];
  locked: boolean;
  onUpdatePlacement?: (assetId: string, placement: ImagePlacement) => void;
}

function SssFigureView({ node, updateAttributes, deleteNode, extension }: NodeViewProps) {
  const storage = extension.storage as SssFigureStorage;
  const assetId = String(node.attrs.assetId || '');
  const asset = storage.images.find((m) => m.id === assetId);
  // Primárny zdroj je node.attrs.placement — okamžitá 0 ms vizuálna reakcia na klik
  const placement = (node.attrs.placement || asset?.placement || 'col1') as ImagePlacement;

  if (!asset) {
    return (
      <NodeViewWrapper
        className="my-3 flex items-center justify-between rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        contentEditable={false}
      >
        <span>Obrázok „{assetId}“ sa v galérii článku nenašiel.</span>
        {!storage.locked && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onClick={() => deleteNode()}
            className="rounded p-1 hover:bg-amber-100"
            title="Odstrániť značku"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </NodeViewWrapper>
    );
  }

  const imgUrl = api.mediaUrl(storage.issueId, asset.id, asset.isSvg ? 'raw' : 'web');

  const setPlacement = (next: ImagePlacement) => {
    if (storage.locked) return;
    updateAttributes({ placement: next });
    storage.onUpdatePlacement?.(asset.id, next);
  };

  const widthHint =
    placement === 'col1'
      ? 'max-w-[220px]'
      : placement === 'col2'
        ? 'w-full max-w-[560px]'
        : 'w-full ring-2 ring-sss-600/60';

  const cardBorder =
    placement === 'full-bleed'
      ? 'border-sss-600 bg-sss-50/50'
      : placement === 'col2'
        ? 'border-sky-300 bg-sky-50/30'
        : 'border-stone-300 bg-stone-50';

  const sizeLabel =
    placement === 'col1'
      ? '65,5 mm (1 stĺpec)'
      : placement === 'col2'
        ? '135 mm (celá šírka)'
        : '155×227 mm (celá strana)';

  return (
    <NodeViewWrapper
      className={`my-4 rounded-xl border p-3 shadow-sm select-none transition-colors ${cardBorder}`}
      contentEditable={false}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-stone-800">
          <span>{asset.filename}</span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 border border-stone-200">
            {sizeLabel}
          </span>
          {asset.isSvg && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
              <ShieldCheck className="h-2.5 w-2.5" />
              SVG
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['col1', '1 stĺpec', Columns2, 'Do stĺpca (65,5 mm)'],
              ['col2', 'Celá šírka', RectangleHorizontal, 'Celá šírka strany (135 mm)'],
              ['full-bleed', 'Celá strana max', Maximize2, 'Celá strana maximálne (155×227 mm)'],
            ] as Array<[ImagePlacement, string, typeof Columns2, string]>
          ).map(([val, label, Icon, title]) => (
            <button
              key={val}
              type="button"
              disabled={storage.locked}
              onMouseDown={(e) => {
                // Zabrániť ProseMirror drag/selection zachyteniu kliknutia
                e.stopPropagation();
                e.preventDefault();
              }}
              onClick={(e) => {
                e.stopPropagation();
                setPlacement(val);
              }}
              title={title}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                placement === val
                  ? 'bg-sss-700 text-white shadow-sm'
                  : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              <Icon className="h-3 w-3" />
              {label}
            </button>
          ))}

          {!storage.locked && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              onClick={(e) => {
                e.stopPropagation();
                deleteNode();
              }}
              className="ml-1 rounded p-1 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
              title="Odobrať z textu (obrázok ostane v galérii)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex justify-center">
        <img
          src={imgUrl}
          alt={asset.caption || asset.filename}
          className={`max-h-72 rounded border border-stone-200 bg-white object-contain transition-all ${widthHint}`}
        />
      </div>

      {(asset.caption || asset.credit) && (
        <div className="mt-2 text-center text-[11px] italic text-stone-600">
          {asset.caption} {asset.credit && <span>{asset.credit}</span>}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const SssFigureExtension = Node.create({
  name: 'sssFigure',
  group: 'block',
  atom: true,
  draggable: true,

  addStorage(): SssFigureStorage {
    return {
      issueId: '',
      images: [],
      locked: false,
      onUpdatePlacement: undefined,
    };
  },

  addAttributes() {
    return {
      assetId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-asset-id') || '',
        renderHTML: (attrs) => ({ 'data-asset-id': attrs.assetId }),
      },
      placement: {
        default: 'col1',
        parseHTML: (el) => el.getAttribute('data-placement') || 'col1',
        renderHTML: (attrs) => ({ 'data-placement': attrs.placement }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-asset-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SssFigureView);
  },
});
