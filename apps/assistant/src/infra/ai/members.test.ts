import { describe, expect, it } from "vitest";
import {
	buildEnsemble,
	defaultMembers,
	ensembleFromEnv,
	parseMembers,
} from "./members.js";

describe("ENSEMBLE_MEMBERS", () => {
	it("lê fornecedor, modelo e temperatura opcional", () => {
		expect(
			parseMembers(
				" nvidia:nvidia/nemotron-x , gemini:gemini-2.5-flash@0,nvidia:outro@0.7",
			),
		).toEqual([
			{ provider: "nvidia", model: "nvidia/nemotron-x" },
			{ provider: "gemini", model: "gemini-2.5-flash", temperature: 0 },
			{ provider: "nvidia", model: "outro", temperature: 0.7 },
		]);
	});

	it("membro malformado é erro", () => {
		expect(() => parseMembers("openai:gpt")).toThrow(/membro inválido/);
		expect(() => parseMembers("nvidia:")).toThrow(/membro inválido/);
	});

	const nvidia = { apiKey: "k", baseUrl: "http://nvidia.test" };

	it("padrão: Nemotron, Gemini e Nemotron com outra temperatura (rótulos distintos)", () => {
		const { members, skipped } = buildEnsemble({
			spec: defaultMembers("nvidia/nemotron-x", "gemini-2.5-flash"),
			timeoutS: 5,
			nvidia,
			geminiApiKey: "g",
		});
		expect(skipped).toEqual([]);
		expect(members?.map((m) => m.model)).toEqual([
			"nvidia/nemotron-x",
			"gemini-2.5-flash@0",
			"nvidia/nemotron-x@0.7",
		]);
	});

	it("membro sem chave fica de fora; com menos de 2, não há ensemble", () => {
		const twoLeft = buildEnsemble({
			spec: defaultMembers("n", "g"),
			timeoutS: 5,
			nvidia,
		});
		expect(twoLeft.skipped).toEqual(["gemini:g"]);
		expect(twoLeft.members).toHaveLength(2);

		const none = buildEnsemble({
			spec: defaultMembers("n", "g"),
			timeoutS: 5,
			nvidia: null,
			geminiApiKey: "g",
		});
		expect(none.members).toBeNull();
	});
});

describe("ensembleFromEnv", () => {
	it("ENSEMBLE_MEMBERS vazio usa o padrão", () => {
		const { members } = ensembleFromEnv(
			{
				ENSEMBLE_MEMBERS: "",
				AI_CHAT_MODEL: "n",
				AI_GEMINI_MODEL: "g",
				AI_TIMEOUT_S: 5,
				GEMINI_API_KEY: "k",
			},
			{ apiKey: "k", baseUrl: "http://nvidia.test" },
		);
		expect(members?.map((m) => m.model)).toEqual(["n", "g@0", "n@0.7"]);
	});
});
