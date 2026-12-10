import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {SilphStartupIntro} from './components/SilphStartupIntro';
import CampaignApp from './components/CampaignPreview.tsx';
import './index.css';

// The campaign application is the only frontend entry point.
registerSW({immediate: true});
createRoot(document.getElementById('root')!).render(<><CampaignApp /><SilphStartupIntro /></>);
