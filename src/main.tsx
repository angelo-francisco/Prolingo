import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Recover once if a lazy chunk hash expires right after a new production deploy
window.addEventListener('vite:preloadError', () => {
  const key = 'prolingo_chunk_reload_at';
  const last = Number(sessionStorage.getItem(key) || '0');
  if (Date.now() - last > 10_000) {
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(<App />);
