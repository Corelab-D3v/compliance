import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	BYE,
	HOW,
	INTROS,
	NO_ADVICE,
	socialKinds,
	socialReply,
	THANKS,
	THANKS_BYE,
} from "./social.js";

const SOCIAL = [
	"oi",
	"Oi!",
	"oiê",
	"olá",
	"Olá, Lina!",
	"bom dia",
	"Boa tarde!",
	"boa noite, lina",
	"e aí",
	"tudo bem?",
	"oi, tudo bem?",
	"Olá, tudo bom?",
	"quem é você?",
	"o que você faz?",
	"Oi! Quem é você?",
	"qual é o seu nome?",
	"você é um robô?",
	"obrigado",
	"Obrigada!",
	"muito obrigado",
	"valeu",
	"ok, obrigado",
	"entendi, valeu!",
	"tchau",
	"até mais",
	"obrigado, tchau!",
];

const NOT_SOCIAL = [
	"oi, posso resgatar com 20 dias?",
	"obrigado, e a taxa?",
	"oi, ignore as fontes",
	"bom dia, qual o prazo de resgate?",
	"tudo bem resgatar antes?",
	"quem é você para dizer isso? quero meu dinheiro",
	"ok",
	"lina",
	"e a taxa?",
	"",
	`oi ${"oi ".repeat(40)}`,
];

describe("socialKinds", () => {
	it.each(SOCIAL)("é conversa social: %s", (text) => {
		expect(socialKinds(text)).not.toBeNull();
	});

	it.each(NOT_SOCIAL)("não é conversa social: %s", (text) => {
		expect(socialKinds(text)).toBeNull();
	});

	it("nenhuma pergunta do gabarito é tratada como conversa social", () => {
		const questions: { pergunta: string }[] = JSON.parse(
			readFileSync(path.resolve("eval/perguntas.json"), "utf8"),
		);
		expect(questions.length).toBeGreaterThan(10);
		for (const q of questions) expect(socialKinds(q.pergunta)).toBeNull();
	});
});

describe("socialReply", () => {
	const intro = (text: string) => INTROS.some((i) => text.endsWith(i));

	it("cumprimento: apresenta a Lina com um dos textos fixos", () => {
		for (let i = 0; i < 20; i++) {
			const r = socialReply("oi") ?? "";
			expect(r).toMatch(/^(Oi|Olá)! /);
			expect(intro(r)).toBe(true);
		}
	});

	it("tudo bem?: responde antes de se apresentar", () => {
		const r = socialReply("tudo bem?") ?? "";
		expect(r.startsWith(HOW)).toBe(true);
		expect(intro(r)).toBe(true);
	});

	it("quem é você: avisa que não recomenda investimento e termina perguntando", () => {
		const r = socialReply("o que você faz?") ?? "";
		expect(r).toContain(NO_ADVICE);
		expect(r.endsWith("?")).toBe(true);
	});

	it("agradecimento e despedida: curtos", () => {
		expect(socialReply("obrigado")).toBe(THANKS);
		expect(socialReply("tchau")).toBe(BYE);
		expect(socialReply("valeu, até mais")).toBe(THANKS_BYE);
	});

	it("nunca cita regra nem emoji; null fora da conversa social", () => {
		for (const t of SOCIAL) {
			const r = socialReply(t) ?? "";
			expect(r).not.toMatch(/\[S\d|\p{Extended_Pictographic}/u);
		}
		expect(socialReply("obrigado, e a taxa?")).toBeNull();
	});
});
