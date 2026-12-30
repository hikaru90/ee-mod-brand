<script lang="ts">
  import { Input, Label } from 'eigen-sdk/official/ui'

  /** A number someone types or steps through; only one that fits goes on, anything else goes back to what it was. */
  let {
    id,
    label,
    value,
    min,
    max,
    step = 0.25,
    disabled = false,
    onchange,
  }: { id: string; label: string; value: number; min: number; max: number; step?: number; disabled?: boolean; onchange: (value: number) => void } = $props()

  function take(e: Event & { currentTarget: HTMLInputElement }) {
    const typed = e.currentTarget.valueAsNumber
    const next = Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value
    e.currentTarget.value = String(next)
    if (next !== value) onchange(next)
  }
</script>

<div class="flex min-w-0 flex-col gap-1.5">
  <Label for={id}>{label}</Label>
  <Input {id} type="number" {min} {max} {step} {disabled} value={Math.round(value * 100) / 100} onchange={take} />
</div>
