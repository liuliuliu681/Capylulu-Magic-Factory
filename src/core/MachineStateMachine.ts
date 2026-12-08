import { EventBus, MachineState } from './EventBus';

const VALID_TRANSITIONS: Record<MachineState, readonly MachineState[]> = {
  IDLE: ['COIN_INSERT', 'COIN_ROLLING', 'MAGIC_CHARGING', 'MAGIC_BURST'],
  COIN_INSERT: ['COIN_ROLLING', 'COMPLETE', 'RESETTING', 'IDLE'],
  COIN_ROLLING: ['MAGIC_CHARGING', 'COMPLETE', 'RESETTING', 'IDLE'],
  MAGIC_CHARGING: ['MAGIC_BURST', 'COMPLETE', 'RESETTING', 'IDLE'],
  MAGIC_BURST: ['COMPLETE', 'RESETTING', 'IDLE'],
  COMPLETE: ['RESETTING', 'COIN_INSERT', 'IDLE'],
  RESETTING: ['IDLE']
};

/**
 * Deterministic state machine guarding the 7-stage performance flow.
 * Prevents duplicate clicks, invalid state jumps, and stale timer leaks via runId.
 */
export class MachineStateMachine {
  private current: MachineState = 'IDLE';
  private runId = 0;

  constructor(private readonly bus: EventBus) {}

  get state(): MachineState {
    return this.current;
  }

  get activeRunId(): number {
    return this.runId;
  }

  isIdle(): boolean {
    return this.current === 'IDLE';
  }

  isRunning(): boolean {
    return (
      this.current === 'COIN_INSERT' ||
      this.current === 'COIN_ROLLING' ||
      this.current === 'MAGIC_CHARGING' ||
      this.current === 'MAGIC_BURST'
    );
  }

  canStartDraw(): boolean {
    return this.current === 'IDLE' || this.current === 'COMPLETE';
  }

  beginNewRun(): number {
    this.runId += 1;
    return this.runId;
  }

  invalidateRun(): number {
    this.runId += 1;
    return this.runId;
  }

  transition(next: MachineState): boolean {
    if (this.current === next) return true;
    const allowed = VALID_TRANSITIONS[this.current];
    if (!allowed.includes(next)) {
      console.warn(`[StateMachine] Blocked illegal transition ${this.current} -> ${next}`);
      return false;
    }
    const prev = this.current;
    this.current = next;
    this.bus.emit('stateChange', {
      from: prev,
      to: next,
      runId: this.runId
    });
    return true;
  }

  forceIdle(): void {
    const prev = this.current;
    this.runId += 1;
    this.current = 'IDLE';
    if (prev !== 'IDLE') {
      this.bus.emit('stateChange', {
        from: prev,
        to: 'IDLE',
        runId: this.runId
      });
    }
  }
}
