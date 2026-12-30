import { useState } from 'react';
import { useLab } from '../state/LabContext';
import { Icon } from './Icon';
import { Button } from './ui';

export const ONBOARDING_STORAGE_KEY = 'eml:onboarded';

function initiallyVisible(): boolean {
  try { return localStorage.getItem(ONBOARDING_STORAGE_KEY) !== 'true'; }
  catch { return true; }
}

/** A non-blocking first-run guide; dismissal is local and reversible in Settings. */
export function Onboarding() {
  const { navigate } = useLab();
  const [visible, setVisible] = useState(initiallyVisible);
  if (!visible) return null;
  const dismiss = () => {
    try { localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true'); } catch { /* storage may be unavailable */ }
    setVisible(false);
  };
  const go = (route: 'studio' | 'academy') => { dismiss(); navigate(route); };
  return <section className="onboarding-card" aria-label="Welcome to Electronics Master Lab" data-onboarding>
    <div className="onboarding-intro"><span className="onboarding-mark"><Icon name="workshop" size={23} /></span><div><span className="eyebrow">WELCOME TO YOUR LOCAL LAB</span><h2>Build it. Measure it. Understand it.</h2><p>No account or cloud service is needed. Start with a working bench or follow a guided measurement pathway. Use Settings → Full-lab backup to protect your work, and try the Academy’s Practical assessment after exploring a lesson.</p></div></div>
    <div className="onboarding-steps"><span><b>01</b> Explore the schematic</span><span><b>02</b> Run a solver-backed measurement</span><span><b>03</b> Diagnose and verify a repair</span></div>
    <div className="onboarding-actions"><Button variant="primary" icon="circuit" onClick={() => go('studio')}>Explore circuit studio</Button><Button variant="subtle" icon="academy" onClick={() => go('academy')}>Start guided lab</Button><Button variant="ghost" onClick={dismiss}>Maybe later</Button></div>
  </section>;
}
