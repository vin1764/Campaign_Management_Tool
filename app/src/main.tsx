import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { deleteUpload } from './state/datasetDb';

// last line of defence: if the app itself cannot compute this data, offer to drop the uploaded file and reload
const hardReset = async () => { await deleteUpload().catch(() => {}); location.hash = '/overview'; location.reload(); };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="app" onReset={hardReset} resetLabel="Reset to original (remove the uploaded file)">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
