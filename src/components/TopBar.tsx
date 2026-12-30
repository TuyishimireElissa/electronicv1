import { useEffect, useState } from 'react';
import { useLab, type Route } from '../state/LabContext';
import { Icon, type IconName } from './Icon';
import { IconButton, LevelBadge } from './ui';

const nav: { id: Route; label: string; icon: IconName }[] = [
  { id: 'workshop', label: 'Workshop', icon: 'workshop' },
  { id: 'lab', label: 'Virtual lab', icon: 'chip' },
  { id: 'studio', label: 'Circuit studio', icon: 'circuit' },
  { id: 'instruments', label: 'Instruments', icon: 'instrument' },
  { id: 'repairs', label: 'Repair missions', icon: 'repair' },
  { id: 'academy', label: 'Academy', icon: 'academy' },
  { id: 'library', label: 'Library', icon: 'library' },
  { id: 'progress', label: 'Progress', icon: 'progress' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function TopBar({ onShortcuts }: { onShortcuts: () => void }) {
  const { route, navigate, profile, saveCurrentProject, settings, updateSettings } = useLab();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [route]);
  return <header className="topbar" onKeyDown={(event) => { if (event.key === 'Escape') setMenuOpen(false); }}>
    <div className="brand" onClick={() => navigate('workshop')} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.code === 'Space') { event.preventDefault(); navigate('workshop'); } }}>
      <span className="brand-mark"><span className="brand-core" /><i /><i /><i /><i /></span>
      <span className="brand-type"><strong>ELECTRONICS</strong><span>MASTER LAB</span></span>
    </div>
    <nav id="main-navigation" className={`main-nav ${menuOpen ? 'main-nav-open' : ''}`} aria-label="Main navigation">
      {nav.map((item) => <button key={item.id} aria-label={item.label} title={item.label} className={route === item.id || item.id === 'lab' && route === 'thermal' ? 'active' : ''} onClick={() => { navigate(item.id); setMenuOpen(false); }}><Icon name={item.icon} size={16} /><span>{item.label}</span></button>)}
    </nav>
    <div className="topbar-actions">
      <button className="shortcuts-button" onClick={onShortcuts} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts (press ?)"><Icon name="keyboard" size={15} /><span>Shortcuts</span><kbd>?</kbd></button>
      <LevelBadge xp={profile.xp} />
      <IconButton icon={settings.theme === 'graphite' ? 'sun' : 'moon'} label="Toggle color theme" onClick={() => updateSettings({ theme: settings.theme === 'graphite' ? 'contrast' : 'graphite' })} />
      <IconButton icon="menu" label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="main-navigation" className="mobile-menu-button" onClick={() => setMenuOpen((open) => !open)} />
      <button className="profile-button" onClick={() => navigate('progress')} title="Open progress dashboard"><span className="profile-avatar">{profile.name.slice(0, 1).toUpperCase()}</span><span className="profile-name">{profile.name}</span></button>
      <button className="save-top" onClick={() => void saveCurrentProject()}><Icon name="save" size={15} /><span>Save</span></button>
    </div>
  </header>;
}
