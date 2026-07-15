import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WorkspaceResults } from '@/components/WorkspaceResults'

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    get: vi.fn(),
    post: vi.fn(),
    postForm: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('@/lib/api', () => ({
  api: apiMock,
}))

vi.mock('@/components/ResultsPanels', () => ({
  ResultsPanels: ({ rows }: { rows: unknown[] }) => <div data-testid="results-panels">{rows.length}</div>,
}))

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.search}</div>
}

function renderWorkspace(initialEntry = '/app/projects/project-1') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <WorkspaceResults projectId="project-1" />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const history = [
  {
    type: 'import',
    id: 'latest',
    createdAt: '2026-07-14T10:00:00.000Z',
    statut: 'termine',
    fichierOriginal: 'latest.csv',
    nbSucces: 1,
    nbErreurs: 0,
  },
  {
    type: 'application',
    id: 'manual',
    createdAt: '2026-07-14T09:30:00.000Z',
    statut: 'SCORE',
    clientNom: 'Client manuel',
    classeRisque: 'standard',
  },
  {
    type: 'import',
    id: 'old',
    createdAt: '2026-07-14T09:00:00.000Z',
    statut: 'termine',
    fichierOriginal: 'old.csv',
    nbSucces: 1,
    nbErreurs: 0,
  },
  {
    type: 'import',
    id: 'pending',
    createdAt: '2026-07-14T08:00:00.000Z',
    statut: 'en_cours',
    fichierOriginal: 'pending.csv',
    nbSucces: 0,
    nbErreurs: 0,
  },
]

function importResult(id: string, fichierOriginal: string) {
  return {
    import: {
      id,
      fichierOriginal,
      nbLignesTotal: 1,
      nbLignesFichier: 1,
      nbSucces: 1,
      nbErreurs: 0,
      statut: 'termine',
    },
    rows: [
      {
        id: `row-${id}`,
        clientNom: fichierOriginal,
        referenceExterne: id,
        classeRisque: 'good',
        probaGood: 0.8,
        probaStandard: 0.1,
        probaPoor: 0.1,
        recommandation: 'approuver',
      },
    ],
  }
}

describe('WorkspaceResults', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMock.get.mockImplementation((path: string) => {
      if (path === '/api/projects/project-1/history') return Promise.resolve(history)
      if (path === '/api/imports/latest/results') return Promise.resolve(importResult('latest', 'latest.csv'))
      if (path === '/api/imports/old/results') return Promise.resolve(importResult('old', 'old.csv'))
      return Promise.reject(new Error(`Unexpected GET ${path}`))
    })
  })

  it('keeps completed import tabs and updates focus on selection', async () => {
    renderWorkspace()

    await waitFor(() => expect(screen.getByRole('tab', { name: /latest\.csv/i })).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: /old\.csv/i })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /client manuel/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /pending\.csv/i })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('focus=import%3Alatest'))

    // Radix Tabs.Trigger sélectionne au mousedown (pas au click) — fireEvent.click
    // seul ne déclenche pas onValueChange.
    fireEvent.mouseDown(screen.getByRole('tab', { name: /old\.csv/i }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('focus=import%3Aold'))
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/api/imports/old/results'))
  })

  it('collapses re-analyses of the same file into a single tab and upgrades a stale focus', async () => {
    const dupHistory = [
      {
        type: 'import',
        id: 'dup-new',
        createdAt: '2026-07-14T10:00:00.000Z',
        statut: 'termine',
        fichierOriginal: 'dup.csv',
        nbSucces: 1,
        nbErreurs: 0,
      },
      {
        type: 'import',
        id: 'dup-old',
        createdAt: '2026-07-14T09:00:00.000Z',
        statut: 'termine',
        fichierOriginal: 'dup.csv',
        nbSucces: 1,
        nbErreurs: 0,
      },
      {
        type: 'import',
        id: 'other',
        createdAt: '2026-07-14T08:00:00.000Z',
        statut: 'termine',
        fichierOriginal: 'other.csv',
        nbSucces: 1,
        nbErreurs: 0,
      },
    ]
    apiMock.get.mockImplementation((path: string) => {
      if (path === '/api/projects/project-1/history') return Promise.resolve(dupHistory)
      if (path === '/api/imports/dup-new/results') return Promise.resolve(importResult('dup-new', 'dup.csv'))
      if (path === '/api/imports/dup-old/results') return Promise.resolve(importResult('dup-old', 'dup.csv'))
      if (path === '/api/imports/other/results') return Promise.resolve(importResult('other', 'other.csv'))
      return Promise.reject(new Error(`Unexpected GET ${path}`))
    })

    // Focus initial sur le run dépassé (dup-old) — simule un lien profond ouvert
    // avant qu'une réanalyse du même fichier ne produise dup-new.
    renderWorkspace('/app/projects/project-1?focus=import:dup-old')

    await waitFor(() => expect(screen.getAllByRole('tab', { name: /dup\.csv/i })).toHaveLength(1))
    expect(screen.getByRole('tab', { name: /other\.csv/i })).toBeInTheDocument()

    // Mis à niveau vers le run courant : données + URL pointent sur dup-new, pas dup-old.
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/api/imports/dup-new/results'))
    expect(apiMock.get).not.toHaveBeenCalledWith('/api/imports/dup-old/results')
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('focus=import%3Adup-new'))
  })
})
