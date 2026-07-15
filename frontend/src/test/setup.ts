import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

import '@testing-library/jest-dom/vitest'

// `globals` n'est pas activé dans vite.config.ts (les fichiers de test importent
// explicitement depuis 'vitest') — sans afterEach(cleanup) explicite, le DOM
// monté par un test reste en place pour le suivant, et une requête comme
// getByPlaceholderText renvoie plusieurs correspondances dès le 2e test d'un fichier.
afterEach(() => {
  cleanup()
})

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.defineProperty(window, 'ResizeObserver', {
  writable: true,
  configurable: true,
  value: ResizeObserverMock,
})

// jsdom n'implémente ni le scroll programmatique ni la pointer capture — utilisés
// respectivement par le scroll-to-bottom du chat (ImportChat) et en interne par les
// triggers Radix (Tabs, Select). Sans ces stubs, les composants lèvent en silence
// dans jsdom et les interactions (clic sur une tab, etc.) n'ont aucun effet observable.
Element.prototype.scrollTo = Element.prototype.scrollTo ?? (() => {})
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {})
Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture ?? (() => false)
Element.prototype.setPointerCapture = Element.prototype.setPointerCapture ?? (() => {})
Element.prototype.releasePointerCapture = Element.prototype.releasePointerCapture ?? (() => {})
