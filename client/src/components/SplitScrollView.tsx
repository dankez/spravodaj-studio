import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link2, Unlink2 } from 'lucide-react';

const STORAGE_KEY = 'spravodaj_split_sync_v1';

interface Props {
  left: ReactNode;
  right: ReactNode;
  rightHiddenBelowXl?: boolean;
}

function getInitialLinked(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

export function SplitScrollView({ left, right, rightHiddenBelowXl = false }: Props) {
  const [linked, setLinked] = useState<boolean>(getInitialLinked);
  const leftPaneRef = useRef<HTMLDivElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const ignoreSideRef = useRef<'left' | 'right' | null>(null);
  const unlockTimerRef = useRef<number | null>(null);

  const toggleLinked = () => {
    setLinked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!linked) return;
    const leftRoot = leftPaneRef.current;
    const rightRoot = rightPaneRef.current;
    if (!leftRoot || !rightRoot) return;

    let currentLeft: HTMLElement | null = null;
    let currentRight: HTMLElement | null = null;

    const syncScroll = (source: HTMLElement, target: HTMLElement, targetSide: 'left' | 'right') => {
      const srcMax = source.scrollHeight - source.clientHeight;
      const dstMax = target.scrollHeight - target.clientHeight;
      const ratio = srcMax > 0 ? source.scrollTop / srcMax : 0;
      ignoreSideRef.current = targetSide;
      target.scrollTop = Math.max(0, Math.min(dstMax, ratio * Math.max(0, dstMax)));
      if (unlockTimerRef.current !== null) {
        window.clearTimeout(unlockTimerRef.current);
      }
      unlockTimerRef.current = window.setTimeout(() => {
        ignoreSideRef.current = null;
        unlockTimerRef.current = null;
      }, 60);
    };

    const onLeftScroll = () => {
      if (ignoreSideRef.current === 'left' || !currentLeft || !currentRight) return;
      syncScroll(currentLeft, currentRight, 'right');
    };

    const onRightScroll = () => {
      if (ignoreSideRef.current === 'right' || !currentLeft || !currentRight) return;
      syncScroll(currentRight, currentLeft, 'left');
    };

    const attach = () => {
      const nextLeft = leftRoot.querySelector<HTMLElement>('[data-split-scroll="left"]');
      const nextRight = rightRoot.querySelector<HTMLElement>('[data-split-scroll="right"]');
      if (nextLeft !== currentLeft) {
        currentLeft?.removeEventListener('scroll', onLeftScroll);
        currentLeft = nextLeft;
        currentLeft?.addEventListener('scroll', onLeftScroll, { passive: true });
      }
      if (nextRight !== currentRight) {
        currentRight?.removeEventListener('scroll', onRightScroll);
        currentRight = nextRight;
        currentRight?.addEventListener('scroll', onRightScroll, { passive: true });
      }
    };

    attach();

    const observer = new MutationObserver(() => attach());
    observer.observe(leftRoot, { childList: true, subtree: true });
    observer.observe(rightRoot, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      currentLeft?.removeEventListener('scroll', onLeftScroll);
      currentRight?.removeEventListener('scroll', onRightScroll);
      if (unlockTimerRef.current !== null) {
        window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = null;
      }
      ignoreSideRef.current = null;
    };
  }, [linked]);

  return (
    <div className="relative flex min-w-0 flex-1 overflow-hidden">
      <div ref={leftPaneRef} className="flex min-w-0 flex-1 overflow-hidden">
        {left}
      </div>

      {/* Stredový delič s výrazným tlačidlom prepojenia scrollovania */}
      <div
        className={`no-print relative z-30 flex w-px shrink-0 items-center justify-center bg-stone-300 ${
          rightHiddenBelowXl ? 'hidden xl:flex' : 'flex'
        }`}
      >
        <button
          type="button"
          onClick={toggleLinked}
          aria-pressed={linked}
          aria-label={
            linked
              ? 'Scrollovanie je prepojené — kliknutím rozpojiť'
              : 'Scrollovanie je rozpojené — kliknutím prepojiť'
          }
          title={
            linked
              ? 'Reťaz ZAPNUTÁ: spoločné scrollovanie editora a náhľadu (kliknutím rozpojiť)'
              : 'Reťaz VYPNUTÁ: nezávislé scrollovanie strán (kliknutím spojiť)'
          }
          className={`absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sss-700 focus-visible:ring-offset-2 ${
            linked
              ? 'bg-sss-700 text-white shadow-lg ring-2 ring-sss-700/25 hover:bg-sss-800'
              : 'border-2 border-stone-400 bg-white text-stone-700 shadow-md hover:border-stone-600 hover:bg-stone-50'
          }`}
        >
          {linked ? <Link2 className="h-5 w-5" /> : <Unlink2 className="h-5 w-5" />}
        </button>
      </div>

      <div
        ref={rightPaneRef}
        className={`min-w-0 flex-1 overflow-hidden ${
          rightHiddenBelowXl ? 'hidden xl:flex' : 'flex'
        }`}
      >
        {right}
      </div>
    </div>
  );
}
