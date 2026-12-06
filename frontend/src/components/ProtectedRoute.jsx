import { Navigate } from 'react-router-dom';
import { getUser } from '../api/client';

const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const user = getUser();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    // Redirect based on user role
    if (user.role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (user.role === 'executive') return <Navigate to="/executive/dashboard" replace />;
    return <Navigate to={user.role === 'customer' ? '/dashboard' : '/login'} replace />;
  }

  return children;
};

export default ProtectedRoute;
