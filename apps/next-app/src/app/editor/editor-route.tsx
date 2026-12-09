"use client";
import { useParams } from "next/navigation";
import Editor from "./editor";

export default function EditorRoute({ ui, canvas }: { ui?: "v2"; canvas?: boolean }) {
  const params = useParams<{ projectId?: string }>();
  return <Editor projectId={params.projectId} ui={ui} canvas={canvas} />;
}
