'use client'

import { useEffect, useRef, useState } from 'react'
import { getPack, loadPack, persistPack, savedPacks, selectPack, unpackZip, type LoadedPack, type PackChoice } from '../../lib/briar-pack'

export function useAssetPacks() {
  const [active, setActive] = useState<LoadedPack | null>(null)
  const [choices, setChoices] = useState<PackChoice[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const mounted = useRef(false)
  const current = useRef<LoadedPack | null>(null)

  function apply(next: LoadedPack | null) {
    if (!mounted.current) { next?.dispose(); return }
    const previous = current.current
    current.current = next
    setActive(next)
    previous?.dispose()
  }

  useEffect(() => {
    mounted.current = true
    let cancelled = false
    void savedPacks().then(async ({ choices, selection }) => {
      if (cancelled) return
      setChoices(choices)
      if (selection) {
        const pack = await loadPack(selection)
        if (cancelled) pack.dispose()
        else apply(pack)
      }
    }).catch(error => { if (!cancelled) setError(error instanceof Error ? error.message : 'Local storage unavailable.') })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => {
      cancelled = true
      mounted.current = false
      current.current?.dispose()
      current.current = null
    }
  }, [])

  async function change(id: string) {
    if (busy) return
    setBusy(true); setError('')
    let prepared: LoadedPack | null = null
    try {
      if (id !== 'original') {
        const pack = await getPack(id)
        if (!pack) throw new Error('This pack is no longer available.')
        prepared = await loadPack(pack)
      }
      await selectPack(prepared?.id ?? null)
      apply(prepared)
    } catch (error) {
      prepared?.dispose()
      setError(error instanceof Error ? error.message : 'Could not select the pack.')
    } finally { setBusy(false) }
  }

  async function importFile(file: File) {
    if (busy) return
    setBusy(true); setError('')
    let prepared: LoadedPack | null = null
    try {
      const pack = await unpackZip(file, file.name.replace(/\.zip$/i, ''))
      prepared = await loadPack(pack)
      await persistPack(pack)
      if (mounted.current) setChoices(choices => [...choices, { id: pack.id, label: pack.label }])
      apply(prepared)
    } catch (error) {
      prepared?.dispose()
      setError(error instanceof Error ? error.message : 'Could not import the pack.')
    } finally { setBusy(false) }
  }

  return { active, choices, busy, error, change, importFile }
}

export function AssetPackSettings({ packs }: { packs: ReturnType<typeof useAssetPacks> }) {
  return <section className="bw-asset-settings">
    <h3>Asset packs</h3>
    <label>Active pack<select value={packs.active?.id ?? 'original'} disabled={packs.busy}
      onChange={event => void packs.change(event.target.value)}>
      <option value="original">Briarwatch original</option>
      {packs.choices.map(pack => <option key={pack.id} value={pack.id}>{pack.label}</option>)}
    </select></label>
    <label>Import ZIP<input type="file" accept=".zip,application/zip" disabled={packs.busy} onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void packs.importFile(file)
    }} /></label>
    <p>Packs stay in this browser. Other players keep their own graphics.</p>
    {packs.busy && <p role="status">Loading asset packs…</p>}
    {packs.error && <p role="alert">{packs.error}</p>}
  </section>
}
