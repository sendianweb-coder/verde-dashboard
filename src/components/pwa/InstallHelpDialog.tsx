import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getInstallSteps, type InstallState } from '@/lib/pwa/install'

interface InstallHelpDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  state: InstallState
}

export function InstallHelpDialog({ open, onOpenChange, state }: InstallHelpDialogProps) {
  const steps = getInstallSteps(state)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Install Verde</DialogTitle>
          <DialogDescription>Add Verde to your home screen or dock so it opens without a browser tab.</DialogDescription>
        </DialogHeader>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-text-primary">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>

        <p className="text-xs text-text-secondary">
          Installing does not change your account or turn on notifications. Open Verde from your browser at any time instead.
        </p>

        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
