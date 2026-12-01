import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Appearance = 'light' | 'dark';
const storageKey = 'blitzkrieg-sidebar-appearance';

export function useSidebarAppearance() {
  const [appearance, setAppearance] = useState<Appearance>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* Appearance remains usable when browser storage is unavailable. */ }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const selectAppearance = (value: Appearance) => {
    setAppearance(value);
    try { localStorage.setItem(storageKey, value); } catch { /* Keep the session choice. */ }
  };
  return [appearance, selectAppearance] as const;
}

export function SidebarAppearance({ value, onChange }: { value: Appearance; onChange: (value: Appearance) => void }) {
  return <div className="sidebar-appearance" role="group" aria-label="Sidebar appearance">
    <button type="button" aria-label="Light" title="Light" aria-pressed={value === 'light'} onClick={() => onChange('light')}><Sun size={15}/><span>Light</span></button>
    <button type="button" aria-label="Dark" title="Dark" aria-pressed={value === 'dark'} onClick={() => onChange('dark')}><Moon size={15}/><span>Dark</span></button>
  </div>;
}
