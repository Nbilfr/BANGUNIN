"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { MediaCard } from "@/lib/rebahin/types";

const STORAGE_KEY = "bangunin:mylist:v1";
const LEGACY_STORAGE_KEY = "netflixindo:mylist:v1";

interface MyListContextValue {
  items: MediaCard[];
  ready: boolean;
  has: (item: Pick<MediaCard, "id">) => boolean;
  toggle: (item: MediaCard) => void;
  remove: (id: string) => void;
}

const MyListContext = createContext<MyListContextValue | null>(null);

function readStorage(): MediaCard[] {
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) window.localStorage.setItem(STORAGE_KEY, raw);
    }
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MediaCard =>
        Boolean(item) &&
        typeof item === "object" &&
        "id" in item &&
        "slug" in item &&
        "title" in item &&
        "type" in item,
    );
  } catch {
    return [];
  }
}

export function MyListProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<MediaCard[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setItems(readStorage());
      setReady(true);
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setItems(readStorage());
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* storage might be full or disabled */
    }
  }, [items, ready]);

  const has = useCallback(
    (item: Pick<MediaCard, "id">) => items.some((entry) => entry.id === item.id),
    [items],
  );

  const toggle = useCallback((item: MediaCard) => {
    setItems((current) => {
      if (current.some((entry) => entry.id === item.id)) {
        return current.filter((entry) => entry.id !== item.id);
      }
      return [item, ...current];
    });
  }, []);

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const value = useMemo<MyListContextValue>(
    () => ({ items, ready, has, toggle, remove }),
    [items, ready, has, toggle, remove],
  );

  return <MyListContext.Provider value={value}>{children}</MyListContext.Provider>;
}

export function useMyList(): MyListContextValue {
  const ctx = useContext(MyListContext);
  if (!ctx) throw new Error("useMyList harus dipakai di dalam MyListProvider");
  return ctx;
}
