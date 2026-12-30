import { useEffect, useState } from 'react';
import { useLab } from './state/LabContext';
import { TopBar } from './components/TopBar';
import { Toast, Modal, IconButton } from './components/ui';
import { Icon } from './components/Icon';
import { Workshop } from './pages/Workshop';
import { ProfessionalLab } from './pages/ProfessionalLab';
import { Studio } from './pages/Studio';
import { Instruments } from './pages/Instruments';
import { RepairWorkshop } from './pages/RepairWorkshop';
import { Academy } from './pages/Academy';
import { Library } from './pages/Library';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';
import { removeComponents } from './sim/subcircuits';

export function App() {
  const { route, circuit, selectedId, selectedIds, selectComponent, updateCircuit, undo, redo, runSimulation, pauseSimulation, paused, navigate, setInstrumentTab, settings } = useLab();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); return; }
      if (event.key === 'Delete' && (selectedId || selectedIds.length)) {
        const ids = new Set(selectedIds.length ? selectedIds : selectedId ? [selectedId] : []);
        updateCircuit((current) => removeComponents(current, ids));
        selectComponent(null); return;
      }
      if (event.key.toLowerCase() === 'r') { event.preventDefault(); runSimulation(); }
      if (event.code === 'Space') { event.preventDefault(); if (paused) runSimulation(); else pauseSimulation(); }
      if (event.key.toLowerCase() === 'm') { navigate('instruments'); setInstrumentTab('multimeter'); }
      if (event.key.toLowerCase() === 'o') { navigate('instruments'); setInstrumentTab('oscilloscope'); }
      if (event.key.toLowerCase() === 'g') { navigate('instruments'); setInstrumentTab('generator'); }
      if (event.key === '?') setShortcutsOpen(true);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [selectedId, selectedIds, updateCircuit, selectComponent, undo, redo, runSimulation, pauseSimulation, paused, navigate, setInstrumentTab]);
  return <div className={`app theme-${settings.theme} ${settings.reducedMotion ? 'reduced-motion' : ''}`}>
    <TopBar />
    <div className="route-content">{route === 'workshop' && <Workshop />}{route === 'lab' && <ProfessionalLab />}{route === 'thermal' && <ProfessionalLab initialTab="thermal" />}{route === 'studio' && <Studio />}{route === 'instruments' && <Instruments />}{route === 'repairs' && <RepairWorkshop />}{route === 'academy' && <Academy />}{route === 'library' && <Library />}{route === 'progress' && <Progress />}{route === 'settings' && <Settings />}</div>
    <button className="keyboard-help" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts (?)"><Icon name="info" size={14} /><span>Shortcuts</span><kbd>?</kbd></button>
    <Toast />
    {shortcutsOpen && <Modal title="Keyboard shortcuts" onClose={() => setShortcutsOpen(false)}><div className="shortcut-list"><div><span>Undo / redo</span><kbd>Ctrl Z</kbd><kbd>Ctrl Shift Z</kbd></div><div><span>Run simulation</span><kbd>R</kbd></div><div><span>Pause / resume</span><kbd>Space</kbd></div><div><span>Delete selected component</span><kbd>Delete</kbd></div><div><span>Multimeter / scope / generator</span><kbd>M</kbd><kbd>O</kbd><kbd>G</kbd></div><div><span>This help</span><kbd>?</kbd></div></div><p className="modal-intro">Shortcuts are disabled while typing in a field. All controls also have visible labels and keyboard-focus states.</p></Modal>}
  </div>;
}
