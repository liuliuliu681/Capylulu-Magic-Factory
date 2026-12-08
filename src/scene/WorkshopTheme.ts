export type WorkshopThemeName = 'day' | 'night';

export class WorkshopTheme {
  private blend = 0;
  name: WorkshopThemeName = 'day';

  select(name: WorkshopThemeName, immediate: boolean): void {
    this.name = name;
    if (immediate) this.blend = name === 'night' ? 1 : 0;
  }

  advance(dt: number): number {
    const direction = this.name === 'night' ? 1 : -1;
    this.blend = Math.min(1, Math.max(0, this.blend + direction * dt / 3.15));
    const t = this.blend;
    return t * t * (3 - 2 * t);
  }
}
