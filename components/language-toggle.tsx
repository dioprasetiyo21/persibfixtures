'use client'

import { Languages } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { t, translate, type Locale } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const OPTIONS: { value: Locale; label: string; flag: string }[] = [
  { value: 'en', label: 'English', flag: '🇬🇧' },
  { value: 'id', label: 'Bahasa Indonesia', flag: '🇮🇩' },
]

/** Language selector for the navy header; the flag stays visible on mobile. */
export function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale } = useLanguage()
  const active = OPTIONS.find((option) => option.value === locale) ?? OPTIONS[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              'h-7 gap-1.5 rounded-full px-2 text-xs text-white hover:bg-white/10 hover:text-white',
              className,
            )}
            aria-label={translate(locale, 'language.aria', {
              language: t(locale, `language.${active.value === 'en' ? 'english' : 'indonesian'}`),
            })}
          />
        }
      >
        <Languages aria-hidden className="size-3.5" />
        <span aria-hidden>{active.flag}</span>
        <span className="hidden sm:inline">{t(locale, `language.${active.value === 'en' ? 'english' : 'indonesian'}`)}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuRadioGroup value={locale} onValueChange={(value) => setLocale(value as Locale)}>
          {OPTIONS.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              <span aria-hidden>{option.flag}</span>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
