import { Promo, Banner, Icon } from './ui/Promo';
import { createRoot } from 'react-dom/client';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './styles.css';
import { App } from './ui/App';
import { Gallery } from './ui/Gallery';
import { Loading } from './ui/Loading';
import { ItemsGallery } from './ui/ItemsGallery';
import { startFitting } from './fit';

const gallery = import.meta.env.DEV && new URLSearchParams(location.search).has('gallery');
startFitting(document.getElementById('root')!);
// dev only: ?loading shows the loading screen frozen at 62% for design checks
const loadingPreview = import.meta.env.DEV && new URLSearchParams(location.search).has('loading');
createRoot(document.getElementById('root')!).render(import.meta.env.DEV && new URLSearchParams(location.search).has('promo') ? <Promo /> : import.meta.env.DEV && new URLSearchParams(location.search).has('banner') ? <Banner /> : import.meta.env.DEV && new URLSearchParams(location.search).has('icon') ? <Icon /> : import.meta.env.DEV && new URLSearchParams(location.search).has('items') ? <ItemsGallery /> : loadingPreview ? <div className="app"><Loading progress={0.62} done={new URLSearchParams(location.search).get('loading') === 'done'} /></div> : gallery ? <Gallery /> : <App />);
