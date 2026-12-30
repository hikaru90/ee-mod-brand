import { unitOf } from '../design/document'
import { socialFormat } from '../social/types'
import { RATE, type Stereo } from './sound/dsp'
import { hearSound } from './sound/hear'
import { mixFilm, type Mixed, type SoundReport } from './sound/mix'
import { peaksOf } from './sound/wav'
import { rollMoment, showMoment, stage } from './stage'
import { countIn, cuesOf, filmSeconds, stageInput } from './timeline'
import { filesOf, type Film, type KitSound, type SoundKit } from './types'

/**
 * A film playing in the page: the same document, moves and mix the finished film is made of, on the sound's
 * clock. No picture is drawn and no file written, so a change is seen and heard within a moment.
 */

export const LISTEN = ['all', 'effects', 'music', 'voice'] as const
export type Listen = (typeof LISTEN)[number]
export type Shown = { film: Film; html: string; kit: SoundKit }
export type Heard = { report: SoundReport; peaks: { music: number[]; voice: number[] } }
export type PlayerEvents = {
  time: (seconds: number) => void
  playing: (on: boolean) => void
  /** The sound as it is now; null while it is being mixed. */
  sound: (heard: Heard | null) => void
  trouble: (err: unknown) => void
}
/** How finely the timeline draws music and voices. */
const PEAKS = 240
/** The picture is shown even when a clip takes longer than this to load. */
const PATIENCE_MS = 2500

const pause = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))

export class FilmPlayer {
  #host: HTMLElement | null = null
  #sizes: ResizeObserver | null = null
  #frame: HTMLIFrameElement | null = null
  /** What the frame on screen was made from, and what its moves found. */
  #picture = ''
  #counts: Record<string, number> = {}
  #film: Film | null = null
  #mixed: Mixed | null = null
  #context: AudioContext | null = null
  #source: AudioBufferSourceNode | null = null
  #listen: Listen = 'all'
  #turn = 0
  #timer: ReturnType<typeof setTimeout> | undefined
  #tick = 0
  #playing = false
  /** Where the film stands, and the sound's clock when it stood there. */
  #at = 0
  #since = 0
  #step = 0

  constructor(
    readonly soundOf: (file: string) => Promise<Stereo | null>,
    readonly tell: PlayerEvents,
  ) {}

  mount(host: HTMLElement): void {
    this.#host = host
    this.#sizes = new ResizeObserver(() => this.#fit())
    this.#sizes.observe(host)
  }
  /** Shows another state of the film where the last one stood. `wait`: someone is still typing. */
  show(next: Shown, wait = 0): void {
    clearTimeout(this.#timer)
    const turn = ++this.#turn
    this.#timer = setTimeout(() => {
      this.#take(next, turn).catch((err: unknown) => {
        if (turn === this.#turn) this.tell.trouble(err)
      })
    }, wait)
  }
  destroy(): void {
    this.#turn++
    clearTimeout(this.#timer)
    cancelAnimationFrame(this.#tick)
    this.#sizes?.disconnect()
    this.#silence()
    this.#frame?.remove()
    void this.#context?.close()
  }

  get #length(): number {
    return this.#film ? filmSeconds(this.#film) : 0
  }
  get #doc(): Document | null {
    return this.#frame?.contentDocument ?? null
  }
  #fit(frame = this.#frame): void {
    if (!this.#host || !frame) return
    frame.style.transform = `scale(${this.#host.clientWidth / frame.offsetWidth})`
  }

  async #take({ film, html, kit }: Shown, turn: number): Promise<void> {
    const picture = JSON.stringify([html, film.bpm, film.cuts.map((c) => [c.id, c.beats, c.moves, 'file' in c.slide ? c.slide.drift : null])])
    if (picture !== this.#picture) {
      const frame = await this.#draw(film, html, turn)
      if (!frame) return
      this.#picture = picture
    }
    this.#film = film
    if (this.#at > this.#length) this.seek(this.#length)
    this.tell.sound(null)
    const cues = cuesOf(film, kit, countIn(film, this.#counts))
    const sounds = new Map(await Promise.all(filesOf(film).map(async (name) => [name, await this.soundOf(name)] as const)))
    if (turn !== this.#turn) return
    const mixed = await mixFilm(film, kit, cues, (name) => sounds.get(name) ?? null)
    if (turn !== this.#turn) return
    this.#mixed = mixed
    this.tell.sound({ report: mixed.report, peaks: { music: peaksOf(mixed.stems.music, PEAKS), voice: peaksOf(mixed.stems.voice, PEAKS) } })
    if (this.#playing) this.#sound()
  }

  /** The new picture is made behind the old one and takes its place when it is ready: nothing flashes. */
  async #draw(film: Film, html: string, turn: number): Promise<HTMLIFrameElement | null> {
    const host = this.#host
    if (!host) return null
    const { width, height } = socialFormat(film.format)
    const frame = document.createElement('iframe')
    // The document's own policy lets nothing in it run (`default-src 'none'`). Without allow-scripts, Safari would
    // not tell us either when a clip has reached its moment, and Chrome would draw a player's buttons over it.
    frame.setAttribute('sandbox', 'allow-same-origin allow-scripts')
    frame.tabIndex = -1
    frame.title = film.name
    frame.style.cssText = `position:absolute;top:0;left:0;border:0;pointer-events:none;transform-origin:0 0;width:${width}px;height:${height}px;visibility:hidden`
    const loaded = new Promise<void>((done) => frame.addEventListener('load', () => done(), { once: true }))
    frame.srcdoc = html
    host.append(frame)
    this.#fit(frame)
    const late = () => {
      if (turn === this.#turn) return false
      frame.remove()
      return true
    }
    await Promise.race([loaded, pause(PATIENCE_MS)])
    if (late()) return null
    const doc = frame.contentDocument!
    await Promise.race([doc.fonts.ready, pause(PATIENCE_MS)])
    if (late()) return null
    this.#counts = stage(stageInput(film, unitOf(film.format)), doc)
    await Promise.race([showMoment(this.#at * 1000, doc), pause(PATIENCE_MS)])
    if (late()) return null
    frame.style.visibility = 'visible'
    this.#frame?.remove()
    this.#frame = frame
    return frame
  }

  async #ready(): Promise<AudioContext> {
    this.#context ??= new AudioContext({ sampleRate: RATE })
    if (this.#context.state !== 'running') await this.#context.resume()
    return this.#context
  }
  #silence(): void {
    this.#source?.stop()
    this.#source?.disconnect()
    this.#source = null
  }
  #sound(): void {
    this.#silence()
    const context = this.#context
    if (!context || !this.#mixed) return
    const heard = this.#listen === 'all' ? this.#mixed.mix : this.#mixed.stems[this.#listen]
    const now = this.#now()
    if (now >= heard.l.length / RATE) return
    const buffer = context.createBuffer(2, heard.l.length, RATE)
    buffer.copyToChannel(heard.l as Float32Array<ArrayBuffer>, 0)
    buffer.copyToChannel(heard.r as Float32Array<ArrayBuffer>, 1)
    this.#source = context.createBufferSource()
    this.#source.buffer = buffer
    this.#source.connect(context.destination)
    this.#source.start(0, now)
  }
  #now(): number {
    return this.#playing && this.#context ? this.#at + this.#context.currentTime - this.#since : this.#at
  }

  async play(): Promise<void> {
    if (this.#playing || !this.#film) return
    const context = await this.#ready()
    if (this.#at >= this.#length - 0.05) this.#at = 0
    this.#since = context.currentTime
    this.#playing = true
    this.tell.playing(true)
    this.#sound()
    const tick = () => {
      if (!this.#playing) return
      const now = this.#now()
      if (now >= this.#length) {
        this.#at = this.#length
        this.#rest()
        return
      }
      // What is heard now left the computer a moment ago (longer with wireless headphones): the picture waits for it.
      const seen = Math.max(0, now - (context.outputLatency || 0))
      if (this.#doc) rollMoment(seen * 1000, this.#doc, true)
      this.tell.time(seen)
      this.#tick = requestAnimationFrame(tick)
    }
    this.#tick = requestAnimationFrame(tick)
  }
  pause(): void {
    if (!this.#playing) return
    this.#at = Math.min(this.#now(), this.#length)
    this.#rest()
  }
  #rest(): void {
    this.#playing = false
    cancelAnimationFrame(this.#tick)
    this.#silence()
    this.tell.playing(false)
    this.#still()
  }
  #still(): void {
    this.tell.time(this.#at)
    if (!this.#doc) return
    rollMoment(this.#at * 1000, this.#doc, false)
    void showMoment(this.#at * 1000, this.#doc)
  }
  seek(seconds: number): void {
    this.#at = Math.max(0, Math.min(seconds, this.#length))
    if (!this.#playing) return this.#still()
    this.#since = this.#context!.currentTime
    this.#sound()
  }
  listen(to: Listen): void {
    this.#listen = to
    if (this.#playing) this.#sound()
  }
  /** One sound of the kit, to hear what it is. */
  async strike(sound: KitSound): Promise<void> {
    hearSound(await this.#ready(), sound, this.#step++)
  }
}
