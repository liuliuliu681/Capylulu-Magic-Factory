export type MachineState =
  | 'IDLE'
  | 'COIN_INSERT'
  | 'COIN_ROLLING'
  | 'MAGIC_CHARGING'
  | 'MAGIC_BURST'
  | 'COMPLETE'
  | 'RESETTING';

export interface DrawLifecyclePayload {
  runId: number;
  timestamp: number;
}

export interface CardRevealPayload extends DrawLifecyclePayload {
  anchorWorldPos: [number, number, number];
  cardBounds: { width: number; height: number; riseHeight: number };
}

export interface StateChangePayload {
  from: MachineState;
  to: MachineState;
  runId: number;
}

export interface MagicFactoryEvents {
  onDrawStart: DrawLifecyclePayload;
  onMagicChargeStart: DrawLifecyclePayload;
  onCardReveal: CardRevealPayload;
  onDrawAnimationComplete: DrawLifecyclePayload;
  onMachineReset: DrawLifecyclePayload;
  stateChange: StateChangePayload;
}

export type MagicFactoryEventName = keyof MagicFactoryEvents;
type Listener<K extends MagicFactoryEventName> = (payload: MagicFactoryEvents[K]) => void;

/**
 * Typed publish/subscribe EventBus decoupling machine animation & VFX
 * from future Capylulu & Flash Card business modules.
 */
export class EventBus {
  private listeners = new Map<MagicFactoryEventName, Set<Listener<never>>>();

  on<K extends MagicFactoryEventName>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => this.off(event, fn);
  }

  off<K extends MagicFactoryEventName>(event: K, fn: Listener<K>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(fn as Listener<never>);
  }

  emit<K extends MagicFactoryEventName>(event: K, payload: MagicFactoryEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        (fn as Listener<K>)(payload);
      } catch (err) {
        console.error(`[EventBus] listener error on "${event}":`, err);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
