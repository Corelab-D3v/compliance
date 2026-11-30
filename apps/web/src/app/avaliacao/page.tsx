import type { Metadata } from "next";
import { EvaluationPage } from "@/features/evaluation/components/evaluation-page";

export const metadata: Metadata = {
  title: "Como a Lina foi avaliada · Compliance que fala português",
  description:
    "Resultado das rodadas de avaliação do assistente contra o gabarito público.",
};

export default function Avaliacao() {
  return <EvaluationPage />;
}
