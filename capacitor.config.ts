import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

if (!serverUrl) {
  throw new Error("CAPACITOR_SERVER_URL is required and must point to the deployed VyroTok HTTPS app.");
}
if (!serverUrl.startsWith("https://")) {
  throw new Error("CAPACITOR_SERVER_URL must use HTTPS.");
}

const config: CapacitorConfig = {
  appId: "com.vyrotok.app",
  appName: "VyroTok",
  webDir: "www",
  server: {
    url: serverUrl,
    cleartext: false,
    allowNavigation: [new URL(serverUrl).hostname],
  },
  ios: { contentInset: "automatic", backgroundColor: "#000000" },
};
export default config;
