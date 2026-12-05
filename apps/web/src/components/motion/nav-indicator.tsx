"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Pílula do item ativo de um menu, deslizando até o link com
 * `data-nav-item={target}`. É um elemento comum (sem view-transition-name):
 * fica atrás dos links no DOM, então nunca cobre o texto. O pai precisa ser
 * `relative`; o `group/nav` dele recebe `data-pill-ready` quando ela assume o
 * lugar da pílula estática que os links desenham antes da hidratação.
 */
export function NavIndicator({
  target,
  className,
}: {
  target: string | null;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const pill = ref.current;
    const nav = pill?.parentElement;
    if (!pill || !nav) return;
    const link = target
      ? nav.querySelector<HTMLElement>(`[data-nav-item="${target}"]`)
      : null;

    let last = "";
    const place = (animate: boolean) => {
      // Sem alvo, ou alvo escondido (o "Hoje" some no celular): sem pílula
      if (!link || link.offsetWidth === 0) {
        pill.style.opacity = "0";
        last = "";
        return;
      }
      const box = `${link.offsetWidth} ${link.offsetHeight} ${link.offsetLeft} ${link.offsetTop}`;
      // Mesma geometria: não mexe, para não cortar um deslize em curso
      if (box === last) return;
      last = box;
      // Ao reaparecer ou em mudança de tamanho, vai direto, sem deslizar
      const instant = !animate || pill.style.opacity !== "1";
      if (instant) pill.style.transition = "none";
      pill.style.opacity = "1";
      pill.style.width = `${link.offsetWidth}px`;
      pill.style.height = `${link.offsetHeight}px`;
      pill.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`;
      if (instant) {
        pill.getBoundingClientRect();
        pill.style.transition = "";
      }
    };

    place(true);
    nav.dataset.pillReady = "";
    // Menu que rola de lado (abas da equipe no celular): traz o alvo para o meio
    if (link && nav.scrollWidth > nav.clientWidth) {
      const left = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
      nav.scrollLeft = left;
    }
    // Largura muda com a janela, o breakpoint (rótulo vira só ícone), o idioma,
    // a fonte e as contagens. A 1ª chamada do observer pode vir junto com uma
    // dessas mudanças (aba sem renderizar), por isso compara a geometria em
    // vez de pular a chamada.
    const again = () => place(false);
    const ro = new ResizeObserver(again);
    // Todos os itens: um badge que chega num vizinho empurra o alvo sem mudá-lo
    for (const item of nav.querySelectorAll("[data-nav-item]"))
      ro.observe(item);
    ro.observe(nav);
    window.addEventListener("resize", again);
    document.fonts?.ready.then(again);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", again);
    };
  }, [target]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      style={{ opacity: 0 }}
      className={cn(
        "pointer-events-none absolute top-0 left-0 transition-[transform,width,height] duration-200 ease-(--ease-out)",
        className,
      )}
    />
  );
}

/**
 * Link clicado cuja página ainda carrega, para o menu já marcá-lo (pílula e
 * cor) antes do commit. Some quando o pathname muda.
 * shortcut: se a navegação falhar sem mudar o pathname, o alvo fica até o
 * próximo clique; trocar por useLinkStatus se isso incomodar.
 */
export function usePendingHref(pathname: string) {
  const [going, setGoing] = useState<string | null>(null);
  const [seen, setSeen] = useState(pathname);
  // Qualquer troca de página (link, logo, voltar) encerra a espera
  if (seen !== pathname) {
    setSeen(pathname);
    setGoing(null);
  }
  return [going, setGoing] as const;
}
