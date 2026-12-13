import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {SilphStartupIntro} from './components/SilphStartupIntro';
import CampaignEntry from './components/CampaignEntry.tsx';
import {canReloadForUpdate} from './services/googleAuth';
import './index.css';

// The campaign application is the only frontend entry point.
registerSW({
  immediate: true,
  onNeedReload() {
    // The new worker is already active. A signed-in tab can wait for its next navigation.
    if (canReloadForUpdate()) window.location.reload();
  },
});
createRoot(document.getElementById('root')!).render(<><CampaignEntry /><SilphStartupIntro /></>);
