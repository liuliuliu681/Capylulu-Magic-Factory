// Weights describe completed startup work, not the percentage of all game bytes.
const tasks = {
  code: 8, runtime: 12, orchard: 16, village: 5, lulu: 15, crown: 4, pod: 5, moon: 2,
  catalog: 6, cardBacks: 10, firstFrame: 17
};

export type StartupTask = keyof typeof tasks;

export class StartupProgress {
  private readonly progress = new Map<StartupTask, number>();
  private readonly active = new Map<StartupTask, string>();
  private lastPercent = -1;

  constructor(readonly signal: AbortSignal, private readonly update: (percent: number, message: string) => void) {}

  done(task: StartupTask): void {
    performance.mark(`workshop:task:${task}`);
    this.report(task, 1);
  }

  pending(): string {
    return [...this.active.values()].join('、') || '入口模块或首帧渲染';
  }

  async run<T>(task: StartupTask, detail: string, work: (download: (fraction: number) => void) => Promise<T>): Promise<T> {
    this.active.set(task, detail);
    try {
      this.signal.throwIfAborted();
      const result = await work((fraction) => this.report(task, Math.min(.8, fraction * .8)));
      this.signal.throwIfAborted();
      this.done(task);
      return result;
    } catch (error) {
      throw new Error(`${detail}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    } finally {
      this.active.delete(task);
    }
  }

  private report(task: StartupTask, fraction: number): void {
    if (this.signal.aborted || fraction <= (this.progress.get(task) ?? 0)) return;
    this.progress.set(task, fraction);
    const steps = Object.keys(tasks) as StartupTask[];
    const percent = Math.floor(steps.reduce((sum, key) => sum + tasks[key] * (this.progress.get(key) ?? 0), 0));
    if (percent === this.lastPercent && fraction !== 1) return;
    this.lastPercent = percent;
    const next = steps.find((key) => this.progress.get(key) !== 1);
    const message = next === undefined ? '工坊准备就绪！' :
      next === 'code' || next === 'runtime' ? '正在准备快乐魔法……' :
        next === 'catalog' || next === 'cardBacks' ? '正在整理收藏卡牌……' :
          next === 'firstFrame' ? '正在点亮魔法星光……' : '正在搭建童话工坊……';
    this.update(percent, message);
  }
}
