import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { getInitialTheme, toggleTheme, type ThemeMode } from '../theme.js';

export function ThemeToggleButton() {
  const [mode, setMode] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setMode(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const isDark = mode === 'dark';

  return (
    <button
      type="button"
      onClick={() => setMode(toggleTheme())}
      aria-pressed={isDark}
      aria-label={isDark ? 'Prepnúť na svetlú tému' : 'Prepnúť na tmavú tému'}
      title={isDark ? 'Prepnúť na svetlú tému (Daylight Editorial)' : 'Prepnúť na tmavú tému (Dark Editorial)'}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-700 transition hover:bg-stone-100"
    >
      {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
    </button>
  );
}
