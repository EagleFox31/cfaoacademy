/**
 * Déplacer les formations du calendrier. Un seul éditeur à la fois par année et pôle (bail
 * tenu par le serveur) ; chaque déplacement part tout de suite dans le brouillon personnel,
 * qui survit à la fermeture de l'onglet, puis « Enregistrer définitivement » ou « Tout annuler ».
 * Deux voies : glisser (souris, doigt, stylet) ou la fenêtre « Déplacer » au clic et au
 * clavier (WCAG 2.5.7, une autre voie que le glisser).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import PortalModal from '../../../components/PortalModal.jsx'
import { planningApi } from '../../../lib/planningApi'

const POLL_MS = 30_000
// En deçà, un appui reste un clic (fenêtre « Déplacer »), pas un glisser.
const DRAG_PX = 4
const DAY_MS = 86_400_000

const fill = (texte, valeurs) =>
  Object.entries(valeurs).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), texte ?? '')

export const addDays = (value, n) =>
  new Date(new Date(`${value}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10)
export const daysBetween = (from, to) =>
  Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / DAY_MS)

const plural = (t, base, n) => fill(n === 1 ? t[`${base}_one`] : t[`${base}_many`], { n })

/** Message d'un refus du serveur, dans la langue de l'écran (code du planning, détails compris). */
export function editErrorText(t, err) {
  const details = err?.payload?.error?.details ?? err?.details ?? {}
  const code = err?.payload?.error?.code ?? err?.code
  const text = t[`cal_edit_err_${code}`]
  return text ? fill(text, { with: details.with?.text ?? '' }) : t.cal_edit_err_generic
}

/** Avertissements d'un déplacement accepté : repos de moins de 2 semaines, jour férié. */
export function warningText(t, w, fmtDay) {
  if (w.code === 'REST_UNDER_14_DAYS') return fill(t.cal_edit_warn_rest, { with: w.with?.text ?? '', days: w.days })
  if (w.code === 'HOLIDAY_IN_PERIOD') return fill(t.cal_edit_warn_holiday, { dates: (w.dates ?? []).map(fmtDay).join(', ') })
  return null
}

/**
 * État d'édition du calendrier d'un pôle : qui édite, mon brouillon, mes droits. Relu toutes
 * les 30 s quand l'onglet est visible ; `onChanged` est appelé quand la version publiée change
 * (quelqu'un a enregistré). Ancien planning sans édition : `status` reste nul, rien ne s'affiche.
 */
export function useCalendarEditing(year, pole, onChanged) {
  const [status, setStatus] = useState(null)
  const version = useRef(null)
  const mine = useRef(false)
  const changed = useRef(onChanged)
  changed.current = onChanged

  const apply = useCallback(next => {
    if (!next || typeof next !== 'object') return
    // Les réponses de prise et de remise n'ont pas les droits : on garde ceux déjà lus.
    setStatus(cur => ({ ...cur, ...next }))
    if ('editor' in next) mine.current = Boolean(next.editor?.mine)
    if ('version' in next) {
      if (version.current != null && next.version !== version.current) changed.current?.()
      version.current = next.version
    }
  }, [])

  const refresh = useCallback(() => {
    if (!year || !pole || !planningApi.calendarEditing) return Promise.resolve()
    return planningApi.calendarEditing(year, pole).then(apply).catch(() => {})
  }, [year, pole, apply])

  useEffect(() => {
    setStatus(null)
    version.current = null
    refresh()
    const tick = () => { if (document.visibilityState === 'visible') refresh() }
    const timer = setInterval(tick, POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      // Quitter la vue rend la main ; le brouillon reste, il sera proposé au retour.
      if (mine.current) planningApi.calendarRelease?.(year, pole).catch(() => {})
      mine.current = false
    }
  }, [year, pole, refresh])

  const pending = status?.draft?.count ?? 0
  useEffect(() => {
    if (!pending) return undefined
    const warn = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])

  return { status, apply, refresh, editing: Boolean(status?.editor?.mine), pending }
}

const cssEscape = s => (window.CSS?.escape ? window.CSS.escape(s) : s.replace(/["\\]/g, '\\$&'))

/** Case du calendrier sous le pointeur : sa ligne et son jour (dans une bande, le jour visé). */
function targetAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('[data-line][data-date]')
  if (!el) return null
  const span = Number(el.getAttribute('colspan') || 1)
  let date = el.dataset.date
  if (span > 1) {
    const r = el.getBoundingClientRect()
    date = addDays(date, Math.min(span - 1, Math.max(0, Math.floor((x - r.left) / (r.width / span)))))
  }
  return { line: el.dataset.line, date, table: el.closest('table') }
}

/**
 * Glisser une bande en pointer events (souris, doigt, stylet) : l'aperçu colore les jours
 * d'arrivée sur la ligne survolée, le lâcher appelle `onDrop(id, line, start)` en gardant le
 * jour saisi sous le pointeur. Un appui sans mouvement reste un clic.
 */
export function useBandDrag({ enabled, onDrop }) {
  const drag = useRef(null)
  const marked = useRef([])
  const skipClick = useRef(false)
  const drop = useRef(onDrop)
  drop.current = onDrop

  // Écouteurs créés une fois : ils ne lisent que des refs, donc se retirent à coup sûr.
  const handlers = useRef(null)
  if (!handlers.current) handlers.current = makeHandlers({ drag, marked, skipClick, drop })
  const { onMove, onUp, onCancel, stop } = handlers.current

  useEffect(() => stop, [stop])

  const onPointerDown = e => {
    if (!enabled || e.button !== 0) return
    const td = e.target.closest?.('td.tc-band[data-band]')
    if (!td || td.dataset.movable !== 'true') return
    const hit = targetAt(e.clientX, e.clientY)
    drag.current = {
      id: td.dataset.band, x: e.clientX, y: e.clientY, moved: false, target: null,
      length: daysBetween(td.dataset.date, td.dataset.end) + 1,
      offset: hit ? daysBetween(td.dataset.date, hit.date) : 0,
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }
  const onClickCapture = e => {
    if (!skipClick.current) return
    skipClick.current = false
    e.stopPropagation()
    e.preventDefault()
  }
  return { onPointerDown, onClickCapture }
}

function makeHandlers({ drag, marked, skipClick, drop }) {
  const clear = () => {
    marked.current.forEach(el => el.classList.remove('is-drop'))
    marked.current = []
  }
  function stop() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    document.body.classList.remove('tc-dragging')
    clear()
  }
  function onMove(e) {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_PX) return
    d.moved = true
    document.body.classList.add('tc-dragging')
    const hit = targetAt(e.clientX, e.clientY)
    if (!hit) return
    const start = addDays(hit.date, -d.offset)
    if (d.target?.line === hit.line && d.target?.start === start) return
    d.target = { line: hit.line, start }
    clear()
    for (let i = 0; i < d.length; i += 1) {
      hit.table.querySelectorAll(`[data-line="${cssEscape(hit.line)}"][data-date="${addDays(start, i)}"]`)
        .forEach(el => { el.classList.add('is-drop'); marked.current.push(el) })
    }
  }
  function onUp() {
    const d = drag.current
    drag.current = null
    stop()
    if (!d?.moved) return
    skipClick.current = true
    if (d.target) drop.current(d.id, d.target.line, d.target.start)
  }
  function onCancel() {
    drag.current = null
    stop()
  }
  return { onMove, onUp, onCancel, stop }
}

/** Fenêtre « Déplacer » : formateur (ou ligne reportées / annulées) et premier jour, même durée. */
export function MoveDialog({ t, band, lines, lineText, year, fmtDay, onMove, onPutBack, onClose }) {
  const [line, setLine] = useState(band.line)
  const [start, setStart] = useState(band.start)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const length = daysBetween(band.start, band.end)
  const end = start ? addDays(start, length) : ''

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      onClose()
    } catch (err) {
      setError(editErrorText(t, err))
      setBusy(false)
    }
  }
  const submit = e => {
    e.preventDefault()
    if (start) run(() => onMove(band.id, line, start))
  }
  return (
    <PortalModal title={fill(t.cal_edit_move_title, { text: band.text })} onClose={onClose}>
      <form className="ck-form tc-move" onSubmit={submit}>
        <label className="ck-field">
          <span>{t.cal_edit_line}</span>
          <select value={line} onChange={e => setLine(e.target.value)} disabled={busy}>
            {lines.map(l => <option key={l.key} value={l.key}>{lineText(l)}</option>)}
          </select>
        </label>
        <label className="ck-field">
          <span>{t.cal_edit_date}</span>
          <input type="date" value={start} min={`${year}-01-01`} max={`${year}-12-31`} required disabled={busy}
            onChange={e => setStart(e.target.value)} />
        </label>
        {end && <p className="tc-move-dates">{fill(t.cal_edit_duration, { start: fmtDay(start), end: fmtDay(end) })}</p>}
        {error && <p className="ck-banner ck-banner--warn" role="alert">{error}</p>}
        <div className="tc-move-actions">
          {band.draft && (
            <button type="button" className="ck-btn" disabled={busy} onClick={() => run(() => onPutBack(band.id))}>
              {t.cal_edit_put_back}
            </button>
          )}
          <button type="button" className="ck-btn" disabled={busy} onClick={onClose}>{t.cal_edit_cancel}</button>
          <button type="submit" className="ck-btn ck-btn--primary" disabled={busy || !start}>{t.cal_edit_move}</button>
        </div>
      </form>
    </PortalModal>
  )
}

/**
 * Bandeau d'édition au-dessus de la grille : lecture seule quand un autre édite, brouillon
 * laissé à la reprise, barre « N formations déplacées » pendant l'édition, conflits de la
 * publication, message du dernier déplacement.
 */
export function EditBar({ t, status, editing, busy, notice, conflicts, fmtTime, actions }) {
  if (!status) return null
  const editor = status.editor
  const count = status.draft?.count ?? 0
  const out = []
  if (editor && !editor.mine) {
    out.push(
      <div key="lock" className="tc-edit is-readonly" role="status">
        <span>{fill(t.cal_edit_locked, { name: editor.name || '—', since: fmtTime(editor.since) })}</span>
        {status.can_take_over && (
          <span className="tc-edit-actions">
            <button type="button" className="ck-btn" disabled={busy} onClick={actions.takeOver}>{t.cal_edit_take_over}</button>
          </span>
        )}
      </div>,
    )
  }
  if (editing) {
    out.push(
      <div key="edit" className="tc-edit is-editing" role="status">
        <span>{count ? plural(t, 'cal_edit_pending', count) : t.cal_edit_hint}</span>
        <span className="tc-edit-actions">
          <button type="button" className="ck-btn ck-btn--primary" disabled={busy || !count} onClick={actions.publish}>
            {t.cal_edit_publish}
          </button>
          <button type="button" className="ck-btn" disabled={busy || !count} onClick={actions.abandon}>{t.cal_edit_abandon}</button>
          <button type="button" className="ck-btn" disabled={busy} onClick={actions.stop}>{t.cal_edit_stop}</button>
        </span>
      </div>,
    )
  } else if (count) {
    const free = !editor
    out.push(
      <div key="draft" className="tc-edit is-draft" role="status">
        <span>
          {plural(t, 'cal_edit_draft', count)}
          {status.draft.stale && <> {t.cal_edit_draft_stale}</>}
        </span>
        <span className="tc-edit-actions">
          {status.can_edit && free && (
            <>
              <button type="button" className="ck-btn ck-btn--primary" disabled={busy} onClick={actions.publish}>{t.cal_edit_publish}</button>
              <button type="button" className="ck-btn" disabled={busy} onClick={actions.start}>{t.cal_edit_resume}</button>
            </>
          )}
          <button type="button" className="ck-btn" disabled={busy} onClick={actions.abandon}>{t.cal_edit_abandon}</button>
        </span>
      </div>,
    )
  } else if (status.can_edit && !editor) {
    out.push(
      <div key="start" className="tc-edit is-idle">
        <button type="button" className="ck-btn" disabled={busy} onClick={actions.start}>{t.cal_edit_start}</button>
      </div>,
    )
  }
  if (conflicts?.length) {
    out.push(
      <div key="conflicts" className="tc-edit is-conflict" role="alert">
        <p>{t.cal_edit_conflicts}</p>
        <ul>
          {conflicts.map(c => (
            <li key={c.band}>
              <strong>{c.text || '—'}</strong> : {t[`cal_edit_err_${c.code}`] ?? t.cal_edit_err_generic}
              <button type="button" className="ck-btn" disabled={busy} onClick={() => actions.keepSaved(c.band)}>
                {t.cal_edit_keep_saved}
              </button>
            </li>
          ))}
        </ul>
      </div>,
    )
  }
  if (notice) {
    out.push(
      <p key="notice" className={`ck-banner ck-banner--${notice.tone}`} role={notice.tone === 'warn' ? 'alert' : 'status'}>
        {notice.text}
      </p>,
    )
  }
  return out.length ? <div className="tc-edits">{out}</div> : null
}
