import { tidy, type Room } from './room'
/**
 * All a shared service has to do: change one room without two changes crossing, and tell everyone
 * who is watching it. Nothing else in the app knows where rooms are kept.
 */
export interface RoomStore {
  /** The change is given null when there is no such room, and returns null to remove it. */
  change<T>(id: string, change: (room: Room | null) => [Room | null, T]): Promise<T>
  watch(id: string, tell: (room: Room | null) => void): Promise<() => void>
}
export class RoomsFull extends Error {}
/** Keeps rooms in this process. Right for one server, and gone when it restarts. */
export class MemoryRooms implements RoomStore {
  private rooms = new Map<string, Room>()
  private watchers = new Map<string, Set<(room: Room | null) => void>>()
  private swept = 0
  constructor(
    private most = 500,
    private now = () => Date.now(),
  ) {}
  get size() {
    return this.rooms.size
  }
  async change<T>(id: string, change: (room: Room | null) => [Room | null, T]) {
    this.sweep()
    const was = this.rooms.get(id) ?? null,
      kept = was && tidy(was, this.now()),
      [next, answer] = change(kept)
    if (!was && next && this.rooms.size >= this.most) throw new RoomsFull()
    this.put(id, was, next)
    return answer
  }
  async watch(id: string, tell: (room: Room | null) => void) {
    const all = this.watchers.get(id) ?? new Set()
    this.watchers.set(id, all.add(tell))
    return () => {
      all.delete(tell)
      if (!all.size && this.watchers.get(id) === all) this.watchers.delete(id)
    }
  }
  private put(id: string, was: Room | null, next: Room | null) {
    if (next) this.rooms.set(id, next)
    else this.rooms.delete(id)
    if (was?.rev !== next?.rev) for (const tell of [...(this.watchers.get(id) ?? [])]) tell(next)
  }
  private sweep() {
    const now = this.now()
    if (now - this.swept < 60_000) return
    this.swept = now
    for (const [id, room] of this.rooms) this.put(id, room, tidy(room, now))
  }
}
