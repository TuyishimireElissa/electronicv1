import { useRef, useState, type ChangeEvent } from 'react';
import { useLab } from '../state/LabContext';
import { Icon } from '../components/Icon';
import { ONBOARDING_STORAGE_KEY } from '../components/Onboarding';
import { Button, Field, Toggle } from '../components/ui';
import { FULL_BACKUP_VERSION, parseFullLabBackup, type FullLabBackup } from '../state/backup';
import { APP_VERSION } from '../version';

interface PendingRestore { text: string; filename: string; backup: FullLabBackup }

export function Settings() {
  const { settings, updateSettings, profile, updateProfile, resetLab, navigate, exportFullBackup, restoreBackup } = useLab();
  const [resetConfirm, setResetConfirm] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const chooseBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRestoreError('');
    try {
      const text = await file.text();
      const backup = parseFullLabBackup(text);
      setPendingRestore({ text, filename: file.name, backup });
    } catch (error) {
      setPendingRestore(null);
      setRestoreError(error instanceof Error ? error.message : 'The backup could not be read.');
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    setRestoreError('');
    try {
      await restoreBackup(pendingRestore.text);
      setPendingRestore(null);
    } catch (error) {
      setRestoreError(error instanceof Error ? error.message : 'The backup could not be restored.');
    } finally {
      setRestoring(false);
    }
  };

  return <main className="page settings-page">
    <div className="page-heading compact-heading"><div><span className="eyebrow">LAB SETTINGS</span><h1>Make the workstation yours.</h1><p>Preferences and local data stay on this device. No account or API key is required.</p></div><span className="badge badge-neutral">VERSION {APP_VERSION}</span></div>
    <div className="settings-grid">
      <section className="settings-card"><div className="settings-card-title"><Icon name="cursor" size={19} /><div><h2>Workspace</h2><p>Canvas and simulation behavior</p></div></div><Toggle label="Show canvas grid" description="Display the schematic background grid" checked={settings.grid} onChange={(grid) => updateSettings({ grid })} /><Toggle label="Snap component movement" description="Align movement to a 10 unit grid" checked={settings.snap} onChange={(snap) => updateSettings({ snap })} /><Toggle label="Reduced motion" description="Minimize non-essential transitions" checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} /><Field label="Transient maximum step (s)"><input type="number" min="0.0000001" max="0.001" step="0.000001" value={settings.simulationStep} onChange={(event) => updateSettings({ simulationStep: Number(event.target.value) })} /></Field><Button size="small" variant="ghost" icon="workshop" onClick={() => { try { localStorage.removeItem(ONBOARDING_STORAGE_KEY); } catch { /* storage may be unavailable */ } navigate('workshop'); }}>Show welcome guide</Button></section>
      <section className="settings-card"><div className="settings-card-title"><Icon name="sun" size={19} /><div><h2>Appearance & sound</h2><p>Accessible contrast and optional feedback</p></div></div><Toggle label="High contrast theme" description="Increase label and control contrast" checked={settings.theme === 'contrast'} onChange={(contrast) => updateSettings({ theme: contrast ? 'contrast' : 'graphite' })} /><Toggle label="Optional continuity sound" description="A short audible cue when continuity is detected" checked={settings.sound} onChange={(sound) => updateSettings({ sound })} /><div className="settings-note"><Icon name="info" size={15} /><span>The simulator does not require sound, a microphone, camera, or network service.</span></div></section>
      <section className="settings-card"><div className="settings-card-title"><Icon name="mouse" size={19} /><div><h2>Learner profile</h2><p>Local XP and achievement identity</p></div></div><Field label="Display name"><input value={profile.name} onChange={(event) => updateProfile({ name: event.target.value })} /></Field><p className="muted">{profile.xp} XP · {profile.achievements.length} achievements</p></section>
      <section className="settings-card backup-card"><div className="settings-card-title"><Icon name="save" size={19} /><div><h2>Full-lab backup</h2><p>Projects, current schematic, profile, settings, and progress</p></div></div><p>Export a versioned JSON file before moving browsers, clearing site data, or installing an update. Restoring replaces the local lab after validation and confirmation.</p><div className="heading-actions"><Button variant="subtle" icon="download" onClick={() => void exportFullBackup()}>Export full backup</Button><Button variant="ghost" icon="upload" onClick={() => fileInput.current?.click()}>Choose backup to restore</Button></div><input ref={fileInput} className="visually-hidden" type="file" accept=".json,application/json" aria-label="Full-lab backup file" onChange={(event) => void chooseBackup(event)} /><p className="muted">Backup schema {FULL_BACKUP_VERSION} · app {APP_VERSION}</p>{restoreError && <p className="form-error" role="alert">{restoreError}</p>}{pendingRestore && <div className="confirm-reset backup-confirm"><div><strong>Restore {pendingRestore.filename}?</strong><p>{pendingRestore.backup.state.projects.length} saved projects · backup app {pendingRestore.backup.appVersion} · schema {pendingRestore.backup.version}</p></div><Button variant="danger" disabled={restoring} onClick={() => void confirmRestore()}>{restoring ? 'Restoring…' : 'Replace local lab'}</Button><Button variant="ghost" disabled={restoring} onClick={() => setPendingRestore(null)}>Cancel</Button></div>}</section>
      <section className="settings-card danger-zone"><div className="settings-card-title"><Icon name="warning" size={19} /><div><h2>Reset local lab</h2><p>Remove saved projects and learning progress</p></div></div><p>This cannot be undone. Export a full backup or important projects before resetting.</p>{resetConfirm ? <div className="confirm-reset"><Button variant="danger" onClick={() => { setResetConfirm(false); void resetLab(); }}>Yes, reset everything</Button><Button variant="ghost" onClick={() => setResetConfirm(false)}>Cancel</Button></div> : <Button variant="subtle" onClick={() => setResetConfirm(true)}>Reset local data</Button>}</section>
    </div>
  </main>;
}
