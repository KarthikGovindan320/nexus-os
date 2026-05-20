import Dexie, { type EntityTable } from "dexie";

interface LocalPage {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  title: string;
  icon: string;
  content_type: string;
  content: unknown;
  cover_url: string | null;
  sort_order: number;
  is_favorite: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  synced_at: string | null;
  dirty: boolean;
}

interface LocalTask {
  id: string;
  workspace_id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee_id: string | null;
  due_date: string | null;
  labels: string[];
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  synced_at: string | null;
  dirty: boolean;
}

interface LocalNotification {
  id: string;
  workspace_id: string;
  type: string;
  title: string;
  body: string;
  actor_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  read: boolean;
  created_at: string;
}

interface LocalAIMessage {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  context_page_ids: string[];
  created_at: string;
}

interface OperationLog {
  id?: number;
  workspace_id: string;
  entity_type: string;
  entity_id: string;
  operation: string;
  payload: unknown;
  timestamp: string;
  synced: boolean;
}

interface PendingSync {
  id?: number;
  workspace_id: string;
  entity_type: string;
  entity_id: string;
  operation: "create" | "update" | "delete";
  payload: unknown;
  created_at: string;
  retry_count: number;
}

class NexusDB extends Dexie {
  pages!: EntityTable<LocalPage, "id">;
  tasks!: EntityTable<LocalTask, "id">;
  notifications!: EntityTable<LocalNotification, "id">;
  aiMessages!: EntityTable<LocalAIMessage, "id">;
  operations!: EntityTable<OperationLog, "id">;
  pendingSync!: EntityTable<PendingSync, "id">;

  constructor() {
    super("nexusos");

    this.version(1).stores({
      pages: "id, workspace_id, parent_id, [workspace_id+is_deleted], [workspace_id+is_favorite], updated_at, dirty",
      tasks: "id, workspace_id, status, assignee_id, [workspace_id+status], updated_at, dirty",
      notifications: "id, workspace_id, [workspace_id+read], created_at",
      aiMessages: "id, conversation_id, created_at",
      operations: "++id, workspace_id, [entity_type+entity_id], timestamp, synced",
      pendingSync: "++id, workspace_id, [entity_type+entity_id], created_at",
    });
  }
}

export const db = new NexusDB();

export async function getUnsyncedChanges(workspaceId: string): Promise<PendingSync[]> {
  return db.pendingSync.where("workspace_id").equals(workspaceId).sortBy("created_at");
}

export async function markSynced(syncId: number): Promise<void> {
  await db.pendingSync.delete(syncId);
}

export async function queueSync(
  workspaceId: string,
  entityType: string,
  entityId: string,
  operation: "create" | "update" | "delete",
  payload: unknown,
): Promise<void> {
  await db.pendingSync.add({
    workspace_id: workspaceId,
    entity_type: entityType,
    entity_id: entityId,
    operation,
    payload,
    created_at: new Date().toISOString(),
    retry_count: 0,
  });
}

export type { LocalPage, LocalTask, LocalNotification, LocalAIMessage, OperationLog, PendingSync };
