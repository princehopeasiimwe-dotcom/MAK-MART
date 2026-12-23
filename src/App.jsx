import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import AppRoutes from "./routes/AppRoutes";
import AssistantBubble from "./components/assistant/AssistantBubble";
import AdSplash from "./components/ads/AdSplash";
import "./App.css";

function App() {
  return (
    <BrowserRouter>
      <AdSplash />
      <AuthProvider>
        <CartProvider>
          <AppRoutes />
          <AssistantBubble />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;