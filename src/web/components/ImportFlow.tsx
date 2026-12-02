import { useNavigate } from '@tanstack/react-router'
import { useRef, useState, type ReactNode } from 'react'
import { Button, Loading } from '@/web/components/ui'
import { useCoachStatus, useImportPlan, useImportProgram, useReadImport } from '@/web/lib/coach'
import { readPdf } from '@/web/lib/pdf'
import { shrinkImage } from '@/web/lib/images'
import { t } from '@/web/lib/i18n'
import { IMPORT_IMAGES_MAX, IMPORT_TEXT_MAX } from '@/shared/training'

// Where the text comes from: it decides what the page says about it.
type Source = { kind: 'pdf'; name: string; detail: string } | { kind: 'images'; name: string; detail: string; thumbs: string[] } | { kind: 'paste' }

const isPdf = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')

/*
  The trainer's program or the nutritionist's meal plan, in whatever shape it came: a PDF with text is
  read here, on the phone; photos, screenshots and scanned PDFs are read by the coach (POST
  /coach/import/read, at most IMPORT_IMAGES_MAX images, shrunk first); a text can be pasted. Every way
  ends in the same editable text, which goes to the coach with an optional note and becomes a draft that
  asks "did I get it right?" (/coach/$id). The two kinds differ only in their words, where the text goes
  and the page to go back to.
*/
export function ImportFlow({ kind, back }: { kind: 'program' | 'plan'; back: ReactNode }) {
  const w = kind === 'plan' ? t.nutrition.importPlan : t.training.import
  const status = useCoachStatus()
  const program = useImportProgram()
  const plan = useImportPlan()
  const start = kind === 'plan' ? plan : program
  const read = useReadImport(kind)
  const navigate = useNavigate()
  const files = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState<Source | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const coachOff = !!status.data && !status.data.enabled

  const reset = () => {
    setSource(null)
    setText('')
    setError(null)
  }

  const pick = async (list: FileList | null) => {
    const picked = [...(list ?? [])]
    if (!picked.length) return
    reset()
    setBusy(true)
    // Once the images go to the coach, its errors (nothing readable, daily limit) are worth showing as they are.
    let sent = false
    // Photos (or a scan's pages) go to the coach to be read; what comes back is the text to check.
    const readImages = async (images: string[], src: Extract<Source, { kind: 'images' }>) => {
      sent = true
      const r = await read.mutateAsync(images)
      setSource(src)
      setText(r.text)
    }
    try {
      const pdfs = picked.filter(isPdf)
      if (pdfs.length && picked.length > 1) return setError(w.onePdf)
      if (pdfs.length) {
        const pdf = await readPdf(pdfs[0]!)
        if (pdf.text) {
          setSource({ kind: 'pdf', name: pdfs[0]!.name, detail: `${w.pages(pdf.pages)} · ${w.lines(pdf.text.split('\n').filter(Boolean).length)}` })
          setText(pdf.text)
        } else await readImages(pdf.images, { kind: 'images', name: pdfs[0]!.name, detail: `${w.scan} · ${w.pages(pdf.pages)}`, thumbs: pdf.images })
        return
      }
      if (picked.length > IMPORT_IMAGES_MAX) return setError(w.tooMany(IMPORT_IMAGES_MAX))
      const images = await Promise.all(picked.map(shrinkImage))
      await readImages(images, {
        kind: 'images',
        name: picked.length === 1 ? picked[0]!.name : w.photos(picked.length),
        detail: w.photos(picked.length),
        thumbs: images,
      })
    } catch (e) {
      // Before that, a failure is a file the phone cannot open (not a PDF, a format the browser cannot decode).
      setError(sent && e instanceof Error ? e.message : w.unsupported)
    } finally {
      setBusy(false)
      // The same file can be picked again after a change.
      for (const i of [files, camera]) if (i.current) i.current.value = ''
    }
  }

  const trimmed = text.trim()
  const textProblem = !source ? null : trimmed.length > IMPORT_TEXT_MAX ? w.tooLong : null

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between gap-3">
        <h1 className="truncate">{w.title}</h1>
        {back}
      </header>
      <input ref={files} type="file" multiple accept="application/pdf,.pdf,image/*" className="hidden" onChange={(e) => void pick(e.target.files)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e.target.files)} />

      {coachOff && <p className="rounded-2xl bg-amber-500/10 px-4 py-3 text-sm text-amber-600">{w.coachOff}</p>}

      {busy ? (
        <div className="space-y-3 rounded-3xl bg-neutral-50 p-8 text-center">
          <Loading size="sm" />
          {read.isPending && <p className="text-sm text-neutral-500">{w.reading}</p>}
        </div>
      ) : !source ? (
        <div className="space-y-3 rounded-3xl bg-neutral-50 p-5">
          <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{w.cardKicker}</p>
          <p className="font-display text-2xl leading-tight font-extrabold uppercase">{w.cardTitle}</p>
          <p className="text-sm text-neutral-600">{w.cardText}</p>
          {error && <p className="rounded-2xl bg-amber-500/10 px-4 py-3 text-sm text-amber-600">{error}</p>}
          <Button className="flex w-full items-center justify-center gap-2" disabled={coachOff} onClick={() => files.current?.click()}>
            <FileIcon />
            {w.choose}
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={coachOff} onClick={() => camera.current?.click()}>
              {w.camera}
            </Button>
            <Button variant="secondary" className="flex-1" disabled={coachOff} onClick={() => setSource({ kind: 'paste' })}>
              {w.paste}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-3xl bg-neutral-50 p-5">
          <div className="flex items-center gap-3">
            {source.kind === 'images' ? (
              <span className="flex shrink-0 -space-x-3">
                {source.thumbs.map((src, i) => (
                  <img key={i} src={src} alt="" className="size-11 rounded-xl object-cover ring-2 ring-neutral-50" />
                ))}
              </span>
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-neutral-100 text-xs font-extrabold text-neutral-700">
                {source.kind === 'pdf' ? 'PDF' : 'TXT'}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{source.kind === 'paste' ? w.pasted : source.name}</p>
              {source.kind !== 'paste' && <p className="text-xs text-neutral-500">{source.detail}</p>}
            </div>
            <button type="button" className="hit shrink-0 text-xs font-semibold text-accent-700" onClick={reset}>
              {w.change}
            </button>
          </div>

          <label className="block space-y-1">
            <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
              {source.kind === 'paste' ? w.pasteLabel : w.readText}
            </span>
            <textarea
              className="h-56 w-full resize-none rounded-2xl border border-neutral-200 bg-neutral-100 p-3 text-xs leading-relaxed text-neutral-800 outline-none placeholder:text-neutral-400 focus:border-accent-600"
              value={text}
              autoFocus={source.kind === 'paste'}
              placeholder={w.pastePlaceholder}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {source.kind !== 'paste' && <p className="text-xs text-neutral-500">{source.kind === 'pdf' ? w.stays : w.staysPhotos}</p>}
          {textProblem && <p className="text-sm text-amber-600">{textProblem}</p>}

          <label className="block space-y-1">
            <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{w.note}</span>
            <input
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-accent-600"
              value={note}
              maxLength={1000}
              placeholder={w.notePlaceholder}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {start.error && <p className="text-sm text-red-600">{start.error.message}</p>}
          <Button
            className="w-full"
            disabled={start.isPending || coachOff || trimmed.length < 20 || !!textProblem}
            onClick={() =>
              start.mutate(
                { text: trimmed, note: note.trim() || null },
                { onSuccess: (p) => void navigate({ to: '/coach/$id', params: { id: String(p.id) } }) },
              )
            }
          >
            {w.convert}
          </Button>
          {trimmed.length > 0 && trimmed.length < 20 && <p className="text-center text-xs text-neutral-500">{w.tooShort}</p>}
        </div>
      )}
    </section>
  )
}

function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3" />
    </svg>
  )
}
