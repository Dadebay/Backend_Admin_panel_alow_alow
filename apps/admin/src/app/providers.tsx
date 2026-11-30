import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createQueryClient } from "@/src/shared/api/query-client";
import { SessionProvider } from "@/src/shared/auth";
import { configureValidationMessages } from "@/src/shared/i18n/validation";
import { I18nProvider } from "@/src/shared/i18n";

configureValidationMessages();

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <SessionProvider>{children}</SessionProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
