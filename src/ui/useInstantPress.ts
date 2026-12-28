import { useRef } from 'react';

/**
 * Acts when the finger lands, not when it leaves (about 100 ms sooner). Only for actions without
 * consequence, like changing tab: never to pay, send or delete, and never inside a list that scrolls.
 * `onPress` stays for screen readers, which send nothing else.
 */
export function useInstantPress(act: (key: string) => void) {
  const last = useRef({ key: '', at: 0 });
  return (key: string) => ({
    onPressIn: () => {
      last.current = { key, at: Date.now() };
      act(key);
    },
    onPress: () => {
      const done = last.current.key === key && Date.now() - last.current.at < 1500;
      last.current = { key: '', at: 0 };
      if (!done) act(key);
    },
  });
}
