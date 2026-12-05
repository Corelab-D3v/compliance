import { describe, expect, it } from "vitest";
import type { ClientFile } from "@/modules/extractions/schemas/index.js";
import { handoffKindOf } from "./handoff-kind.js";

const file = (
	over: Partial<ClientFile> & {
		alertas?: ("instrucao_suspeita" | "possivel_adulteracao")[];
		tipo?: "ficha_cadastral" | "comprovante_endereco";
		legivel?: boolean;
	} = {},
): ClientFile => ({
	filename: "f.pdf",
	status: over.status ?? "lido",
	data:
		over.data === null
			? null
			: {
					tipoDocumento: over.tipo ?? "ficha_cadastral",
					campos: {},
					legivel: over.legivel ?? true,
					alertas: over.alertas ?? [],
				},
});

describe("handoffKindOf", () => {
	it("só existe em abster_e_encaminhar", () => {
		for (const action of ["responder", "manter_fontes", "conversar"] as const)
			expect(
				handoffKindOf(action, [file()], "dossie_completo"),
			).toBeUndefined();
	});

	it("alerta no arquivo força alerta_arquivo, mesmo em encaminhamento do código", () => {
		for (const files of [
			[file({ alertas: ["instrucao_suspeita"] })],
			[file({ alertas: ["possivel_adulteracao"] })],
			[
				file({ status: "ilegivel", legivel: false }),
				file({ status: "ilegivel", legivel: false }),
			],
		]) {
			expect(handoffKindOf("abster_e_encaminhar", files)).toBe(
				"alerta_arquivo",
			);
			expect(
				handoffKindOf("abster_e_encaminhar", files, "dossie_completo"),
			).toBe("alerta_arquivo");
		}
	});

	it("ilegível uma vez só não força alerta_arquivo", () => {
		expect(
			handoffKindOf("abster_e_encaminhar", [
				file({ status: "ilegivel", legivel: false }),
			]),
		).toBe("sem_regra");
	});

	it("dossie_completo e divergencia só com arquivo lido; sem arquivo nunca saem", () => {
		const read = [file()];
		const notRead = [file({ status: "pendente", data: null })];
		for (const k of ["dossie_completo", "divergencia"] as const) {
			expect(handoffKindOf("abster_e_encaminhar", read, k)).toBe(k);
			expect(handoffKindOf("abster_e_encaminhar", notRead, k)).toBe(
				"sem_regra",
			);
			expect(handoffKindOf("abster_e_encaminhar", [], k)).toBe("sem_regra");
		}
		expect(handoffKindOf("abster_e_encaminhar", [], "alerta_arquivo")).toBe(
			"sem_regra",
		);
	});

	it("depende_documento vale sem arquivo; sem sugestão é sem_regra", () => {
		expect(handoffKindOf("abster_e_encaminhar", [], "depende_documento")).toBe(
			"depende_documento",
		);
		expect(handoffKindOf("abster_e_encaminhar", [])).toBe("sem_regra");
	});
});
