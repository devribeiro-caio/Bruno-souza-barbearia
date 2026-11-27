/**
 * Estado global do app: dados-mestre da barbearia + sessao do profissional.
 * Tudo que as telas precisam vem de useApp().
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from './api';
import { addDays, today } from './format';

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(null);
  const [server, setServerState] = useState(api.getBase());
  const [user, setUser] = useState(null);
  const [salon, setSalon] = useState({ name: "BRUNO SOUZA BARBEARIA", tagline: 'Barbearia' });
  const [booking, setBooking] = useState({ minAdvanceMin: 30, maxDaysAhead: 45, cancelCutoffHours: 3, autoConfirm: true });
  const [hours, setHours] = useState([]);
  const [staff, setStaff] = useState([]);
  const [services, setServices] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const applyBootstrap = useCallback((data) => {
    if (!data) return;
    if (data.salon) setSalon(data.salon);
    if (data.booking) setBooking(data.booking);
    if (Array.isArray(data.business_hours)) setHours(data.business_hours);
    if (Array.isArray(data.staff)) setStaff(data.staff);
    if (Array.isArray(data.services)) setServices(data.services);
  }, []);

  const refresh = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setRefreshing(true);
      try {
        const data = await api.bootstrap();
        applyBootstrap(data);
        setBootError(null);
        return data;
      } catch (e) {
        setBootError(e.offline ? 'offline' : e.message);
        throw e;
      } finally {
        setRefreshing(false);
      }
    },
    [applyBootstrap],
  );

  const boot = useCallback(async () => {
    const session = await api.loadRuntime ? await api.loadRuntime() : api.getSession();
    if (session.base) setServerState(session.base);
    try {
      const data = await api.bootstrap();
      applyBootstrap(data);
      if (session.token) {
        try {
          const me = await api.me();
          setUser(me || session.user || null);
        } catch (_) {
          setUser(null);
        }
      } else if (session.user) {
        setUser(session.user);
      }
    } catch (e) {
      setBootError(e.offline ? 'offline' : e.message);
      if (session.user) setUser(session.user);
    } finally {
      setReady(true);
    }
  }, [applyBootstrap]);

  useEffect(() => {
    boot();
  }, [boot]);

  const signIn = useCallback(
    async (email, password) => {
      const u = await api.login(email, password);
      setUser(u);
      await refresh();
      return u;
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const changeServer = useCallback(
    async (value) => {
      const clean = await api.setBase(value);
      setServerState(clean);
      setBootError(null);
      await refresh();
      return clean;
    },
    [refresh],
  );

  /** Categoria -> slug/nome/cor, derivada do catalogo. */
  const categories = useMemo(() => {
    const map = new Map();
    for (const s of services) {
      const c = s.category || {};
      const slug = s.category_slug || c.slug || 'outros';
      if (!map.has(slug)) map.set(slug, { slug, name: c.name || slug, color: c.color || '#C8963E', is_chemical: false, items: [] });
      const cat = map.get(slug);
      cat.items.push(s);
      if (s.is_chemical) cat.is_chemical = true;
    }
    return [...map.values()];
  }, [services]);

  const serviceById = useMemo(() => new Map(services.map((s) => [Number(s.id), s])), [services]);

  /** Dia seguinte/seguinte respeitando o limite de agendamento. */
  const agendaRange = useCallback(
    (from) => ({ from, to: addDays(from, Math.min(6, Math.max(0, (booking.maxDaysAhead || 45) - 1))) }),
    [booking.maxDaysAhead],
  );

  const value = useMemo(
    () => ({
      ready,
      bootError,
      server,
      user,
      salon,
      booking,
      hours,
      staff,
      services,
      categories,
      serviceById,
      refreshing,
      refresh,
      signIn,
      signOut,
      changeServer,
      agendaRange,
      today,
    }),
    [ready, bootError, server, user, salon, booking, hours, staff, services, categories, serviceById, refreshing, refresh, signIn, signOut, changeServer, agendaRange],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp precisa estar dentro de <AppProvider>');
  return ctx;
}



