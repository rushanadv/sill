/** A bucket that refills steadily: short bursts are fine, a flood is not. */
export class Limit {
  private all = new Map<string, { left: number; at: number }>()
  constructor(
    private burst: number,
    private perSecond: number,
    private most = 5000,
  ) {}
  take(who: string, now = Date.now()) {
    const b = this.all.get(who),
      left = b ? Math.min(this.burst, b.left + ((now - b.at) / 1000) * this.perSecond) : this.burst
    if (!b && this.all.size >= this.most) this.clear(now)
    this.all.delete(who)
    this.all.set(who, { left: left >= 1 ? left - 1 : left, at: now })
    return left >= 1
  }
  private clear(now: number) {
    const full = (this.burst / this.perSecond) * 1000
    for (const [k, b] of this.all) if (now - b.at > full) this.all.delete(k)
    // Still too many: the ones quiet for longest go first
    for (const k of this.all.keys()) {
      if (this.all.size < this.most) break
      this.all.delete(k)
    }
  }
}
