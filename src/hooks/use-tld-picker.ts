// TLD selection state — preset toggles + a custom-TLD form that validates
// against DNS before adding (rejects fake endings like .meow).

import { useState } from 'react';
import { COMMON_TLDS, EXTRA_TLDS } from '../lib/tlds';
import { checkTldValid } from '../lib/dns';

export interface TldPicker {
  allowed: Set<string>;
  custom: Set<string>;
  customInput: string;
  customChecking: boolean;
  expanded: boolean;
  visible: string[];
  setAllowed: (next: Set<string>) => void;
  toggle: (tld: string) => void;
  setCustomInput: (s: string) => void;
  setExpanded: (b: boolean) => void;
  addCustom: () => Promise<void>;
  clearCustom: () => void;
}

export function useTldPicker(opts?: { onError?: (msg: string | null) => void }): TldPicker {
  const onError = opts?.onError ?? (() => {});
  const [allowed, setAllowed] = useState<Set<string>>(new Set(COMMON_TLDS));
  const [custom, setCustom] = useState<Set<string>>(new Set());
  const [customInput, setCustomInput] = useState('');
  const [customChecking, setCustomChecking] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const visible = Array.from(new Set([
    ...COMMON_TLDS,
    ...(expanded ? EXTRA_TLDS : EXTRA_TLDS.filter((t) => allowed.has(t))),
    ...custom,
  ]));

  const toggle = (tld: string) => setAllowed((prev) => {
    const next = new Set(prev);
    if (next.has(tld)) next.delete(tld); else next.add(tld);
    return next;
  });

  const addCustom = async (): Promise<void> => {
    const t = customInput.trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
    if (!/^[a-z]{2,}(\.[a-z]{2,})*$/.test(t)) {
      onError('TLD must be letters only, each segment 2+ chars (e.g. .de, .co.uk).');
      return;
    }
    onError(null);
    setCustomChecking(true);
    const valid = await checkTldValid(t);
    setCustomChecking(false);
    if (!valid) {
      onError(`".${t}" isn't a real TLD — no registry delegation in DNS.`);
      return;
    }
    setCustomInput('');
    setAllowed((prev) => new Set(prev).add(t));
    if (!(COMMON_TLDS as readonly string[]).includes(t) && !(EXTRA_TLDS as readonly string[]).includes(t)) {
      setCustom((prev) => new Set(prev).add(t));
    }
  };

  const clearCustom = () => {
    setAllowed((prev) => {
      const next = new Set(prev);
      custom.forEach((t) => next.delete(t));
      return next;
    });
    setCustom(new Set());
  };

  return {
    allowed, custom, customInput, customChecking, expanded, visible,
    setAllowed, toggle, setCustomInput, setExpanded, addCustom, clearCustom,
  };
}
