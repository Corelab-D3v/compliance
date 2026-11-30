import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatPage } from "@/features/assistant/components/chat-page";

export const metadata: Metadata = { title: "Chat" };

export default function Page() {
  return (
    <Suspense>
      <ChatPage />
    </Suspense>
  );
}
