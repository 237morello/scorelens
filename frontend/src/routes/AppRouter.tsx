import { createBrowserRouter, RouterProvider } from 'react-router-dom'

import { Landing } from '@/pages/Landing'
import { Login } from '@/pages/auth/Login'
import { Signup } from '@/pages/auth/Signup'
import { CreateClient } from '@/pages/clients/CreateClient'
import { ImportChat } from '@/pages/projects/ImportChat'
import { ProjectsIndex } from '@/pages/projects/ProjectsIndex'
import { ProjectWorkspace } from '@/pages/projects/ProjectWorkspace'
import { ResultsView } from '@/pages/projects/ResultsView'

import { AppLayout } from './AppLayout'
import { PublicLayout } from './PublicLayout'
import { RequireAuth } from './RequireAuth'

const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <Landing /> },
      { path: 'login', element: <Login /> },
      { path: 'signup', element: <Signup /> },
    ],
  },
  {
    path: '/app',
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <ProjectsIndex /> },
          { path: 'projects/:projectId', element: <ProjectWorkspace /> },
          { path: 'projects/:projectId/import', element: <ImportChat /> },
          { path: 'projects/:projectId/manual', element: <CreateClient /> },
          { path: 'projects/:projectId/results/:resultId', element: <ResultsView /> },
        ],
      },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
