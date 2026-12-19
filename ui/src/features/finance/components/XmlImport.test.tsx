import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_XML_BYTES, XmlImport } from './XmlImport.tsx';

const xml = (name: string, content = '<c/>') => new File([content], name, { type: 'text/xml' });

function drop(files: File[]) {
  fireEvent.drop(screen.getByText(/Arrastra tus archivos/), { dataTransfer: { files } });
}

describe('XmlImport', () => {
  it('uploads each dropped file in order and lists new, existing, rejected and failed ones', async () => {
    const upload = vi
      .fn()
      .mockResolvedValueOnce({ created: true })
      .mockResolvedValueOnce({ created: false })
      .mockRejectedValueOnce(new Error('El XML no es un CFDI.'));
    const onDone = vi.fn();
    render(<XmlImport label="Facturas" upload={upload} onDone={onDone} />);

    drop([xml('a.xml'), xml('b.XML', '<b/>'), xml('notas.txt'), xml('c.xml', 'x')]);

    await screen.findByText(/c\.xml/);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'a.xml: Nuevo',
      'b.XML: Ya existía',
      'notas.txt: Error: solo se aceptan archivos .xml.',
      'c.xml: Error: El XML no es un CFDI.',
    ]);
    expect(upload.mock.calls).toEqual([['<c/>', 'a.xml'], ['<b/>', 'b.XML'], ['x', 'c.xml']]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('rejects a file over 1 MB without reading or sending it, and reports "Importado" when the API does not say', async () => {
    const upload = vi.fn().mockResolvedValue({});
    render(<XmlImport label="Facturas" upload={upload} onDone={() => {}} />);

    drop([xml('big.xml', 'a'.repeat(MAX_XML_BYTES + 1)), xml('ok.xml')]);

    await screen.findByText(/ok\.xml/);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'big.xml: Error: el archivo pesa más de 1 MB.',
      'ok.xml: Importado',
    ]);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
