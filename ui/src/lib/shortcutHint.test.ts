import { describe, expect, it } from 'vitest';
import { isApplePlatform, shortcutHint } from './shortcutHint.ts';

const nav = (platform: string, uaPlatform?: string) =>
  ({ platform, userAgentData: uaPlatform === undefined ? undefined : { platform: uaPlatform } }) as unknown as Navigator;

describe('shortcutHint', () => {
  it('uses ⌘ on Apple platforms', () => {
    expect(isApplePlatform(nav('MacIntel'))).toBe(true);
    expect(shortcutHint('K', nav('MacIntel'))).toBe('⌘ K');
  });

  it('uses Ctrl elsewhere', () => {
    expect(shortcutHint('K', nav('Win32'))).toBe('Ctrl K');
    expect(shortcutHint('K', nav('Linux x86_64'))).toBe('Ctrl K');
  });

  it('prefers userAgentData.platform over navigator.platform', () => {
    expect(shortcutHint('K', nav('', 'macOS'))).toBe('⌘ K');
    expect(shortcutHint('K', nav('MacIntel', 'Windows'))).toBe('Ctrl K');
  });
});
