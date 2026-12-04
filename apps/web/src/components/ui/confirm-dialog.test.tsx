import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmDialog } from "./confirm-dialog";

describe("ConfirmDialog", () => {
  const html = renderToStaticMarkup(
    <ConfirmDialog
      open={false}
      title="Encerrar conversa?"
      confirmLabel="Encerrar"
      onConfirm={() => {}}
      onClose={() => {}}
    >
      <p>Os 2 arquivos serão excluídos.</p>
    </ConfirmDialog>,
  );

  it("título e texto ligados ao diálogo para o leitor de tela", () => {
    const labelled = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(html).toContain(`<h2 id="${labelled}"`);
    expect(html).toMatch(
      new RegExp(`id="${described}"[^>]*><p>Os 2 arquivos serão excluídos.`),
    );
    expect(html).toContain(">Encerrar conversa?</h2>");
  });

  it("Cancelar vem antes de Encerrar (o foco começa nele) e nada é submit", () => {
    expect(html.indexOf(">Cancelar<")).toBeLessThan(html.indexOf(">Encerrar<"));
    expect(html).not.toContain('type="submit"');
  });

  it("fechado não aparece aberto no HTML do servidor", () => {
    expect(html).toMatch(/^<dialog(?![^>]*\sopen(=|\s|>))/);
  });
});
