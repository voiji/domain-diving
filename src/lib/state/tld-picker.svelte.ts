// TLD selection state — preset toggles + a custom-TLD form that validates
// against DNS before adding (rejects fake endings like .meow).

import { checkTldValid } from '../dns';
import { COMMON_TLDS, EXTRA_TLDS } from '../tlds';

export interface TldPickerOpts {
  onError?: (msg: string | null) => void;
}

export class TldPicker {
  allowed = $state<Set<string>>(new Set(COMMON_TLDS));
  custom = $state<Set<string>>(new Set());
  customInput = $state('');
  customChecking = $state(false);
  expanded = $state(false);

  private onError: (msg: string | null) => void;

  constructor(opts: TldPickerOpts = {}) {
    this.onError = opts.onError ?? (() => {});
  }

  visible = $derived(
    Array.from(
      new Set([
        ...COMMON_TLDS,
        ...(this.expanded ? EXTRA_TLDS : EXTRA_TLDS.filter((t) => this.allowed.has(t))),
        ...this.custom,
      ]),
    ),
  );

  toggle = (tld: string): void => {
    const next = new Set(this.allowed);
    if (next.has(tld)) next.delete(tld);
    else next.add(tld);
    this.allowed = next;
  };

  setAllowed = (next: Set<string>): void => {
    this.allowed = next;
  };

  addCustom = async (): Promise<void> => {
    const t = this.customInput.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
    if (!/^[a-z]{2,}(\.[a-z]{2,})*$/.test(t)) {
      this.onError('TLD must be letters only, each segment 2+ chars (e.g. .de, .co.uk).');
      return;
    }
    this.onError(null);
    this.customChecking = true;
    const valid = await checkTldValid(t);
    this.customChecking = false;
    if (!valid) {
      this.onError(`".${t}" isn't a real TLD — no registry delegation in DNS.`);
      return;
    }
    this.customInput = '';
    this.allowed = new Set(this.allowed).add(t);
    if (
      !(COMMON_TLDS as readonly string[]).includes(t) &&
      !(EXTRA_TLDS as readonly string[]).includes(t)
    ) {
      this.custom = new Set(this.custom).add(t);
    }
  };

  clearCustom = (): void => {
    const next = new Set(this.allowed);
    for (const t of this.custom) next.delete(t);
    this.allowed = next;
    this.custom = new Set();
  };
}
