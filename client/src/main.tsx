import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./kyp-base.css";
import "./components/report/FinancialHistoryTimeline.css";

createRoot(document.getElementById("root")!).render(<App />);
