import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { LabProvider } from './state/LabContext';
import './styles.css';
import './game.css';
import './lab/professional.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LabProvider>
      <App />
    </LabProvider>
  </React.StrictMode>,
);
