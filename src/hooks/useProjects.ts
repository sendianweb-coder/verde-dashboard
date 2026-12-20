import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createProject,
  deactivateProject,
  getProject,
  getProjectOptions,
  getProjects,
  type GetProjectOptionsParams,
  type GetProjectsParams,
  updateProject,
} from '@/api/projects.api'
import type { CreateProjectPayload, UpdateProjectPayload } from '@/types/project'

const PROJECTS_LIST_STALE_TIME = 60_000

export const projectsQueryKeys = {
  all: ['projects'] as const,
  list: (params?: GetProjectsParams) => ['projects', 'list', params] as const,
  options: (params?: GetProjectOptionsParams) => ['projects', 'options', params] as const,
  detail: (id: string) => ['projects', 'detail', id] as const,
}

export function useProjects(params?: GetProjectsParams) {
  return useQuery({
    queryKey: projectsQueryKeys.list(params),
    queryFn: () => getProjects(params),
    staleTime: PROJECTS_LIST_STALE_TIME,
  })
}

export function useProjectOptions(params?: GetProjectOptionsParams, enabled = true) {
  return useQuery({
    queryKey: projectsQueryKeys.options(params),
    queryFn: () => getProjectOptions(params),
    enabled,
    staleTime: PROJECTS_LIST_STALE_TIME,
  })
}

export function useCreateProject() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateProjectPayload) => createProject(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKeys.all })
    },
  })
}

export function useProject(id: string) {
  return useQuery({
    queryKey: projectsQueryKeys.detail(id),
    queryFn: () => getProject(id),
    enabled: Boolean(id),
  })
}

interface UpdateProjectMutationPayload {
  id: string
  payload: UpdateProjectPayload
}

export function useUpdateProject() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: UpdateProjectMutationPayload) => updateProject(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKeys.all })
    },
  })
}

export function useDeactivateProject() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => deactivateProject(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: projectsQueryKeys.all })
    },
  })
}
