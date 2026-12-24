import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { CropSprite } from './components/crop/CropSprite';
import './i18n';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
    // Without this, actions wait silently while the phone is offline and never reach the driver's saved list
    mutations: { networkMode: 'always' },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CropSprite />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export default App;
