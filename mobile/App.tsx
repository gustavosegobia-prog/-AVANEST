import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Casca } from "./src/Casca";

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Casca />
    </SafeAreaProvider>
  );
}
