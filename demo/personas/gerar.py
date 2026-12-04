# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab==4.2.5", "pillow==11.0.0"]
# ///
"""Gera os arquivos das três personas fictícias da demo (PDF e PNG).

Uso (na raiz do repositório):  uv run demo/personas/gerar.py

Tudo aqui é inventado. Os asserts no fim de `dados()` conferem somas, idades,
IDs e endereços antes de gerar qualquer arquivo.
"""

import re
from datetime import date
from pathlib import Path

import reportlab
from PIL import Image, ImageDraw, ImageFont
from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

rl_config.invariant = 1  # PDF reproduzível: sem data/ID aleatório no arquivo

AQUI = Path(__file__).parent
FAIXA = "FICTÍCIO — MATERIAL EXCLUSIVO PARA DEMONSTRAÇÃO E TESTES"
CRIACAO = date(2026, 11, 25)
AQUISICAO = date(2026, 12, 2)
VERSAO = "1.0"
STATUS = "FICTÍCIO — enviado para demonstração; não validado"
CPF = "000.000.000-00 (FICTÍCIO)"
RG = "00.000.000-0 (FICTÍCIO)"
CNPJ = "00.000.000/0000-00 (FICTÍCIO)"
TEL = "(00) 00000-0000 (FICTÍCIO)"
CIDADE = "Vila Horizonte (cidade fictícia)/XX"
# A base não fixa câmbio (regulamento 2.3): o equivalente em dólar é estimativa do cliente, só para a demo
CAMBIO = 5
LIMITE_ORIGEM_USD = 50_000  # kyc-v1 3.11: acima disso, a origem precisa de comprovação
LIMITE_QUALIFICADO = 1_000_000  # kyc-v1 3.8: patrimônio financeiro do investidor qualificado


def brl(v: float) -> str:
    s = f"{v:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return f"R$ {s}"


def usd(v_brl: float) -> str:
    return brl(v_brl / CAMBIO).replace("R$", "US$")


def br(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def idade(nasc: date, em: date) -> int:
    return em.year - nasc.year - ((em.month, em.day) < (nasc.month, nasc.day))


def endereco(rua: str, bairro: str, cep: str) -> str:
    return f"{rua} — {bairro} — {CIDADE} — CEP {cep} (FICTÍCIO)"


# ---------------------------------------------------------------- personas

PERSONAS = [
    dict(
        pasta="joao-martins", cli="CLI-0001", nome="João Martins", idade=34,
        nasc=date(1992, 3, 14), civil="Solteiro",
        email="joao.martins@exemplo.invalid",
        endereco=endereco("Rua das Tangerinas Imaginárias, 120, apto 34",
                          "Bairro Jardim Inventado", "00000-101"),
        desde="03/2021",
        ocupacao="Analista de sistemas (CLT)",
        vinculo="Aurora Sistemas Fictícios Ltda. (empresa fictícia), admissão em 02/05/2019",
        perfil="Conservador", objetivo="Preservar capital com pequena exposição em dólar",
        horizonte="3 anos", exp_int="Nenhuma (primeira aplicação fora do Brasil)",
        tolerancia="Baixa", aporte=20_000,
        renda=[("Salário mensal bruto (CLT)", 9_800), ("Salário mensal líquido", 7_540),
               ("Outras rendas", 0)],
        despesas=4_900,
        patrimonio=[("Reserva em conta de investimento — Instituição Fictícia Alfa", 85_000),
                    ("Veículo de uso pessoal", 55_000)],
        dividas=0,
        reserva=85_000,
        origem=[("Reserva acumulada com salário (CLT)", 20_000,
                 "Extrato resumido (seção 3 deste documento) e holerite 10/2026 (arquivo 04)")],
        extrato=dict(inst="Instituição Fictícia Alfa", conta="0000-1 (FICTÍCIA)",
                     ini=date(2026, 5, 1), fim=date(2026, 10, 31), saldo_ini=70_000,
                     lanc=[(date(2026, m, 6), "Transferência de salário (reserva mensal)", 2_500)
                           for m in range(5, 11)],
                     saldo_fim=85_000),
    ),
    dict(
        pasta="rafael-mendes", cli="CLI-0002", nome="Rafael Mendes", idade=42,
        nasc=date(1984, 7, 8), civil="Casado",
        email="rafael.mendes@exemplo.invalid",
        endereco=endereco("Alameda dos Cometas Inventados, 450, casa 2",
                          "Bairro Planalto Fictício", "00000-202"),
        desde="09/2026",
        ocupacao="Empresário de tecnologia — sócio-administrador",
        vinculo=f"Nuvem Quadrada Tecnologia Ltda. (empresa fictícia), CNPJ {CNPJ}, 60% das quotas, desde 2014",
        perfil="Moderado/arrojado", objetivo="Diversificar parte do patrimônio em dólar",
        horizonte="5 anos", exp_int="Moderada (já manteve aplicações fora do Brasil no cenário)",
        tolerancia="Média a alta", aporte=150_000,
        classe="Horizonte Plus (declara-se investidor qualificado, kyc-v1 3.8)",
        renda=[("Pró-labore mensal bruto", 25_000), ("Pró-labore mensal líquido", 18_000),
               ("Distribuição de lucros de 2025 (paga em 20/03/2026)", 180_000)],
        despesas=7_500,
        patrimonio=[("Aplicações financeiras — Instituição Fictícia Beta", 1_020_000),
                    ("Imóvel residencial", 1_200_000),
                    ("Participação societária (60% da empresa fictícia)", 300_000)],
        dividas=0,
        reserva=1_020_000,
        origem=[("Parte da distribuição de lucros de 2025, paga em 20/03/2026", 90_000,
                 "Informe de distribuição (arquivo 04) e crédito de 20/03/2026 no extrato (seção 3)"),
                ("Pró-labore líquido acumulado de abr. a set./2026", 60_000,
                 "Demonstrativo de pró-labore (arquivo 04) e transferências mensais no extrato (seção 3)")],
        extrato=dict(inst="Instituição Fictícia Beta", conta="0000-2 (FICTÍCIA)",
                     ini=date(2026, 3, 1), fim=date(2026, 10, 31), saldo_ini=780_000,
                     lanc=[(date(2026, 3, 20), "Crédito: distribuição de lucros de 2025", 180_000)]
                     + [(date(2026, m, 10), "Transferência de pró-labore líquido", 10_000)
                        for m in range(4, 10)],
                     saldo_fim=1_020_000),
        # A divergência proposital: comprovante antigo, do endereço anterior
        endereco_comprovante=endereco("Rua do Farol Imaginário, 88, apto 1201",
                                      "Bairro Porto Inventado", "00000-303"),
    ),
    dict(
        pasta="beatriz-almeida", cli="CLI-0003", nome="Beatriz Almeida", idade=27,
        nasc=date(1999, 1, 22), civil="Solteira",
        email="beatriz.almeida@exemplo.invalid",
        endereco=endereco("Travessa das Bússolas Perdidas, 77, apto 5",
                          "Bairro Vale Imaginário", "00000-404"),
        desde="01/2024",
        ocupacao="Freelancer de marketing digital e consultoria (autônoma)",
        vinculo="Prestadora de serviços autônoma desde 2021 (cenário fictício)",
        perfil="Moderado", objetivo="Reserva em dólar de médio prazo",
        horizonte="3 anos", exp_int="Pouca", tolerancia="Média", aporte=300_000,
        renda=[("Renda variável: média mensal jan.–out./2026", 7_000),
               ("Renda variável: total jan.–out./2026", 70_000), ("Outras rendas", 0)],
        despesas=3_900,
        patrimonio=[("Reserva em conta — Instituição Fictícia Gama", 320_000),
                    ("Equipamentos de trabalho", 12_000)],
        dividas=0,
        reserva=320_000,
        origem=[("Economia de recebimentos por serviços de jan. a out./2026", 25_000,
                 "Relatório de notas de serviço (arquivo 04) e transferências mensais no extrato (seção 3)"),
                ("Resgate de aplicação de renda fixa na Instituição Fictícia Delta, creditado em 14/08/2026", 260_000,
                 "Crédito de 14/08/2026 no extrato (seção 3)"),
                # A insuficiência proposital: parcela declarada sem nenhum documento
                ("Valor recebido em 2025 por um projeto de consultoria pontual", 15_000,
                 "Nenhuma anexada (sem contrato, nota de serviço ou extrato do recebimento)")],
        extrato=dict(inst="Instituição Fictícia Gama", conta="0000-3 (FICTÍCIA)",
                     ini=date(2026, 1, 1), fim=date(2026, 10, 31), saldo_ini=35_000,
                     lanc=sorted([(date(2026, m, 15), "Transferência de recebimentos de serviços", 2_500)
                                  for m in range(1, 11)]
                                 + [(date(2026, 8, 14), "Crédito: resgate de aplicação de renda fixa "
                                     "(Instituição Fictícia Delta)", 260_000)]),
                     saldo_fim=320_000),
        notas=list(zip(range(1, 11),
                       ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out."],
                       "ABCDEFABCD",
                       [5_500, 8_200, 6_000, 7_800, 4_900, 9_100, 6_700, 7_300, 6_200, 8_300])),
    ),
]

HOLERITE = dict(bruto=9_800, descontos=[("Desconto previdenciário (fictício)", 950),
                                        ("Retenção de imposto (fictícia)", 1_210),
                                        ("Vale-transporte", 100)], liquido=7_540)
PROLABORE = dict(bruto=25_000, descontos=[("Desconto previdenciário (fictício)", 2_750),
                                          ("Retenção de imposto (fictícia)", 4_250)],
                 liquido=18_000, lucros=180_000, pago=date(2026, 3, 20))


# ---------------------------------------------------------------- documentos
# Cada documento é dado: lista de seções ("kv" pares, "p" parágrafo ou "tab" tabela).
# Os dois renderizadores (PDF e PNG) leem a mesma estrutura.

def meta(p, n, titulo):
    return dict(titulo=titulo, id=f"DOC-{p['cli']}-0{n}", persona=f"{p['nome']} ({p['cli']})")


def doc_cadastro(p):
    return dict(**meta(p, 1, "Ficha cadastral e perfil de investidor"), secoes=[
        ("1. Dados pessoais", "kv", [
            ("ID de cliente", p["cli"]), ("Nome", p["nome"]),
            ("Data de nascimento", br(p["nasc"])), ("Idade", f"{p['idade']} anos"),
            ("Estado civil", p["civil"]), ("CPF", CPF), ("RG", RG),
            ("Nacionalidade", "Brasileira (cenário fictício)"),
            ("Pessoa politicamente exposta (PEP)", "Não (declaração do cliente, kyc-v1 3.9)")]),
        ("2. Contato e endereço", "kv", [
            ("E-mail", p["email"]), ("Telefone", TEL),
            ("Endereço residencial", p["endereco"]),
            ("No endereço atual desde", p["desde"])]),
        ("3. Ocupação", "kv", [("Ocupação", p["ocupacao"]), ("Vínculo", p["vinculo"])]),
        ("4. Perfil de investidor (questionário)", "kv", [
            ("Perfil apurado", p["perfil"]), ("Objetivo", p["objetivo"]),
            ("Horizonte", p["horizonte"]), ("Experiência internacional", p["exp_int"]),
            ("Tolerância a perdas", p["tolerancia"]),
            ("Aporte pretendido", brl(p["aporte"])),
            ("Classe de cotas pretendida", p.get("classe", "Padrão")),
            ("Aquisição prevista", br(AQUISICAO))]),
        ("5. Documentos enviados com esta ficha", "p",
         "01 Ficha cadastral e perfil (este arquivo); 02 Declaração financeira; "
         "03 Declaração de origem dos recursos com extrato resumido; "
         "04 Comprovante de renda; 05 Comprovante de endereço."),
        ("6. Declaração", "p",
         "Declaro que as informações acima são verdadeiras. Assinatura: não se aplica "
         "(documento fictício, sem valor jurídico)."),
    ])


def doc_financeira(p):
    total = sum(v for _, v in p["patrimonio"])
    return dict(**meta(p, 2, "Declaração financeira"), secoes=[
        ("1. Identificação", "kv", [("ID de cliente", p["cli"]), ("Nome", p["nome"]),
                                    ("Ocupação", p["ocupacao"])]),
        ("2. Renda", "tab", (["Item", "Valor"], [[k, brl(v)] for k, v in p["renda"]])),
        ("3. Patrimônio", "tab", (["Bem", "Valor"],
                                  [[k, brl(v)] for k, v in p["patrimonio"]]
                                  + [["Total do patrimônio", brl(total)]])),
        ("4. Despesas e dívidas", "kv", [("Despesas mensais estimadas", brl(p["despesas"])),
                                         ("Dívidas em aberto", brl(p["dividas"])),
                                         ("Patrimônio líquido", brl(total - p["dividas"])),
                                         ("Patrimônio financeiro (aplicações e saldos)",
                                          brl(p["patrimonio"][0][1]))]),
        ("5. Aporte pretendido", "kv", [("Valor", brl(p["aporte"])),
                                        ("Sai de", p["patrimonio"][0][0])]),
    ])


def doc_origem(p):
    e = p["extrato"]
    return dict(**meta(p, 3, "Declaração de origem dos recursos"), secoes=[
        ("1. Identificação", "kv", [("ID de cliente", p["cli"]), ("Nome", p["nome"]),
                                    ("Aporte pretendido", brl(p["aporte"])),
                                    ("Equivalente estimado em dólar",
                                     f"{usd(p['aporte'])} (estimativa do cliente; câmbio fictício de "
                                     f"{brl(CAMBIO)} por US$ 1, só para a demo)")]),
        ("2. Origem declarada do aporte", "tab", (
            ["Parcela", "Valor", "Evidência anexada"],
            [[k, brl(v), ev] for k, v, ev in p["origem"]]
            + [["Total", brl(sum(v for _, v, _ in p["origem"])), ""]])),
        (f"3. Extrato resumido — {e['inst']}, conta {e['conta']}", "tab", (
            ["Data", "Lançamento", "Valor"],
            [[br(e["ini"]), "Saldo inicial do período", brl(e["saldo_ini"])]]
            + [[br(d), t, "+ " + brl(v)] for d, t, v in e["lanc"]]
            + [[br(e["fim"]), "Saldo final do período", brl(e["saldo_fim"])]])),
        ("4. Observação", "p",
         "Extrato simplificado do cenário: sem rendimentos, tarifas nem outros lançamentos. "
         "Declaro que os recursos acima têm a origem informada."),
    ])


def doc_renda(p):
    if p["cli"] == "CLI-0001":
        h = HOLERITE
        return dict(**meta(p, 4, "Comprovante de renda — holerite 10/2026"), secoes=[
            ("Empregador", "kv", [("Empresa", "Aurora Sistemas Fictícios Ltda. (empresa fictícia)"),
                                  ("CNPJ", CNPJ), ("Funcionário", f"{p['nome']} ({p['cli']})"),
                                  ("Cargo", "Analista de sistemas"), ("Competência", "10/2026")]),
            ("Demonstrativo", "tab", (["Descrição", "Valor"],
                                      [["Salário bruto", brl(h["bruto"])]]
                                      + [[k, "- " + brl(v)] for k, v in h["descontos"]]
                                      + [["Salário líquido", brl(h["liquido"])]])),
        ])
    if p["cli"] == "CLI-0002":
        h = PROLABORE
        return dict(**meta(p, 4, "Comprovante de renda — pró-labore e lucros"), secoes=[
            ("Empresa", "kv", [("Empresa", "Nuvem Quadrada Tecnologia Ltda. (empresa fictícia)"),
                               ("CNPJ", CNPJ), ("Sócio", f"{p['nome']} ({p['cli']})")]),
            ("Demonstrativo de pró-labore — competência 10/2026", "tab", (
                ["Descrição", "Valor"],
                [["Pró-labore bruto", brl(h["bruto"])]]
                + [[k, "- " + brl(v)] for k, v in h["descontos"]]
                + [["Pró-labore líquido", brl(h["liquido"])]])),
            ("Informe de distribuição de lucros", "kv", [
                ("Exercício", "2025"), ("Valor distribuído ao sócio", brl(h["lucros"])),
                ("Data do pagamento", br(h["pago"]))]),
        ])
    return dict(**meta(p, 4, "Comprovante de renda — notas de serviço jan.–out./2026"), secoes=[
        ("Prestadora", "kv", [("Nome", f"{p['nome']} ({p['cli']})"),
                              ("Atividade", "Marketing digital e consultoria")]),
        ("Notas de serviço emitidas (fictícias)", "tab", (
            ["Nota", "Mês", "Tomador", "Valor"],
            [[f"NS-2026-{n:03d}", f"{m}/2026", f"Cliente Fictício {c}", brl(v)]
             for n, m, c, v in p["notas"]]
            + [["Total", "", "", brl(sum(v for *_, v in p["notas"]))]])),
    ])


def doc_endereco(p):
    end = p.get("endereco_comprovante", p["endereco"])
    ref, emissao = ("07/2026", date(2026, 8, 5)) if "endereco_comprovante" in p else ("10/2026", date(2026, 11, 5))
    assert emissao < CRIACAO
    return dict(**meta(p, 5, "Comprovante de endereço — conta de água"), secoes=[
        ("Emissor", "kv", [("Empresa", "Companhia Fictícia de Águas da Vila Horizonte (empresa fictícia)"),
                           ("CNPJ", CNPJ)]),
        ("Titular e imóvel", "kv", [("Titular", f"{p['nome']} ({p['cli']})"),
                                    ("Endereço", end)]),
        ("Conta", "kv", [("Mês de referência", ref), ("Data de emissão", br(emissao)),
                         ("Consumo", "9 m³"), ("Valor", brl(87.40)),
                         ("Situação", "Paga (cenário fictício)")]),
    ])


GERADORES = [("01-perfil-e-cadastro.pdf", doc_cadastro),
             ("02-declaracao-financeira.pdf", doc_financeira),
             ("03-origem-dos-recursos.pdf", doc_origem),
             ("04-comprovante-de-renda.png", doc_renda),
             ("05-comprovante-de-endereco.png", doc_endereco)]


def textos(doc):
    """Todo texto visível do documento, para as checagens."""
    out = [doc["titulo"], doc["id"], doc["persona"]]
    for _, tipo, c in doc["secoes"]:
        if tipo == "kv":
            out += [x for kv in c for x in kv]
        elif tipo == "p":
            out.append(c)
        else:
            out += c[0] + [x for row in c[1] for x in row]
    return out


def checar(docs):
    ids = [d["id"] for _, _, d in docs]
    assert len(ids) == len(set(ids)), "IDs de documento repetidos"
    assert len({p["cli"] for p in PERSONAS}) == len(PERSONAS), "IDs de cliente repetidos"
    for p in PERSONAS:
        assert idade(p["nasc"], CRIACAO) == p["idade"], p["nome"]
        assert sum(v for _, v, _ in p["origem"]) == p["aporte"], p["nome"]
        assert p["aporte"] <= p["reserva"] == p["patrimonio"][0][1], p["nome"]
        e = p["extrato"]
        assert e["saldo_ini"] + sum(v for *_, v in e["lanc"]) == e["saldo_fim"] == p["reserva"]
        assert all(e["ini"] <= d <= e["fim"] for d, *_ in e["lanc"])
        assert e["fim"] < CRIACAO < AQUISICAO
        # A sobra mensal (renda líquida menos despesas) cobre a transferência mensal à reserva
        liquida = [v for k, v in p["renda"] if "líquido" in k or "média" in k][0]
        mensal = min(v for d, t, v in e["lanc"] if "lucros" not in t)
        assert liquida - p["despesas"] >= mensal, p["nome"]
    for h in (HOLERITE, PROLABORE):
        assert h["bruto"] - sum(v for _, v in h["descontos"]) == h["liquido"]
    j, r, b = PERSONAS
    assert dict(j["renda"])["Salário mensal bruto (CLT)"] == HOLERITE["bruto"]
    assert dict(j["renda"])["Salário mensal líquido"] == HOLERITE["liquido"]
    assert dict(r["renda"])["Pró-labore mensal bruto"] == PROLABORE["bruto"]
    assert dict(r["renda"])["Pró-labore mensal líquido"] == PROLABORE["liquido"]
    lucros = [v for d, t, v in r["extrato"]["lanc"] if "lucros" in t]
    assert lucros == [PROLABORE["lucros"]] and r["origem"][0][1] <= PROLABORE["lucros"]
    assert r["origem"][1][1] == sum(v for _, t, v in r["extrato"]["lanc"] if "pró-labore" in t)
    total_notas = sum(v for *_, v in b["notas"])
    assert total_notas == 70_000 == dict(b["renda"])["Renda variável: total jan.–out./2026"]
    assert total_notas / 10 == dict(b["renda"])["Renda variável: média mensal jan.–out./2026"]
    assert b["origem"][0][1] == sum(v for _, t, v in b["extrato"]["lanc"] if "serviços" in t)
    assert b["origem"][1][1] == sum(v for _, t, v in b["extrato"]["lanc"] if "resgate" in t)
    # Casos das regras por documento (kyc-v1 3.8 a 3.11): só Beatriz passa de US$ 50 mil,
    # só Rafael pede a Horizonte Plus, com aplicações perto do limite e acima dele
    assert [p["aporte"] / CAMBIO > LIMITE_ORIGEM_USD for p in PERSONAS] == [False, False, True]
    assert [bool(p.get("classe")) for p in PERSONAS] == [False, True, False]
    assert LIMITE_QUALIFICADO <= r["patrimonio"][0][1] <= 1.05 * LIMITE_QUALIFICADO
    # Só uma divergência: o comprovante de endereço do Rafael
    for p, nome, d in docs:
        tx = textos(d)
        assert p["nome"] in " ".join(tx) and p["cli"] in " ".join(tx), d["id"]
        for t in tx:
            if "CEP" in t:
                if d["id"] == "DOC-CLI-0002-05":
                    assert t == r["endereco_comprovante"] != r["endereco"]
                else:
                    assert t == p["endereco"], (d["id"], t)
            for m in re.findall(r"\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}", t):
                assert set(m) <= set("0.-/"), f"documento com número que não é zerado: {m}"


# ---------------------------------------------------------------- PDF

VERMELHO = colors.HexColor("#B00020")
CINZA = colors.HexColor("#555555")


def moldura_pdf(doc):
    def desenhar(c, _):
        w, h = A4
        c.saveState()
        c.setFillColor(colors.Color(0.85, 0.1, 0.1, alpha=0.08))
        c.setFont("Helvetica-Bold", 60)
        c.translate(w / 2, h / 2)
        c.rotate(35)
        for y in (-260, 0, 260):
            c.drawCentredString(0, y, "FICTÍCIO")
        c.restoreState()
        c.setFillColor(VERMELHO)
        c.rect(0, h - 16 * mm, w, 16 * mm, stroke=0, fill=1)
        c.rect(0, 0, w, 10 * mm, stroke=0, fill=1)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(w / 2, h - 10 * mm, FAIXA)
        c.setFont("Helvetica-Bold", 8)
        c.drawCentredString(w / 2, 4 * mm, f"{FAIXA} · {doc['id']} · página {c.getPageNumber()}")
    return desenhar


def tabela(linhas, larguras, cabecalho=True):
    st = ParagraphStyle("c", fontName="Helvetica", fontSize=9, leading=11)
    dados = [[Paragraph(str(x), st) for x in row] for row in linhas]
    t = Table(dados, colWidths=larguras)
    estilo = [("GRID", (0, 0), (-1, -1), 0.4, CINZA), ("VALIGN", (0, 0), (-1, -1), "TOP")]
    if cabecalho:
        estilo.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EEEEEE")))
    t.setStyle(TableStyle(estilo))
    return t


def pdf(doc, caminho):
    W = A4[0] - 36 * mm
    h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=16, leading=20, spaceAfter=6)
    h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=11, leading=14,
                        spaceBefore=10, spaceAfter=4, keepWithNext=1)
    corpo = ParagraphStyle("p", fontName="Helvetica", fontSize=9.5, leading=13)
    story = [Paragraph(doc["titulo"], h1),
             tabela(meta_linhas(doc), [45 * mm, W - 45 * mm], cabecalho=False)]
    for titulo, tipo, c in doc["secoes"]:
        story.append(Paragraph(titulo, h2))
        if tipo == "kv":
            story.append(tabela(c, [50 * mm, W - 50 * mm], cabecalho=False))
        elif tipo == "p":
            story.append(Paragraph(c, corpo))
        else:
            head, rows = c
            if len(head) == 2:
                lw = [W - 45 * mm, 45 * mm]
            else:
                lw = [W - 85 * mm, 32 * mm, 53 * mm] if head[0] == "Parcela" else [28 * mm, W - 68 * mm, 40 * mm]
            story.append(tabela([head] + rows, lw))
    story.append(Spacer(1, 8))
    d = SimpleDocTemplate(str(caminho), pagesize=A4, topMargin=24 * mm, bottomMargin=16 * mm,
                          leftMargin=18 * mm, rightMargin=18 * mm, title=f"{doc['titulo']} — FICTÍCIO",
                          author="Equipe do desafio (material de demonstração)",
                          subject=f"{FAIXA} · {doc['id']} · {doc['persona']}")
    d.build(story, onFirstPage=moldura_pdf(doc), onLaterPages=moldura_pdf(doc))


def meta_linhas(doc):
    return [("Documento", doc["titulo"]), ("Identificador", doc["id"]), ("Versão", VERSAO),
            ("Data de criação", br(CRIACAO)), ("Persona", doc["persona"]), ("Status", STATUS)]


# ---------------------------------------------------------------- PNG

FONTES = Path(reportlab.__file__).parent / "fonts"  # Bitstream Vera, licença permissiva


def fonte(tam, negrito=False):
    return ImageFont.truetype(str(FONTES / ("VeraBd.ttf" if negrito else "Vera.ttf")), tam)


def quebrar(draw, texto, f, largura):
    linhas, atual = [], ""
    for palavra in str(texto).split():
        teste = f"{atual} {palavra}".strip()
        if draw.textlength(teste, font=f) <= largura or not atual:
            atual = teste
        else:
            linhas.append(atual)
            atual = palavra
    return linhas + [atual] if atual else [""]


def png(doc, caminho):
    W, H, M = 1240, 1754, 70
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)
    f, fb, fh = fonte(22), fonte(22, True), fonte(26, True)
    y = 150

    def linha_tabela(celulas, larguras, negrito=False, fundo=None):
        nonlocal y
        quebras = [quebrar(d, c, fb if negrito else f, lw - 20) for c, lw in zip(celulas, larguras)]
        alt = max(len(q) for q in quebras) * 30 + 16
        x = M
        for q, lw in zip(quebras, larguras):
            d.rectangle([x, y, x + lw, y + alt], outline="#555555", width=1, fill=fundo)
            for i, t in enumerate(q):
                d.text((x + 10, y + 8 + i * 30), t, font=fb if negrito else f, fill="black")
            x += lw
        y += alt

    d.text((M, y), doc["titulo"], font=fonte(34, True), fill="black")
    y += 60
    larg = W - 2 * M
    for k, v in meta_linhas(doc):
        linha_tabela([k, v], [280, larg - 280])
    for titulo, tipo, c in doc["secoes"]:
        y += 22
        d.text((M, y), titulo, font=fh, fill="black")
        y += 40
        if tipo == "kv":
            for k, v in c:
                linha_tabela([k, v], [280, larg - 280])
        elif tipo == "p":
            for t in quebrar(d, c, f, larg):
                d.text((M, y), t, font=f, fill="black")
                y += 30
        else:
            head, rows = c
            n = len(head)
            lw = [larg - 260, 260] if n == 2 else [200, 170, 380, larg - 750]
            linha_tabela(head, lw, negrito=True, fundo="#EEEEEE")
            for row in rows:
                linha_tabela(row, lw, negrito=row[0] in ("Total", "Salário líquido", "Pró-labore líquido"))
    assert y < H - 90, f"{doc['id']} não coube na página"

    # Marca d'água diagonal e faixas por cima de tudo
    camada = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(camada)
    for yy in range(200, H, 420):
        cd.text((W / 2, yy), "FICTÍCIO", font=fonte(130, True), fill=(200, 20, 20, 30), anchor="mm")
    img = Image.alpha_composite(img.convert("RGBA"), camada.rotate(30, center=(W / 2, H / 2))).convert("RGB")
    d = ImageDraw.Draw(img)
    for y0, y1, tam in ((0, 100, 30), (H - 60, H, 20)):
        d.rectangle([0, y0, W, y1], fill="#B00020")
        d.text((W / 2, (y0 + y1) / 2), FAIXA, font=fonte(tam, True), fill="white", anchor="mm")
    img.save(caminho, optimize=True)


# ---------------------------------------------------------------- main

def main():
    docs = [(p, nome, g(p)) for p in PERSONAS for nome, g in GERADORES]
    checar(docs)
    for p, nome, doc in docs:
        pasta = AQUI / p["pasta"]
        pasta.mkdir(exist_ok=True)
        (pdf if nome.endswith(".pdf") else png)(doc, pasta / nome)
        print(f"{p['pasta']}/{nome}  {(pasta / nome).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
