import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";

export interface CompareItem {
  runId: number;
  address: string;
  lastProjectType?: string | null;
  label?: string | null;
  addedAt: Date;
}

export interface CompareHistoryEntry {
  id: number;
  runIds: number[];
  addresses: string[];
  projectTypes?: (string | null)[];
  createdAt: string;
}

interface CompareContextType {
  compareItems: CompareItem[];
  addToCompare: (item: Omit<CompareItem, 'addedAt'>) => boolean;
  removeFromCompare: (runId: number) => void;
  clearCompare: () => void;
  isInCompare: (runId: number) => boolean;
  canAddMore: boolean;
  updateItemProjectType: (runId: number, projectType: string | null) => void;
  saveToHistory: () => Promise<void>;
  compareHistory: CompareHistoryEntry[];
  loadCompareHistory: () => Promise<void>;
  deleteHistoryEntry: (id: number) => Promise<void>;
  clearHistory: () => Promise<void>;
  loadFromHistory: (entry: CompareHistoryEntry) => void;
  syncWithExistingRuns: () => Promise<void>;
}

const MAX_COMPARE_ITEMS = 3;
const STORAGE_KEY_PREFIX = 'chicago-screener-compare:';

function storageKeyFor(email: string): string {
  return `${STORAGE_KEY_PREFIX}${email.toLowerCase()}`;
}

function readStoredItems(email: string | null): CompareItem[] {
  if (!email) return [];
  try {
    const stored = localStorage.getItem(storageKeyFor(email));
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any) => ({
      ...item,
      addedAt: new Date(item.addedAt),
    }));
  } catch (e) {
    console.error('Failed to load compare items from localStorage:', e);
    return [];
  }
}

const CompareContext = createContext<CompareContextType | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth();
  const userEmail = user?.email?.toLowerCase() ?? null;

  const [compareItems, setCompareItems] = useState<CompareItem[]>(() => readStoredItems(userEmail));
  const [compareHistory, setCompareHistory] = useState<CompareHistoryEntry[]>([]);
  // Track which account the current compareItems belong to so switching users
  // never writes the previous user's basket into the new user's storage key.
  const loadedEmailRef = useRef<string | null>(userEmail);

  const authFetch = useCallback((url: string, init: RequestInit = {}) => {
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    };
    const activeToken = token ?? (() => {
      try { return localStorage.getItem("kyp_auth_token"); } catch { return null; }
    })();
    if (activeToken) {
      headers["Authorization"] = `Bearer ${activeToken}`;
    }
    return fetch(url, { ...init, headers, credentials: "include" });
  }, [token]);

  useEffect(() => {
    if (!userEmail || loadedEmailRef.current !== userEmail) return;
    try {
      localStorage.setItem(storageKeyFor(userEmail), JSON.stringify(compareItems));
    } catch (e) {
      console.error('Failed to save compare items to localStorage:', e);
    }
  }, [compareItems, userEmail]);

  const validateItems = useCallback(async (items: CompareItem[], expectedEmail: string | null) => {
    if (!expectedEmail || items.length === 0) return;
    try {
      const runIds = items.map(item => item.runId);
      const response = await authFetch('/api/runs/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runIds }),
      });
      if (!response.ok || loadedEmailRef.current !== expectedEmail) return;
      const { existingIds } = await response.json() as { existingIds: number[] };
      const allowed = new Set(existingIds);
      setCompareItems(prev => {
        if (loadedEmailRef.current !== expectedEmail) return prev;
        const validItems = prev.filter(item => allowed.has(item.runId));
        return validItems.length === prev.length ? prev : validItems;
      });
    } catch (e) {
      console.error('Failed to validate compare items:', e);
    }
  }, [authFetch]);

  const syncWithExistingRuns = useCallback(async () => {
    await validateItems(compareItems, userEmail);
  }, [compareItems, userEmail, validateItems]);

  const loadCompareHistory = useCallback(async () => {
    if (!userEmail) {
      setCompareHistory([]);
      return;
    }
    const targetEmail = userEmail;
    try {
      const response = await authFetch('/api/compare-history');
      if (response.ok && loadedEmailRef.current === targetEmail) {
        const history = await response.json();
        setCompareHistory(history);
      }
    } catch (e) {
      console.error('Failed to load compare history:', e);
    }
  }, [authFetch, userEmail]);

  // Reset and reload compare state whenever the signed-in user changes
  useEffect(() => {
    loadedEmailRef.current = userEmail;
    const nextItems = readStoredItems(userEmail);
    setCompareItems(nextItems);
    setCompareHistory([]);

    if (!userEmail) return;
    void validateItems(nextItems, userEmail);
    void loadCompareHistory();
  }, [userEmail, validateItems, loadCompareHistory]);

  const saveToHistory = useCallback(async () => {
    if (!userEmail || compareItems.length < 2) return;

    try {
      const runIds = compareItems.map(item => item.runId);
      const addresses = compareItems.map(item => item.address);
      const projectTypes = compareItems.map(item => item.lastProjectType || null);
      const res = await authFetch('/api/compare-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runIds, addresses, projectTypes }),
      });
      if (res.ok) {
        await loadCompareHistory();
      }
    } catch (e) {
      console.error('Failed to save compare history:', e);
    }
  }, [userEmail, compareItems, authFetch, loadCompareHistory]);

  const deleteHistoryEntry = useCallback(async (id: number) => {
    if (!userEmail) return;
    try {
      const res = await authFetch(`/api/compare-history/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setCompareHistory(prev => prev.filter(entry => entry.id !== id));
      }
    } catch (e) {
      console.error('Failed to delete history entry:', e);
    }
  }, [userEmail, authFetch]);

  const clearHistory = useCallback(async () => {
    if (!userEmail) return;
    try {
      const res = await authFetch('/api/compare-history', { method: 'DELETE' });
      if (res.ok) {
        setCompareHistory([]);
      }
    } catch (e) {
      console.error('Failed to clear compare history:', e);
    }
  }, [userEmail, authFetch]);

  const loadFromHistory = useCallback((entry: CompareHistoryEntry) => {
    const items: CompareItem[] = entry.runIds.map((runId, index) => ({
      runId,
      address: entry.addresses[index] || '',
      lastProjectType: entry.projectTypes?.[index] || null,
      addedAt: new Date(),
    }));
    setCompareItems(items);
    void validateItems(items, userEmail);
  }, [userEmail, validateItems]);

  const addToCompare = (item: Omit<CompareItem, 'addedAt'>): boolean => {
    if (compareItems.length >= MAX_COMPARE_ITEMS) {
      return false;
    }
    if (compareItems.some(i => i.runId === item.runId)) {
      return false;
    }
    setCompareItems(prev => [...prev, { ...item, addedAt: new Date() }]);
    return true;
  };

  const removeFromCompare = (runId: number) => {
    setCompareItems(prev => prev.filter(item => item.runId !== runId));
  };

  const clearCompare = () => {
    setCompareItems([]);
  };

  const isInCompare = (runId: number): boolean => {
    return compareItems.some(item => item.runId === runId);
  };

  const updateItemProjectType = useCallback((runId: number, projectType: string | null) => {
    setCompareItems(prev => prev.map(item =>
      item.runId === runId ? { ...item, lastProjectType: projectType } : item
    ));
  }, []);

  const canAddMore = compareItems.length < MAX_COMPARE_ITEMS;

  return (
    <CompareContext.Provider value={{
      compareItems,
      addToCompare,
      removeFromCompare,
      clearCompare,
      isInCompare,
      canAddMore,
      updateItemProjectType,
      saveToHistory,
      compareHistory,
      loadCompareHistory,
      deleteHistoryEntry,
      clearHistory,
      loadFromHistory,
      syncWithExistingRuns,
    }}>
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  const context = useContext(CompareContext);
  if (!context) {
    throw new Error('useCompare must be used within a CompareProvider');
  }
  return context;
}
