import { describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { testDesign } from '../../../design/fixture'
import type { DesignView } from '../../../design/view'
import { editFilm, type FilmOp } from '../../../film/edit'
import type { FilmApi } from '../../../film/film-api'
import { BASE_KIT } from '../../../film/sound/kit'
import { firstFilm } from '../../../film/starter'
import type { StoredFilm } from '../../../film/types'
import FilmEditor from './film-editor.svelte'
import FilmLibrary from './film-library.svelte'

const view: DesignView = { setId: 'a', name: 'Our look', own: true, cssVars: { '--background': '#fff', '--font-sans': '"Inter", sans-serif' }, design: testDesign(), fontCss: '', assets: {} }
const at = '2026-12-30T10:00:00.000Z'
const stored = (): StoredFilm => ({ id: '00000000-0000-4000-8000-000000000001', version: 1, film: firstFilm({ name: 'Protokoll', format: 'portrait', design: view.design, seed: 1, person: 'Someone real' }), createdBy: 'ana', createdByKind: 'user', createdAt: at, updatedAt: at, archivedAt: null })

function desk() {
  let now = stored()
  const edit = vi.fn(async (id: string, version: number, ops: FilmOp[]) => {
    now = { ...now, version: version + 1, film: editFilm(now.film, ops) }
    return { filmId: id, version: now.version, film: now.film, updatedAt: at }
  })
  const api = { edit } as unknown as FilmApi
  render(FilmEditor, { stored: now, view, files: [], kit: BASE_KIT, render: null, versions: [1], api } as never)
  return { edit, film: () => now.film }
}

describe('brand video', () => {
  it('lists films, the library and the sounds; only owners and admins change a sound', async () => {
    const { unmount } = render(FilmLibrary, { films: [stored()], files: [], kit: BASE_KIT, view, canEdit: false, api: {} as FilmApi } as never)
    await expect.element(page.getByText('Protokoll')).toBeVisible()
    await expect.element(page.getByText('Breath', { exact: true })).toBeVisible()
    const pens = () => document.querySelectorAll('button:has(.lucide-pencil)').length
    expect(pens()).toBe(0)
    unmount()
    render(FilmLibrary, { films: [], files: [], kit: BASE_KIT, view, canEdit: true, api: {} as FilmApi } as never)
    await expect.poll(pens).toBe(BASE_KIT.sounds.length)
  })

  it('a step shows at once and is stored a moment later', async () => {
    const { edit, film } = desk()
    const beats = page.getByLabelText('Beats', { exact: true })
    await expect.element(beats).toHaveValue(6)
    await beats.fill('4')
    ;(document.activeElement as HTMLElement).blur()
    await expect.poll(() => edit.mock.calls.length).toBe(1)
    expect(edit.mock.calls[0]!.slice(1)).toEqual([1, [{ do: 'set_cut', cut: 'person', beats: 4 }]])
    expect(film().cuts[0]!.beats).toBe(4)
  })

  it('what a cut really shows goes into the text for the video model', async () => {
    const { edit, film } = desk()
    await page.getByLabelText('Look', { exact: true }).fill('Warm light')
    await page.getByLabelText('What will be seen here?').fill('A woman writes by hand')
    await expect.poll(() => film().cuts[0]!.slide).toEqual({ note: 'A woman writes by hand' })
    expect(film().look).toBe('Warm light')
    await page.getByRole('button', { name: 'For the video model' }).click()
    const text = page.getByLabelText('Text for the video model')
    await expect.element(text).toHaveValue(expect.stringContaining('Shot 1, 0.0 s to 3.6 s: A woman writes by hand.'))
    await expect.element(text).toHaveValue(expect.stringContaining('Look of the whole film: Warm light.'))
    expect(document.querySelector('[data-testid=film-handover-missing]')).toBeNull()
    expect(edit).toHaveBeenCalled()
  })
})
