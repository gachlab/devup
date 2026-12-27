import { useEffect, useState } from 'react';
import { useStdout } from 'ink';

export interface TerminalSize {
  rows: number;
  columns: number;
}

/** Returns the current terminal size, re-rendering on resize.
 *  Falls back to 40×80 when stdout isn't available (non-TTY mode). */
export function useTerminalSize(): TerminalSize {
  const { stdout } = useStdout();
  const [size, setSize] = useState<TerminalSize>({
    rows: stdout?.rows ?? 40,
    columns: stdout?.columns ?? 80,
  });
  useEffect(() => {
    if (!stdout) return;
    const onResize = () => setSize({
      rows: stdout.rows ?? 40,
      columns: stdout.columns ?? 80,
    });
    stdout.on('resize', onResize);
    return () => { stdout.off('resize', onResize); };
  }, [stdout]);
  return size;
}
