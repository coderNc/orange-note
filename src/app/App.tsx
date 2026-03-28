import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useHydrateSettings, useSettingsStore } from "@/features/settings/settings-store";
import { WorkspacePage } from "@/features/vault/WorkspacePage";
import { useVaultStore } from "@/features/vault/vault-store";

export function App() {
  useHydrateSettings();

  const hydrated = useSettingsStore((state) => state.hydrated);
  const initialize = useVaultStore((state) => state.initialize);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    void initialize();
  }, [hydrated, initialize]);

  return (
    <Routes>
      <Route path="/" element={<WorkspacePage />} />
      <Route path="/workspace" element={<Navigate to="/" replace />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
