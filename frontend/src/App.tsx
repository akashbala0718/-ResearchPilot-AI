import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { SessionProvider } from "./context/SessionContext";
import { AskPage } from "./pages/AskPage";
import { ContradictionsPage } from "./pages/ContradictionsPage";
import { CorpusPage } from "./pages/CorpusPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DiscoverPage } from "./pages/DiscoverPage";
import { GapsPage } from "./pages/GapsPage";
import { InvestigatePage } from "./pages/InvestigatePage";
import { ReportPage } from "./pages/ReportPage";
import { VerifyPage } from "./pages/VerifyPage";

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="discover" element={<DiscoverPage />} />
            <Route path="corpus" element={<CorpusPage />} />
            <Route path="ask" element={<AskPage />} />
            <Route path="verify" element={<VerifyPage />} />
            <Route path="contradictions" element={<ContradictionsPage />} />
            <Route path="gaps" element={<GapsPage />} />
            <Route path="investigate" element={<InvestigatePage />} />
            <Route path="report" element={<ReportPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  );
}

export default App;
