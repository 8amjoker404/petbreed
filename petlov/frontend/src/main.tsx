import {ConfirmationProvider} from './components/ConfirmModal';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AppProviders } from './providers/AppProviders';
import { router } from './routes/router';
import './styles/global.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <ConfirmationProvider><RouterProvider router={router} /></ConfirmationProvider>
    </AppProviders>
  </StrictMode>,
);
