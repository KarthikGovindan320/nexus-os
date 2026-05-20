"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ChevronLeft,
  Mic,
  Sliders,
  WifiOff,
  Sparkles,
  FileText,
  Video,
  Plus,
  Check,
  CheckSquare,
  Trash2,
  UserPlus,
  X,
  Upload,
  Search,
  Clock,
  MessageSquare,
  Loader2,
  AlertCircle,
  ChevronDown,
  Calendar,
} from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace";
import { useUndoStore } from "@/stores/undo";
import { api } from "@/lib/api";

interface Participant {
  user_id: string;
  role: string;
  display_name: string;
  avatar_color: string;
}

interface AgendaItem {
  id: string;
  text: string;
  completed: boolean;
}

interface ActionItem {
  id: string;
  text: string;
  assignee_user_id?: string;
  completed: boolean;
  converted_task_id?: string;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  speaker: string;
}

interface MetadataEvent {
  type: string;
  name: string;
  speaker?: string;
  text?: string;
  timestamp: number;
  startTime?: number;
  endTime?: number;
  list?: string[];
}

interface Meeting {
  id: string;
  title: string;
  description: string | null;
  mode: string;
  status: string;
  scheduled_at: string;
  ended_at: string | null;
  agenda_items: AgendaItem[];
  action_items: ActionItem[];
  notes: string;
  created_at: string;
  recording_storage_key: string | null;
  recording_file_name: string | null;
  transcript_status: "none" | "processing" | "completed" | "failed";
  transcript_text: string;
  transcript_segments: TranscriptSegment[];
  recording_metadata: MetadataEvent[];
}

const MODE_CONFIG: Record<string, { icon: typeof Video; color: string; bg: string; label: string }> = {
  standup: { icon: Mic, color: "hsl(180 50% 55%)", bg: "hsla(180 50% 55% / 0.15)", label: "Standup" },
  planning: { icon: Sliders, color: "hsl(38 85% 58%)", bg: "hsla(38 85% 58% / 0.15)", label: "Planning" },
  incident: { icon: WifiOff, color: "hsl(0 65% 60%)", bg: "hsla(0 65% 60% / 0.15)", label: "Incident" },
  brainstorm: { icon: Sparkles, color: "var(--accent)", bg: "var(--accent-dim)", label: "Brainstorm" },
  general: { icon: FileText, color: "var(--text-secondary)", bg: "var(--bg-overlay)", label: "General" },
};

export default function MeetingRoomPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.workspaceId as string;
  const meetingId = params.meetingId as string;
  const members = useWorkspaceStore((s) => s.members);
  const undoPush = useUndoStore((s) => s.push);

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [notes, setNotes] = useState("");
  const [agenda, setAgenda] = useState<AgendaItem[]>([]);
  const [actionItems, setActionItems] = useState<ActionItem[]>([]);
  const [newAgenda, setNewAgenda] = useState("");
  const [newAction, setNewAction] = useState("");
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [transcriptStatus, setTranscriptStatus] = useState<string>("none");
  const [transcriptText, setTranscriptText] = useState("");
  const [recordingMetadata, setRecordingMetadata] = useState<MetadataEvent[]>([]);
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [showFullTranscript, setShowFullTranscript] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const metadataInputRef = useRef<HTMLInputElement>(null);
  const [calSyncing, setCalSyncing] = useState(false);
  const [calSynced, setCalSynced] = useState(false);

  const syncToCalendar = async () => {
    setCalSyncing(true);
    try {
      await api.post(`/api/v1/workspaces/${workspaceId}/google-calendar/sync-meeting`, { meeting_id: meetingId });
      setCalSynced(true);
      setTimeout(() => setCalSynced(false), 3000);
    } catch {
    } finally {
      setCalSyncing(false);
    }
  };

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ meeting: Meeting; participants: Participant[] }>(
        `/api/v1/workspaces/${workspaceId}/meetings/${meetingId}`
      );
      setMeeting(data.meeting);
      setParticipants(data.participants);
      setNotes(data.meeting.notes || "");
      setAgenda(Array.isArray(data.meeting.agenda_items) ? data.meeting.agenda_items : []);
      setActionItems(Array.isArray(data.meeting.action_items) ? data.meeting.action_items : []);
      setTranscriptStatus(data.meeting.transcript_status || "none");
      setTranscriptText(data.meeting.transcript_text || "");
      setTranscriptSegments(Array.isArray(data.meeting.transcript_segments) ? data.meeting.transcript_segments : []);
      setRecordingMetadata(Array.isArray(data.meeting.recording_metadata) ? data.meeting.recording_metadata : []);
    } catch {
      router.push(`/${workspaceId}/meetings`);
    }
  }, [workspaceId, meetingId, router]);

  useEffect(() => { load(); }, [load]);

  const save = useCallback((updates: Record<string, unknown>) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      await api.put(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}`, updates);
    }, 600);
  }, [workspaceId, meetingId]);

  const updateNotes = (val: string) => {
    setNotes(val);
    save({ notes: val });
  };

  const toggleAgenda = (id: string) => {
    const next = agenda.map((a) => a.id === id ? { ...a, completed: !a.completed } : a);
    setAgenda(next);
    save({ agenda_items: next });
  };

  const addAgendaItem = () => {
    if (!newAgenda.trim()) return;
    const item: AgendaItem = { id: crypto.randomUUID(), text: newAgenda.trim(), completed: false };
    const next = [...agenda, item];
    setAgenda(next);
    setNewAgenda("");
    save({ agenda_items: next });
  };

  const removeAgendaItem = (id: string) => {
    const next = agenda.filter((a) => a.id !== id);
    setAgenda(next);
    save({ agenda_items: next });
  };

  const toggleActionItem = (id: string) => {
    const item = actionItems.find((a) => a.id === id);
    if (!item) return;
    const newCompleted = !item.completed;
    const next = actionItems.map((a) => a.id === id ? { ...a, completed: newCompleted } : a);
    setActionItems(next);

    // Use dedicated endpoint that also syncs the linked task
    api.post(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/toggle-action-item`, {
      action_item_id: id,
      completed: newCompleted,
    }).catch(() => {});

    const taskLinked = item.converted_task_id && item.converted_task_id !== "";
    undoPush({
      label: `Action item "${item.text}" ${newCompleted ? "completed" : "uncompleted"}${taskLinked ? " (task synced)" : ""}`,
      localUndo: () => {
        setActionItems((prev) => prev.map((a) => a.id === id ? { ...a, completed: !newCompleted } : a));
        api.post(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/toggle-action-item`, {
          action_item_id: id,
          completed: !newCompleted,
        }).catch(() => {});
      },
    });
  };

  const addActionItem = () => {
    if (!newAction.trim()) return;
    const item: ActionItem = { id: crypto.randomUUID(), text: newAction.trim(), completed: false };
    const next = [...actionItems, item];
    setActionItems(next);
    setNewAction("");
    save({ action_items: next });
  };

  const removeActionItem = (id: string) => {
    const next = actionItems.filter((a) => a.id !== id);
    setActionItems(next);
    save({ action_items: next });
  };

  const convertToTask = async (item: ActionItem) => {
    try {
      const task = await api.post<{ id: string; title: string }>(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/convert-action-item`, {
        action_item_id: item.id,
        title: item.text,
        assignee_id: item.assignee_user_id || null,
      });
      setActionItems((prev) =>
        prev.map((a) => a.id === item.id ? { ...a, converted_task_id: task.id } : a)
      );
      undoPush({
        label: `Converted "${item.text}" to task`,
        localUndo: () => {
          // Revert action item locally
          setActionItems((prev) =>
            prev.map((a) => a.id === item.id ? { ...a, converted_task_id: undefined } : a)
          );
          // Delete the created task and remove converted_task_id from JSONB
          api.delete(`/api/v1/workspaces/${workspaceId}/tasks/${task.id}`).catch(() => {});
          // Revert the action_items JSONB to remove converted_task_id
          const reverted = actionItems.map((a) =>
            a.id === item.id ? { ...a, converted_task_id: undefined } : a
          );
          save({ action_items: reverted });
        },
      });
    } catch {}
  };

  const setStatus = async (status: string) => {
    await api.put(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}`, { status });
    setMeeting((prev) => prev ? { ...prev, status } : prev);
  };

  const addParticipant = async (userId: string) => {
    await api.post(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/participants`, { user_id: userId });
    await load();
    setAddingParticipant(false);
  };

  const removeParticipant = async (userId: string) => {
    await api.delete(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/participants/${userId}`);
    setParticipants((prev) => prev.filter((p) => p.user_id !== userId));
  };

  const [audioFileName, setAudioFileName] = useState("");
  const [metaFileName, setMetaFileName] = useState("");

  const onAudioSelected = () => {
    const f = fileInputRef.current?.files?.[0];
    setAudioFileName(f?.name || "");
  };

  const onMetaSelected = () => {
    const f = metadataInputRef.current?.files?.[0];
    setMetaFileName(f?.name || "");
  };

  const uploadRecording = async () => {
    const audioFile = fileInputRef.current?.files?.[0];
    if (!audioFile) return;

    setUploading(true);
    try {
      const form = new FormData();
      form.append("audio", audioFile);
      const metaFile = metadataInputRef.current?.files?.[0];
      if (metaFile) form.append("metadata", metaFile);

      await api.upload(
        `/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/recording`,
        form,
      );
      setTranscriptStatus("processing");
      setAudioFileName("");
      setMetaFileName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (metadataInputRef.current) metadataInputRef.current.value = "";
    } catch {
      setTranscriptStatus("failed");
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    if (transcriptStatus !== "processing") return;
    const interval = setInterval(async () => {
      try {
        const data = await api.get<{
          transcript_status: string;
          transcript_text: string;
          transcript_segments: TranscriptSegment[];
          recording_metadata: MetadataEvent[];
        }>(`/api/v1/workspaces/${workspaceId}/meetings/${meetingId}/transcript`);
        if (data.transcript_status === "completed" || data.transcript_status === "failed") {
          setTranscriptStatus(data.transcript_status);
          setTranscriptText(data.transcript_text || "");
          setTranscriptSegments(Array.isArray(data.transcript_segments) ? data.transcript_segments : []);
          setRecordingMetadata(Array.isArray(data.recording_metadata) ? data.recording_metadata : []);
          clearInterval(interval);
        }
      } catch {}
    }, 5000);
    return () => clearInterval(interval);
  }, [transcriptStatus, workspaceId, meetingId]);

  const formatMs = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const speakerColors: Record<string, string> = {};
  const colorPalette = ["#7c5cfc", "#48bb78", "#f6ad55", "#fc8181", "#63b3ed", "#b794f4", "#f687b3", "#68d391"];
  let colorIdx = 0;
  const getSpeakerColor = (name: string) => {
    if (!speakerColors[name]) {
      const participant = participants.find((p) => p.display_name === name);
      speakerColors[name] = participant?.avatar_color || colorPalette[colorIdx++ % colorPalette.length];
    }
    return speakerColors[name];
  };

  const filteredSegments = transcriptSearch
    ? transcriptSegments.filter(
        (s) =>
          s.text.toLowerCase().includes(transcriptSearch.toLowerCase()) ||
          s.speaker.toLowerCase().includes(transcriptSearch.toLowerCase())
      )
    : transcriptSegments;

  const joinLeaveEvents = recordingMetadata.filter((e) => e.type === "join" || e.type === "leave");

  if (!meeting) return <div style={{ padding: 40, color: "var(--text-secondary)" }}>Loading...</div>;

  const cfg = MODE_CONFIG[meeting.mode] || MODE_CONFIG.general;
  const ModeIcon = cfg.icon;
  const nonParticipantMembers = members.filter((m) => !participants.some((p) => p.user_id === m.user_id));

  return (
    <div className="mt-room">
      {/* Header */}
      <div className="mt-room-head">
        <button className="tb-btn icon" onClick={() => router.push(`/${workspaceId}/meetings`)}>
          <ChevronLeft size={16} />
        </button>
        <div className="mt-icon" style={{ background: cfg.bg, color: cfg.color, width: 32, height: 32 }}>
          <ModeIcon size={14} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 600, fontSize: 17, color: "var(--text-primary)" }}>
            {meeting.title}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {new Date(meeting.scheduled_at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
            {" · "}
            <span className="mt-mode" style={{ background: cfg.bg, color: cfg.color }}>{cfg.label}</span>
            {meeting.status === "live" && (
              <> · <span style={{ color: "var(--success)", fontWeight: 600 }}><span className="mt-live-dot" style={{ display: "inline-block", marginRight: 4 }} /> Live</span></>
            )}
          </div>
        </div>
        <button
          className="tb-btn"
          onClick={syncToCalendar}
          disabled={calSyncing}
          title="Sync to Google Calendar"
          style={{ gap: 5, color: calSynced ? "hsl(142 50% 55%)" : undefined }}
        >
          <Calendar size={13} /> {calSyncing ? "Syncing..." : calSynced ? "Synced!" : "Sync to Calendar"}
        </button>
        {meeting.status === "scheduled" && (
          <button className="tb-btn primary" onClick={() => setStatus("live")}>Start meeting</button>
        )}
        {meeting.status === "live" && (
          <button className="tb-btn" style={{ color: "var(--destructive)" }} onClick={() => setStatus("ended")}>End meeting</button>
        )}
        {meeting.status === "ended" && transcriptStatus === "none" && (
          <a href="#meeting-minutes" className="tb-btn">
            <Upload size={13} /> Upload Recording
          </a>
        )}
      </div>

      {/* Body - 3 columns */}
      <div className="mt-room-body">
        {/* Left: Participants + Agenda */}
        <div className="mt-room-left">
          <div className="mt-room-section-title">
            Participants ({participants.length})
            <button className="tb-btn icon" style={{ marginLeft: "auto" }} onClick={() => setAddingParticipant(!addingParticipant)}>
              <UserPlus size={12} />
            </button>
          </div>
          {addingParticipant && nonParticipantMembers.length > 0 && (
            <div style={{ marginBottom: 10, display: "flex", flexDirection: "column", gap: 2 }}>
              {nonParticipantMembers.map((m) => (
                <button
                  key={m.user_id}
                  className="sb-item"
                  style={{ padding: "4px 8px", fontSize: 12 }}
                  onClick={() => addParticipant(m.user_id)}
                >
                  <span style={{
                    width: 20, height: 20, borderRadius: "50%", background: m.avatar_color || "var(--accent)",
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    fontSize: 10, fontWeight: 600, color: "#fff", marginRight: 6,
                  }}>
                    {m.display_name?.[0]?.toUpperCase() || "?"}
                  </span>
                  {m.display_name}
                </button>
              ))}
            </div>
          )}
          <div className="mt-room-participants">
            {participants.map((p) => (
              <div key={p.user_id} className="mt-participant">
                <span
                  style={{
                    width: 24, height: 24, borderRadius: "50%",
                    background: p.avatar_color || "var(--accent)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 11, fontWeight: 600, color: "#fff", flexShrink: 0,
                  }}
                >
                  {p.display_name?.[0]?.toUpperCase() || "?"}
                </span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 }}>
                  {p.display_name}
                </span>
                {p.role === "organizer" && (
                  <span style={{ fontSize: 10, color: "var(--accent)", fontWeight: 600, textTransform: "uppercase" }}>org</span>
                )}
                {meeting.status === "live" && (
                  <span className="mt-presence-active" title="Active" />
                )}
                <button className="tb-btn icon" style={{ opacity: 0.3, padding: 2 }} onClick={() => removeParticipant(p.user_id)}>
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-room-section-title" style={{ marginTop: 20 }}>Agenda</div>
          <div className="mt-agenda">
            {agenda.map((a) => (
              <label key={a.id} className="mt-agenda-item">
                <input type="checkbox" checked={a.completed} onChange={() => toggleAgenda(a.id)} />
                <span style={{ flex: 1, textDecoration: a.completed ? "line-through" : "none", opacity: a.completed ? 0.5 : 1 }}>{a.text}</span>
                <button className="tb-btn icon" style={{ opacity: 0.3, padding: 2 }} onClick={() => removeAgendaItem(a.id)}>
                  <X size={10} />
                </button>
              </label>
            ))}
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <input
                type="text"
                value={newAgenda}
                onChange={(e) => setNewAgenda(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addAgendaItem(); }}
                placeholder="Add agenda item..."
                className="mt-input"
                style={{ flex: 1, fontSize: 12, padding: "4px 8px" }}
              />
              <button className="tb-btn icon" onClick={addAgendaItem}><Plus size={12} /></button>
            </div>
          </div>
        </div>

        {/* Center: Notes */}
        <div className="mt-room-center">
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 600, margin: "0 0 4px" }}>
            {meeting.title} — Notes
          </h2>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "0 0 20px" }}>
            {new Date(meeting.scheduled_at).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })} · {participants.length} attendees
          </p>
          <textarea
            value={notes}
            onChange={(e) => updateNotes(e.target.value)}
            placeholder="Start typing meeting notes..."
            className="mt-notes"
          />
        </div>

        {/* Right: Action Items */}
        <div className="mt-room-right">
          <div className="mt-room-section-title">
            Action Items ({actionItems.length})
          </div>
          <div className="mt-action-list">
            {actionItems.map((item) => (
              <div key={item.id} className="mt-action-item" style={{ opacity: item.converted_task_id ? 0.5 : 1 }}>
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={() => toggleActionItem(item.id)}
                  style={{ flexShrink: 0 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, lineHeight: 1.4, textDecoration: item.completed ? "line-through" : "none" }}>{item.text}</div>
                  {item.converted_task_id && (
                    <div style={{ fontSize: 10, color: "var(--success)", fontWeight: 600, textTransform: "uppercase", marginTop: 2 }}>
                      <Check size={10} style={{ display: "inline", marginRight: 2 }} /> Converted to task
                    </div>
                  )}
                </div>
                {!item.converted_task_id && (
                  <button
                    className="tb-btn icon"
                    title="Convert to task"
                    onClick={() => convertToTask(item)}
                    style={{ flexShrink: 0 }}
                  >
                    <CheckSquare size={12} />
                  </button>
                )}
                <button
                  className="tb-btn icon"
                  style={{ opacity: 0.3, padding: 2, flexShrink: 0 }}
                  onClick={() => removeActionItem(item.id)}
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
            <input
              type="text"
              value={newAction}
              onChange={(e) => setNewAction(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addActionItem(); }}
              placeholder="Add action item..."
              className="mt-input"
              style={{ flex: 1, fontSize: 12, padding: "4px 8px" }}
            />
            <button className="tb-btn icon" onClick={addActionItem}><Plus size={12} /></button>
          </div>

          <div className="mt-room-section-title" style={{ marginTop: 24 }}>Meeting Info</div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 6 }}>
            <div><span style={{ color: "var(--text-tertiary)" }}>Mode:</span> {cfg.label}</div>
            <div><span style={{ color: "var(--text-tertiary)" }}>Status:</span> {meeting.status}</div>
            <div><span style={{ color: "var(--text-tertiary)" }}>Scheduled:</span> {new Date(meeting.scheduled_at).toLocaleString()}</div>
            {meeting.ended_at && (
              <div><span style={{ color: "var(--text-tertiary)" }}>Ended:</span> {new Date(meeting.ended_at).toLocaleString()}</div>
            )}
          </div>
        </div>
      </div>

      {/* Meeting Minutes Section */}
      <div className="mt-minutes" id="meeting-minutes">
        <div className="mt-minutes-header">
          <MessageSquare size={16} />
          <h3>Meeting Minutes</h3>
          {transcriptStatus === "processing" && (
            <span className="mt-minutes-badge processing">
              <Loader2 size={12} className="spin" /> Processing transcript...
            </span>
          )}
          {transcriptStatus === "completed" && (
            <span className="mt-minutes-badge completed">Transcript ready</span>
          )}
          {transcriptStatus === "failed" && (
            <span className="mt-minutes-badge failed">
              <AlertCircle size={12} /> Transcription failed
            </span>
          )}
        </div>

        {/* Upload Zone — shown when no recording uploaded yet or failed */}
        {(transcriptStatus === "none" || transcriptStatus === "failed") && (
          <div className="mt-upload-zone">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.webm,.ogg,.mp3,.wav"
              style={{ display: "none" }}
              onChange={onAudioSelected}
            />
            <input
              ref={metadataInputRef}
              type="file"
              accept=".json"
              style={{ display: "none" }}
              onChange={onMetaSelected}
            />
            <Upload size={24} style={{ color: "var(--text-tertiary)", marginBottom: 8 }} />
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 4 }}>
              Upload a recording from the NexusOS Chrome extension
            </p>
            <p style={{ fontSize: 11.5, color: "var(--text-tertiary)", marginBottom: 14 }}>
              Select the <code>.webm</code> audio file and optionally the <code>.json</code> metadata file
            </p>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button className="tb-btn" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                <Upload size={13} /> {audioFileName || "Select Audio File (.webm)"}
              </button>
              <button
                className="tb-btn"
                onClick={() => metadataInputRef.current?.click()}
                disabled={uploading}
                style={{ fontSize: 12 }}
              >
                {metaFileName || "+ Metadata (.json, optional)"}
              </button>
            </div>
            {audioFileName && (
              <button
                className="tb-btn primary"
                onClick={uploadRecording}
                disabled={uploading}
                style={{ marginTop: 10 }}
              >
                {uploading ? (<><Loader2 size={13} className="spin" /> Uploading...</>) : "Upload & Transcribe"}
              </button>
            )}
            {transcriptStatus === "failed" && (
              <p style={{ fontSize: 12, color: "var(--destructive)", marginTop: 8 }}>
                Previous transcription failed. Try uploading again.
              </p>
            )}
          </div>
        )}

        {/* Processing state */}
        {transcriptStatus === "processing" && (
          <div className="mt-upload-zone" style={{ borderColor: "hsla(38 85% 58% / 0.3)" }}>
            <Loader2 size={24} className="spin" style={{ color: "hsl(38 85% 58%)", marginBottom: 8 }} />
            <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Transcribing your recording with Whisper...
            </p>
            <p style={{ fontSize: 11.5, color: "var(--text-tertiary)" }}>
              This may take a few minutes depending on recording length.
            </p>
          </div>
        )}

        {/* Attendee Timeline */}
        {joinLeaveEvents.length > 0 && (
          <div className="mt-timeline">
            <div className="mt-room-section-title" style={{ marginBottom: 8 }}>
              <Clock size={12} /> Attendee Timeline
            </div>
            <div className="mt-timeline-events">
              {joinLeaveEvents.map((e, i) => (
                <div key={i} className="mt-timeline-event">
                  <span className="mt-timeline-time">{formatMs(e.timestamp)}</span>
                  <span
                    className="mt-timeline-dot"
                    style={{ background: e.type === "join" ? "var(--success)" : "var(--destructive)" }}
                  />
                  <span className="mt-timeline-name">{e.name}</span>
                  <span className="mt-timeline-action">{e.type === "join" ? "joined" : "left"}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Transcript Viewer */}
        {transcriptStatus === "completed" && transcriptSegments.length > 0 && (
          <>
            <div className="mt-transcript-toolbar">
              <div className="mt-transcript-search">
                <Search size={12} />
                <input
                  type="text"
                  placeholder="Search transcript..."
                  value={transcriptSearch}
                  onChange={(e) => setTranscriptSearch(e.target.value)}
                />
              </div>
              <span style={{ fontSize: 11, color: "var(--text-tertiary)" }}>
                {filteredSegments.length} segment{filteredSegments.length !== 1 ? "s" : ""}
              </span>
            </div>

            <div className="mt-transcript">
              {filteredSegments.map((seg, i) => (
                <div key={i} className="mt-segment">
                  <span className="mt-segment-time">{formatMs(seg.start)}</span>
                  <span
                    className="mt-speaker-badge"
                    style={{ background: `${getSpeakerColor(seg.speaker)}22`, color: getSpeakerColor(seg.speaker) }}
                  >
                    {seg.speaker}
                  </span>
                  <span className="mt-segment-text">{seg.text}</span>
                </div>
              ))}
            </div>

            {/* Full transcript collapsible */}
            <div className="mt-full-transcript">
              <button
                className="mt-full-transcript-toggle"
                onClick={() => setShowFullTranscript(!showFullTranscript)}
              >
                <ChevronDown
                  size={14}
                  style={{ transform: showFullTranscript ? "rotate(180deg)" : "none", transition: "transform 0.15s" }}
                />
                Full Transcript Text
              </button>
              {showFullTranscript && (
                <pre className="mt-full-transcript-text">{transcriptText}</pre>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
