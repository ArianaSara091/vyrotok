import { createFileRoute } from "@tanstack/react-router";
import { CameraScreen } from "@/components/vyro/camera-screen";

export const Route = createFileRoute("/upload")({ component: CameraScreen });
