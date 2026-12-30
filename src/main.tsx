import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { LabProvider } from './state/LabContext';
import './styles.css';
import './game.css';
import './lab/professional.css';
import './lab/rework.css';
import './lab/boards.css';
import './lab/drills.css';
import './lab/thermal.css';
import './lab/microscope.css';
import './lab/cable-tester.css';
import './components/instruments/oscilloscope.css';
import './components/game/diagnosticCases.css';
import './components/game/workspacePanel.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LabProvider>
      <App />
    </LabProvider>
  </React.StrictMode>,
);
