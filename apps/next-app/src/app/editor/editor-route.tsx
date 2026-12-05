"use client";
import { useParams } from "next/navigation";
import Editor from "./editor";

export default function EditorRoute({ ui }: { ui?: "v2" }) {
  const params = useParams<{ projectId?: string }>();
  return <Editor projectId={params.projectId} ui={ui} />;
}
