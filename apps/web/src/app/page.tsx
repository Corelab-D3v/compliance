import { Assistant } from "@/features/assistant/components/assistant";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-12">
      <header className="space-y-2">
        <h1 className="font-bold text-3xl tracking-tight">
          Compliance que fala português
        </h1>
        <p className="text-muted">
          Respostas a partir dos documentos oficiais do cenário, sempre com a
          fonte. Quando não houver regra, a dúvida vai para uma pessoa.
        </p>
      </header>
      <Assistant />
    </main>
  );
}
