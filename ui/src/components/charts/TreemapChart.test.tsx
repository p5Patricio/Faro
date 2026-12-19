import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { TreemapChart, type TreemapGroupInput } from './TreemapChart.tsx';

const leaf = (id: string, value: number) => ({
  id,
  label: id,
  value,
  color: 'var(--color-surface-2)',
  ariaLabel: `${id} · Empresa ${id} · +1.00%`,
  meta: null,
});

const GROUPS: TreemapGroupInput<null>[] = [
  { name: 'Tecnología', children: [leaf('AAA', 50), leaf('BBB', 40), leaf('CCC', 30)] },
  { name: 'Salud', children: [leaf('DDD', 20), leaf('EEE', 10)] },
];

function setup() {
  render(<TreemapChart groups={GROUPS} ariaLabel="Mapa" renderTooltip={() => null} />);
  return screen.getAllByRole('button');
}

describe('TreemapChart keyboard navigation', () => {
  it('is a single tab stop with an accessible name per tile', () => {
    const tiles = setup();
    expect(tiles).toHaveLength(5);
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'AAA · Empresa AAA · +1.00%' })).toBeInTheDocument();
  });

  it('moves focus with the arrow keys and keeps one tab stop', async () => {
    const user = userEvent.setup();
    const tiles = setup();
    await user.tab();
    expect(tiles[0]).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(tiles[1]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(tiles[2]).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(tiles[1]).toHaveFocus();
    expect(tiles.filter((tile) => tile.tabIndex === 0)).toEqual([tiles[1]]);
  });

  it('jumps to the first and last tile with Home and End', async () => {
    const user = userEvent.setup();
    const tiles = setup();
    await user.tab();
    await user.keyboard('{End}');
    expect(tiles[tiles.length - 1]).toHaveFocus();
    await user.keyboard('{Home}');
    expect(tiles[0]).toHaveFocus();
  });

  it('leaves the treemap on the next Tab', async () => {
    const user = userEvent.setup();
    render(
      <>
        <TreemapChart groups={GROUPS} ariaLabel="Mapa" renderTooltip={() => null} />
        <button type="button">Después</button>
      </>,
    );
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Después' })).toHaveFocus();
  });
});
