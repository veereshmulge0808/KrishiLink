import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LorryLoader } from '../components/common/LorryLoader';
import { hasSavedLogin, useAuthStore } from '../stores/authStore';
import { Role } from '../types';

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles: Role[];
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ children, allowedRoles }) => {
  const { isAuthenticated, role, fetchCurrentUser } = useAuthStore();
  const [asked, setAsked] = useState(false);
  // After a reload the server confirms the saved login. The login page is only for people it does not know
  const confirming = !isAuthenticated && !asked && hasSavedLogin();

  useEffect(() => {
    if (!confirming) return;
    let active = true;
    void fetchCurrentUser().then(() => { if (active) setAsked(true); });
    return () => { active = false; };
  }, [confirming, fetchCurrentUser]);

  if (confirming) {
    return <div className="portal grid min-h-screen place-items-center bg-white dark:bg-slate-950"><LorryLoader /></div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth/login" replace />;
  }

  if (!allowedRoles.includes(role)) {
    // Redirect to user's assigned dashboard
    const defaultPaths: Record<Role, string> = {
      buyer: '/buyer',
      farmer: '/farmer',
      driver: '/driver',
      admin: '/admin',
      hub_staff: '/admin/hubs',
    };
    return <Navigate to={defaultPaths[role] || '/buyer'} replace />;
  }

  return <>{children}</>;
};
