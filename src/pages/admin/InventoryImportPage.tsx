import { PageHeader } from '@/components/layout/PageHeader'
import { WorkbookImportWizard } from '@/components/shared/inventory/import/WorkbookImportWizard'

export function InventoryImportPage() {
  return (
    <section className="space-y-6">
      <PageHeader
        title="Import Excel Workbook"
        subtitle="Map each sheet to product fields and create new products. Existing SKUs are skipped; nothing is updated."
      />
      <WorkbookImportWizard />
    </section>
  )
}
