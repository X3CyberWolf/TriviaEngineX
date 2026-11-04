import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './responsive.css';
import { isLowResourceDevice } from './utils/devicePreferences';

if (isLowResourceDevice()) document.documentElement.classList.add('lite-device');
createRoot(document.getElementById('root')!).render(<App />);
