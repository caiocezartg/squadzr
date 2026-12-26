'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { CloseIcon, MenuIcon } from '@/components/icons/sign-icons'
import { useTranslations } from 'next-intl'
import { LanguageToggle } from '@/components/layout/language-toggle'
import { cn } from '@/lib/utils'
import { LandingNavAuth } from './landing-nav-auth'
import { LandingNavLinks } from './landing-nav-links'

/**
 * One set of elements for every width (CSS lays them out), so the server HTML never differs. An
 * IntersectionObserver on an 8px sentinel styles the stuck header without a scroll listener.
 */
export function LandingNav() {
  const t = useTranslations('ds.shell')
  const [open, setOpen] = useState(false)
  const [stuck, setStuck] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const sentinel = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = sentinel.current
    if (!element) return
    const observer = new IntersectionObserver((entries) => {
      const latest = entries.at(-1)
      if (latest) setStuck(!latest.isIntersecting)
    })
    observer.observe(element)

    return () => {
      observer.disconnect()
    }
  }, [])

  const close = () => {
    setOpen(false)
    menuButton.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && open) close()
  }

  // A link followed from the open menu closes it, so the page it scrolls to is not left behind it.
  const handlePanelClick = (event: MouseEvent<HTMLElement>) => {
    if (open && event.target instanceof Element && event.target.closest('a')) close()
  }

  return (
    <>
      <span
        ref={sentinel}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-2"
      />
      <header
        onKeyDown={handleKeyDown}
        data-stuck={stuck ? '' : undefined}
        className={cn(
          'sticky top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-200 ease-out',
          'data-stuck:bg-menu/85 data-stuck:shadow-[inset_0_-1px_0_var(--color-line)] data-stuck:backdrop-blur-md'
        )}
      >
        <div className="mx-auto flex max-w-310 flex-wrap items-center gap-x-6 gap-y-4 px-4 py-3 sm:px-6 lg:gap-x-10">
          <a
            href="#topo"
            aria-label={t('home')}
            className="focus-visible:outline-mint block shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <img src="/squadzr-logo.svg" alt="" className="block w-26" />
          </a>

          <button
            ref={menuButton}
            type="button"
            aria-expanded={open}
            aria-controls="landing-nav-panel"
            aria-label={open ? t('closeMenu') : t('openMenu')}
            onClick={() => {
              setOpen((current) => !current)
            }}
            className="press bg-card text-text hover-fine:bg-raised-2 focus-visible:outline-mint ml-auto flex size-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden"
          >
            {open ? (
              <CloseIcon aria-hidden className="size-5" />
            ) : (
              <MenuIcon aria-hidden className="size-5" />
            )}
          </button>

          <div
            id="landing-nav-panel"
            onClick={handlePanelClick}
            className={cn(
              'lg:contents',
              'max-lg:bg-panel max-lg:max-h-[calc(100dvh-5rem)] max-lg:basis-full max-lg:flex-col max-lg:gap-4 max-lg:overflow-y-auto max-lg:p-4',
              open ? 'max-lg:animate-menu-in max-lg:flex' : 'max-lg:hidden'
            )}
          >
            <div className="lg:mr-auto">
              <LandingNavLinks />
            </div>
            <div className="flex flex-wrap items-center gap-3 max-lg:flex-col max-lg:items-stretch lg:ml-auto">
              <div className="max-lg:self-start">
                <LanguageToggle fluid={false} bare />
              </div>
              <LandingNavAuth />
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
