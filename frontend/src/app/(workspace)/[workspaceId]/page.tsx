"use client";

import { useEffect } from "react";
import { useRouter, useParams } from "next/navigation";

export default function WorkspaceRootPage() {
  const router = useRouter();
  const params = useParams();

  useEffect(() => {
    router.replace(`/${params.workspaceId}/home`);
  }, [router, params.workspaceId]);

  return null;
}
