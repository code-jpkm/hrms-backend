import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, post, setToken, getToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [employee, setEmployee] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  async function loadMe() {
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      setEmployee(data.employee);
    } catch (error) {
      setToken(null);
      setUser(null);
      setEmployee(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (getToken()) loadMe();
  }, []);

  async function login(email, password) {
    const data = await post('/auth/login', { email, password });
    setToken(data.token);
    setUser(data.user);
    await loadMe();
  }

  function logout() {
    setToken(null);
    setUser(null);
    setEmployee(null);
  }

  return <AuthContext.Provider value={{ user, employee, loading, login, logout, reload: loadMe }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
