import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { CropSprite } from './components/crop/CropSprite';
import { ServerStarting } from './components/common/ServerStarting';
import { ApiError } from './lib/api/client';
import './i18n';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // A server that is starting gets about two minutes, any other problem one more try
      retry: (failures, error) => failures < (error instanceof ApiError && error.code === 'TIMEOUT' ? 6 : 1),
    },
    // Without this, actions wait silently while the phone is offline and never reach the driver's saved list
    mutations: { networkMode: 'always' },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CropSprite />
      <ServerStarting />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export default App;
