import { Navigate } from 'react-router-dom';
import { ROUTES } from '@/src/types/navigation';

/**
 * Google Sign-In automatically provisions new accounts on first login,
 * so /registar redirects cleanly to the main entry page (/entrar).
 */
export function RegisterPage() {
  return <Navigate to={ROUTES.login} replace />;
}
