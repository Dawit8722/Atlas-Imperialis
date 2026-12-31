import {createRoot} from 'react-dom/client';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/lora/latin-500.css';
import '@fontsource/lora/latin-700.css';
import '@fontsource/lora/latin-500-italic.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import App from './App.tsx';
import './index.css';
import { MotionConfig } from 'motion/react';
import { loadUxPreferences } from './utils/uxPreferences';

// Apply potato mode before first paint (no flash of blurred UI). MotionConfig
// also disables JS-driven motion animations, which CSS alone cannot stop.
let bootLegacy = false;
try {
  bootLegacy = loadUxPreferences().perfProfile === 'legacy';
  document.documentElement.dataset.perf = bootLegacy ? 'legacy' : 'full';
} catch { /* default to full effects */ }

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion={bootLegacy ? 'always' : 'user'}>
    <App />
  </MotionConfig>
);
