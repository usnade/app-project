import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import SubmittalGenerator from "@/pages/SubmittalGenerator";
import { Toaster } from "sonner";

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<SubmittalGenerator />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors />
    </div>
  );
}

export default App;
