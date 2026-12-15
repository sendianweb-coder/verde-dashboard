import { ArrowLeft } from 'lucide-react'
import { useMemo } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageSkeleton } from '@/components/shared/PageSkeleton'
import { ProjectActivityTable } from '@/components/shared/projects/ProjectActivityTable'
import { ProjectProductsTable } from '@/components/shared/projects/ProjectProductsTable'
import { Button } from '@/components/ui/button'
import { useProjectHub, useProjectHubActivity, useProjectHubProducts } from '@/hooks/useProjectHub'
import { useProjectSectionLists, type ProjectListSectionKey } from '@/hooks/useProjectSectionLists'
import { getErrorMessage } from '@/lib/errors'
import { buildProjectPageQuery } from '@/lib/projectHub/pagination'
import { usePageSessionState } from '@/hooks/usePageSessionState'
import type { PageParams } from '@/components/shared/projects/ProjectSectionTable'

interface ProjectDetailPageProps {
  backPath: string
}

type SectionKey = 'history' | 'products' | 'information'

const dateFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
function formatProjectDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : dateFormatter.format(date)
}

const SECTION_LABELS: Record<SectionKey, string> = {
  history: 'Movement history',
  products: 'Products',
  information: 'Project information',
}

/** Viewing-only project details: what moved, when, how much, and where — money lives in Accounts. */
export function ProjectDetailPage({ backPath }: ProjectDetailPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { id = '' } = useParams()
  const validateSection = useMemo(() => (value: unknown): SectionKey | null => value === 'history' || value === 'products' || value === 'information' ? value : null, [])
  const [section, setSection] = usePageSessionState<SectionKey>(`project-tab:${id}`, 'history', true, validateSection)

  const hubQuery = useProjectHub(id)

  // Sections fetch on demand with their own page, search, and filter state.
  const { sections, setSectionPage, setSectionPageSize, setSectionSearchDraft, commitSectionSearch, setSectionType } = useProjectSectionLists()
  const products = useProjectHubProducts(id, buildProjectPageQuery(sections.products), section === 'products')
  const activity = useProjectHubActivity(id, buildProjectPageQuery(sections.history), section === 'history')

  const hub = hubQuery.data
  const project = hub?.project

  const navigationState = location.state && typeof location.state === 'object' ? location.state as { returnTo?: unknown } : null
  const returnTo = useMemo(() => {
    if (typeof navigationState?.returnTo !== 'string') return backPath
    try {
      const url = new URL(navigationState.returnTo, window.location.origin)
      return url.origin === window.location.origin && url.pathname === backPath ? `${url.pathname}${url.search}` : backPath
    } catch {
      return backPath
    }
  }, [backPath, navigationState?.returnTo])

  if (hubQuery.isLoading) {
    return <PageSkeleton />
  }
  if (hubQuery.isError) {
    return <EmptyState title="Unable to load project" description={getErrorMessage(hubQuery.error, { context: 'load' })} />
  }
  if (!project) {
    return <EmptyState title="Project not found" description="The selected project could not be loaded." />
  }

  const pageParams = (sectionKey: ProjectListSectionKey, total: number): PageParams => {
    const state = sections[sectionKey]
    return { limit: state.limit, offset: state.offset, total }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={project.name}
        subtitle={[project.client ?? null, project.location ?? null].filter(Boolean).join(' · ')}
        action={
          <Button type="button" variant="outline" onClick={() => navigate(returnTo)}>
            <ArrowLeft className="size-4" />
            Back to projects
          </Button>
        }
      />

      <nav aria-label="Project sections" className="flex flex-wrap gap-2">
        {(Object.keys(SECTION_LABELS) as SectionKey[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-current={section === key ? 'true' : undefined}
            onClick={() => setSection(key)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              section === key ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-border bg-surface text-text-secondary hover:bg-surface'
            }`}
          >
            {SECTION_LABELS[key]}
          </button>
        ))}
      </nav>

      {section === 'history' ? (
        <ProjectActivityTable
          projectId={id}
          data={activity.data?.data ?? []}
          error={activity.error}
          isLoading={activity.isLoading}
          params={pageParams('history', activity.data?.pagination.total ?? 0)}
          // The history section keeps its own committed search and movement-type filter.
          searchValue={sections.history.searchDraft}
          onSearchChange={(value) => setSectionSearchDraft('history', value)}
          onSearchCommit={(value) => commitSectionSearch('history', value)}
          typeFilter={sections.history.type ?? ''}
          onTypeFilterChange={(type) => setSectionType('history', type)}
          onPageChange={(pageIndex) => setSectionPage('history', pageIndex)}
          onPageSizeChange={(pageSize) => setSectionPageSize('history', pageSize)}
        />
      ) : null}

      {section === 'products' ? (
        <ProjectProductsTable
          data={products.data?.data ?? []}
          error={products.error}
          isLoading={products.isLoading}
          params={pageParams('products', products.data?.pagination.total ?? 0)}
          searchValue={sections.products.searchDraft}
          onSearchChange={(value) => setSectionSearchDraft('products', value)}
          onSearchCommit={(value) => commitSectionSearch('products', value)}
          onPageChange={(pageIndex) => setSectionPage('products', pageIndex)}
          onPageSizeChange={(pageSize) => setSectionPageSize('products', pageSize)}
        />
      ) : null}

      {section === 'information' ? (
        <section className="rounded-xl border border-border bg-surface-raised p-5">
          <h2 className="text-lg font-semibold text-text-primary">Project information</h2>
          <dl className="mt-4 grid gap-3 md:grid-cols-2">
            <Detail label="Status" value={project.isActive ? 'Active' : 'Inactive'} />
            <Detail label="Client" value={project.client ?? 'No client provided'} />
            <Detail label="Location" value={project.location ?? 'No location provided'} />
            <Detail label="Project type" value={project.projectType ?? 'No project type provided'} />
            <Detail label="Created by" value={project.createdBy?.name ?? 'Unknown creator'} />
            <Detail label="Created" value={formatProjectDate(project.createdAt)} />
            <Detail label="Updated" value={formatProjectDate(project.updatedAt)} />
            <div className="md:col-span-2">
              <dt className="text-sm text-text-secondary">Description</dt>
              <dd className="text-sm text-text-primary">{project.description ?? 'No description provided.'}</dd>
            </div>
            <div className="md:col-span-2">
              <dt className="mb-2 text-sm text-text-secondary">Assigned users</dt>
              <dd className="flex flex-wrap gap-2">
                {project.assignments.length > 0 ? project.assignments.map((assignment) => (
                  <span
                    key={assignment.id}
                    className="inline-flex rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text-secondary"
                  >
                    {assignment.user.name} / {assignment.user.role.replace('_', ' ')}
                  </span>
                )) : <span className="text-sm text-text-muted">No assigned users.</span>}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
    </section>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-text-secondary">{label}</dt>
      <dd className="text-sm font-medium text-text-primary">{value}</dd>
    </div>
  )
}
