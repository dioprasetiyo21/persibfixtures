'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react'
import {
  LOCALE_STORAGE_KEY,
  applyLocaleToDocument,
  readStoredLocale,
  toggleLocale,
  writeStoredLocale,
} from '@/lib/i18n'
import { en, id, su, type Locale } from '@/lib/i18n/dictionaries'

interface LanguageContextValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  toggleLocale: () => void
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

// `useLayoutEffect` warns during SSR, so fall back to `useEffect` on the server.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Server render and the first client render are always English. The stored
  // preference is applied in a layout effect, before the browser paints.
  const [locale, setLocaleState] = useState<Locale>('en')

  useIsomorphicLayoutEffect(() => {
    const stored = readStoredLocale()
    setLocaleState(stored)
    applyLocaleToDocument(stored)
  }, [])

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    writeStoredLocale(next)
    applyLocaleToDocument(next)
  }, [])

  const toggle = useCallback(() => {
    setLocale(toggleLocale(locale))
  }, [locale, setLocale])

  const value = useMemo(
    () => ({ locale, setLocale, toggleLocale: toggle }),
    [locale, setLocale, toggle],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useLanguage must be used within a LanguageProvider')
  return context
}

/**
 * Blocking script that restores the saved language before the first paint.
 * It mirrors LanguageProvider's hydration-safe state, while the React tree
 * itself always starts from the same English markup the server produced.
 */
const TITLES = JSON.stringify({
  en: en.meta.documentTitle,
  id: id.meta.documentTitle,
  su: su.meta.documentTitle,
})

export const languageInitScript = `(function(){try{var k='${LOCALE_STORAGE_KEY}';var s=localStorage.getItem(k);var n=(typeof s==='string')?s.trim().toLowerCase():'';var l=(n==='id'||n==='su')?n:'en';var r=document.documentElement;var t=${TITLES};r.lang=l;r.dataset.lang=l;document.title=t[l];}catch(e){}})();`
