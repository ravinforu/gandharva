import { Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/Sidebar";
import { ProjectProvider } from "./context/ProjectContext";
import { AnalyzePage } from "./pages/AnalyzePage";
import { CreatePage } from "./pages/CreatePage";
import { DashboardPage } from "./pages/DashboardPage";
import { DawPage } from "./pages/DawPage";
import { ExportPage } from "./pages/ExportPage";
import { MixerPage } from "./pages/MixerPage";
import { ModelsPage } from "./pages/ModelsPage";
import { RagaPage } from "./pages/RagaPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StudioPage } from "./pages/StudioPage";
import { TalaPage } from "./pages/TalaPage";

function App() {
  return (
    <ProjectProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 p-6">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/create" element={<CreatePage />} />
            <Route path="/analyze" element={<AnalyzePage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/mixer" element={<MixerPage />} />
            <Route path="/models" element={<ModelsPage />} />
            <Route path="/daw" element={<DawPage />} />
            <Route path="/export" element={<ExportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/raga" element={<RagaPage />} />
            <Route path="/tala" element={<TalaPage />} />
          </Routes>
        </main>
      </div>
    </ProjectProvider>
  );
}

export default App;
