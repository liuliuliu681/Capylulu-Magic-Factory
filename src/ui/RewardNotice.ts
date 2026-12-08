import type { CardRarity } from '../cards/types';
import './reward-notice.css';

export class RewardNotice {
  private readonly root = document.createElement('div');
  private readonly text = document.createElement('span');
  private animation?: Animation;
  enabled = true;

  constructor(parent: HTMLElement) {
    this.root.className = 'reward-notice';
    this.root.setAttribute('role', 'status');
    this.root.append(this.text);
    parent.append(this.root);
  }

  show(rarity: CardRarity, phase: 'omen' | 'reveal', reducedMotion: boolean): void {
    if (!this.enabled || rarity === 'R') return;
    this.clear();
    this.root.dataset.rarity = rarity;
    this.root.dataset.phase = phase;
    this.text.textContent = phase === 'omen'
      ? rarity === 'UR' ? '幻梦降临' : '星光降临'
      : rarity === 'UR' ? '幻梦秘藏 · UR' : '星光典藏 · XR';
    const start = reducedMotion ? {} : { translate: '0 6px', scale: '.96' };
    const end = reducedMotion ? {} : { translate: '0 -3px' };
    const active = this.root.animate([
      { opacity: 0, ...start },
      { opacity: 1, translate: '0 0', scale: '1', offset: .17 },
      { opacity: 1, offset: .72 },
      { opacity: 0, ...end }
    ], { duration: phase === 'omen' ? 1150 : 1320, easing: 'ease-out' });
    this.animation = active;
    active.onfinish = () => this.clear();
  }

  clear(): void {
    if (this.animation) {
      this.animation.onfinish = null;
      this.animation.cancel();
    }
    this.animation = undefined;
    this.text.textContent = '';
  }
}
