import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Route, Routes, MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ImportChat } from '@/pages/projects/ImportChat'

const { apiMock, streamChatMock } = vi.hoisted(() => ({
  apiMock: {
    get: vi.fn(),
    post: vi.fn(),
    postForm: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  streamChatMock: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    status = 500
  },
  api: apiMock,
  streamChat: streamChatMock,
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
      unsubscribe: vi.fn(),
    })),
  },
}))

function renderChat(initialEntry = '/app/projects/project-1?focus=import:focused') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/app/projects/:projectId" element={<ImportChat embedded />} />
        </Routes>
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
    type: 'import',
    id: 'focused',
    createdAt: '2026-07-14T09:00:00.000Z',
    statut: 'termine',
    fichierOriginal: 'focused.csv',
    nbSucces: 1,
    nbErreurs: 0,
  },
]

function mockCommonApi() {
  apiMock.get.mockImplementation((path: string) => {
    if (path === '/api/projects/project-1/history') return Promise.resolve(history)
    if (path === '/api/projects/project-1/messages') return Promise.resolve([])
    if (path === '/api/imports/focused/results') {
      return Promise.resolve({
        import: {
          id: 'focused',
          fichierOriginal: 'focused.csv',
          nbLignesTotal: 1,
          nbLignesFichier: 1,
          nbSucces: 1,
          nbErreurs: 0,
          statut: 'termine',
        },
        rows: [
          {
            id: 'row-focused',
            clientNom: 'Client Focus',
            referenceExterne: 'FOC',
            classeRisque: 'poor',
            probaGood: 0.1,
            probaStandard: 0.2,
            probaPoor: 0.7,
            recommandation: 'rejeter',
          },
        ],
      })
    }
    if (path === '/api/imports/latest/results') {
      return Promise.resolve({
        import: {
          id: 'latest',
          fichierOriginal: 'latest.csv',
          nbLignesTotal: 1,
          nbLignesFichier: 1,
          nbSucces: 1,
          nbErreurs: 0,
          statut: 'termine',
        },
        rows: [
          {
            id: 'row-latest',
            clientNom: 'Client Latest',
            referenceExterne: 'LAT',
            classeRisque: 'good',
            probaGood: 0.8,
            probaStandard: 0.1,
            probaPoor: 0.1,
            recommandation: 'approuver',
          },
        ],
      })
    }
    return Promise.reject(new Error(`Unexpected GET ${path}`))
  })
}

describe('ImportChat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCommonApi()
    streamChatMock.mockImplementation(async function* () {})
    apiMock.post.mockResolvedValue({
      id: 'reanalyzed',
      fichierOriginal: 'focused.csv',
      statut: 'en_attente',
      nbLignesTotal: 0,
      nbLignesFichier: null,
      nbSucces: 0,
      nbErreurs: 0,
    })
  })

  it('injects the focused import context instead of latest', async () => {
    renderChat()

    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/api/imports/focused/results'))

    fireEvent.change(screen.getByPlaceholderText(/posez une question/i), {
      target: { value: 'Quel client est le plus risqué ?' },
    })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() => expect(streamChatMock).toHaveBeenCalled())
    const payload = streamChatMock.mock.calls[0][0]
    const lastMessage = payload.messages[payload.messages.length - 1]
    expect(lastMessage.content).toContain('focused.csv')
    expect(lastMessage.content).toContain('Client Focus')
    expect(lastMessage.content).not.toContain('latest.csv')
    expect(lastMessage.content).not.toContain('Client Latest')
  })

  it('posts the user prompt when reanalyzing from chat', async () => {
    renderChat()
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/api/imports/focused/results'))

    const prompt = 'réanalyse uniquement les lignes 50 à 150'
    fireEvent.change(screen.getByPlaceholderText(/posez une question/i), {
      target: { value: prompt },
    })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() =>
      expect(apiMock.post).toHaveBeenCalledWith('/api/imports/focused/reanalyze', { prompt }),
    )
  })

  it('resolves a stale focused import to its current run for both context and reanalyze', async () => {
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
    ]
    apiMock.get.mockImplementation((path: string) => {
      if (path === '/api/projects/project-1/history') return Promise.resolve(dupHistory)
      if (path === '/api/projects/project-1/messages') return Promise.resolve([])
      if (path === '/api/imports/dup-new/results') {
        return Promise.resolve({
          import: {
            id: 'dup-new',
            fichierOriginal: 'dup.csv',
            nbLignesTotal: 1,
            nbLignesFichier: 1,
            nbSucces: 1,
            nbErreurs: 0,
            statut: 'termine',
          },
          rows: [
            {
              id: 'row-dup-new',
              clientNom: 'Client Dup New',
              referenceExterne: 'NEW',
              classeRisque: 'poor',
              probaGood: 0.1,
              probaStandard: 0.2,
              probaPoor: 0.7,
              recommandation: 'rejeter',
            },
          ],
        })
      }
      if (path === '/api/imports/dup-old/results') {
        return Promise.resolve({
          import: {
            id: 'dup-old',
            fichierOriginal: 'dup.csv',
            nbLignesTotal: 1,
            nbLignesFichier: 1,
            nbSucces: 1,
            nbErreurs: 0,
            statut: 'termine',
          },
          rows: [
            {
              id: 'row-dup-old',
              clientNom: 'Client Dup Old',
              referenceExterne: 'OLD',
              classeRisque: 'good',
              probaGood: 0.8,
              probaStandard: 0.1,
              probaPoor: 0.1,
              recommandation: 'approuver',
            },
          ],
        })
      }
      return Promise.reject(new Error(`Unexpected GET ${path}`))
    })
    apiMock.post.mockResolvedValue({
      id: 'reanalyzed',
      fichierOriginal: 'dup.csv',
      statut: 'en_attente',
      nbLignesTotal: 0,
      nbLignesFichier: null,
      nbSucces: 0,
      nbErreurs: 0,
    })

    // Focus initial sur le run dépassé (dup-old) — même fichier réanalysé depuis,
    // le run courant est dup-new.
    renderChat('/app/projects/project-1?focus=import:dup-old')

    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/api/imports/dup-new/results'))
    expect(apiMock.get).not.toHaveBeenCalledWith('/api/imports/dup-old/results')

    fireEvent.change(screen.getByPlaceholderText(/posez une question/i), {
      target: { value: 'Quel client est le plus risqué ?' },
    })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() => expect(streamChatMock).toHaveBeenCalled())
    const payload = streamChatMock.mock.calls[0][0]
    const lastMessage = payload.messages[payload.messages.length - 1]
    expect(lastMessage.content).toContain('Client Dup New')
    expect(lastMessage.content).not.toContain('Client Dup Old')

    const prompt = 'réanalyse ce fichier'
    fireEvent.change(screen.getByPlaceholderText(/posez une question/i), {
      target: { value: prompt },
    })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() =>
      expect(apiMock.post).toHaveBeenCalledWith('/api/imports/dup-new/reanalyze', { prompt }),
    )
  })
})
