"use client";

import { useEffect, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import { api } from "@/lib/api";
import { useWorkspaceStore } from "@/stores/workspace";

export default function NewPageRedirect() {
  const router = useRouter();
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const creating = useRef(false);
  const currentWs = useWorkspaceStore((s) => s.current);
  const fetchPageTree = useWorkspaceStore((s) => s.fetchPageTree);

  useEffect(() => {
    if (creating.current) return;
    creating.current = true;

    api
      .post<{ id: string }>(`/api/v1/workspaces/${workspaceId}/pages`, {
        title: "Untitled",
      })
      .then((page) => {
        if (currentWs) fetchPageTree(currentWs.id);
        router.replace(`/${workspaceId}/pages/${page.id}`);
      })
      .catch(() => {
        router.replace(`/${workspaceId}/pages`);
      });
  }, [workspaceId, router, currentWs, fetchPageTree]);

  return (
    <div className="flex h-full items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
    </div>
  );
}
