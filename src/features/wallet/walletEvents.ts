// Lecture du flux SSE du wallet : des blocs séparés par une ligne vide.
export const readWalletEvents = (buffer: string): { balances: number[]; rest: string } => {
  const blocks = buffer.split('\n\n');
  const rest = blocks.pop() ?? '';
  const balances: number[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    if (!lines.includes('event: wallet')) continue;
    const data = lines.find((line) => line.startsWith('data: '));
    try {
      const value = data ? (JSON.parse(data.slice(6)) as { balanceCoins?: unknown }).balanceCoins : undefined;
      if (typeof value === 'number') balances.push(value);
    } catch {}
  }
  return { balances, rest };
};
