import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import CampaignPreview from './components/CampaignPreview.tsx';
import './index.css';

// The preview is a separate entry gate, not a way to mount unconverted legacy views.
const scopedPreview = import.meta.env.VITE_CAM_SCOPED_PREVIEW === '1' &&
  ['localhost','127.0.0.1','::1'].includes(window.location.hostname);
if (!scopedPreview) registerSW({immediate: true});
createRoot(document.getElementById('root')!).render(scopedPreview ? <CampaignPreview /> : <App />);
