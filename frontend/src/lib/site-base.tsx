"use client";

import { createContext, useContext, type ReactNode } from 'react';

const Base = createContext<string | null>(null);

/** Where the pages of this agency start: "" at its own address, "/agency/atlas" on carhub.codes. */
export function SiteBase({ base, children }: { base: string; children: ReactNode }) {
  return <Base.Provider value={base}>{children}</Base.Provider>;
}
export const useSiteBase = (slug: string) => useContext(Base) ?? `/agency/${slug}`;
