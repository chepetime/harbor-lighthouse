import { describe, expect, it } from 'vitest';
import { elapsed, openCall, type NowEntry } from '@/components/now-running';

describe('NowRunning helpers', () => {
  it('formats elapsed time as m:ss, and h:mm:ss past an hour', () => {
    expect(elapsed(0)).toBe('0:00');
    expect(elapsed(136.9)).toBe('2:16');
    expect(elapsed(3723)).toBe('1:02:03');
    expect(elapsed(-5)).toBe('0:00');
  });
  it('finds the open call since the agent last wrote, never an older one', () => {
    const tool = (call: string, at = 't'): NowEntry => ({
      at,
      kind: 'tool',
      tool: 'Bash',
      input: call,
      call,
    });
    const result = (call: string): NowEntry => ({ at: 't', kind: 'result', ok: true, text: '', call });
    const text: NowEntry = { at: 't', kind: 'text', text: 'next' };
    expect(openCall([tool('a'), result('a')])).toBeUndefined();
    expect(openCall([tool('a'), tool('b'), result('b')])?.call).toBe('a');
    expect(openCall([tool('lost'), text])).toBeUndefined();
    expect(openCall([tool('lost'), text, tool('c')])?.call).toBe('c');
  });
});
