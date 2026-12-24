import { useEffect, useRef, useState } from 'react'
/** A small panel that opens from a button: focus goes in, a press elsewhere closes it, and closing hands focus back. */
export function usePopover() {
  const [open, setOpen] = useState(false),
    panel = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    if (matchMedia('(pointer: fine)').matches) panel.current?.querySelector('input')?.focus()
    const off = (e: PointerEvent) => {
      const at = e.target as Node
      if (!panel.current?.contains(at) && !button.current?.contains(at)) setOpen(false)
    }
    addEventListener('pointerdown', off)
    return () => removeEventListener('pointerdown', off)
  }, [open])
  const close = () => {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }
  return { open, setOpen, panel, button, close }
}
