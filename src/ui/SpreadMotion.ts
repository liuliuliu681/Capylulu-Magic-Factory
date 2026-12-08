interface SlotMotion {
  lift: number;
  velocity: number;
  pointerX: number;
  pointerY: number;
}

/** Each slot retains its own damped hover offset while its neighbours keep floating. */
export class SpreadMotion {
  readonly slots: SlotMotion[] = Array.from({ length: 3 }, () => ({ lift: 0, velocity: 0, pointerX: 0, pointerY: 0 }));
  hovered: number | null = null;
  private previous = 0;
  private elapsed = 0;

  advance(now: number): number {
    const dt = this.previous ? Math.min(.05, Math.max(0, (now - this.previous) / 1000)) : 1 / 60;
    this.previous = now;
    this.elapsed += dt;
    const rate = 15;
    const damping = Math.exp(-rate * dt);
    this.slots.forEach((slot, index) => {
      const target = this.hovered === index ? 1 : 0;
      const distance = slot.lift - target;
      const tangent = slot.velocity + rate * distance;
      slot.lift = target + (distance + tangent * dt) * damping;
      slot.velocity = (slot.velocity - rate * tangent * dt) * damping;
    });
    return this.elapsed;
  }

  clear(): void {
    this.hovered = null;
    this.previous = this.elapsed = 0;
    this.slots.forEach((slot) => { slot.lift = slot.velocity = slot.pointerX = slot.pointerY = 0; });
  }
}
