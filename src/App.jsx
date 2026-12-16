import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import AppRoutes from "./routes/AppRoutes";
import AssistantBubble from "./components/assistant/AssistantBubble";
import "./App.css";

function App() {
  return (
    <BrowserRouter>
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