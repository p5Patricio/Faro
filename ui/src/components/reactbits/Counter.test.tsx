import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Counter from './Counter.tsx';

describe('Counter accessibility', () => {
  it('exposes one readable value and hides the rolling digits', () => {
    const { container } = render(<Counter value={1234.5} format={{ minimumFractionDigits: 1 }} prefix="$" intro={false} />);
    const root = container.firstElementChild as HTMLElement;
    const [readable, rolling, measure] = Array.from(root.children) as HTMLElement[];
    expect(readable).toHaveTextContent('$1,234.5');
    expect(readable).not.toHaveAttribute('aria-hidden');
    expect(rolling).toHaveAttribute('aria-hidden', 'true');
    expect(measure).toHaveAttribute('aria-hidden', 'true');
    expect(root.textContent?.startsWith('$1,234.5')).toBe(true);
  });
});
