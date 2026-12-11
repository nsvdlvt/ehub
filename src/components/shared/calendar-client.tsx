"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils/cn";
import { toast } from "sonner";

export interface UnifiedCalendarEvent {
  id: string;
  source: "assignment_start" | "assignment_due" | "personal" | "completed";
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  classId: string | null;
  className: string | null;
  eventType: string;
  color: string;
  href: string | null;
  isCompleted?: boolean;
  canDelete?: boolean;
}

type ViewMode = "month" | "week" | "day";

const VIEW_LABELS: Record<ViewMode, string> = {
  month: "Tháng",
  week: "Tuần",
  day: "Ngày",
};

const EVENT_TYPE_LABELS: Record<string, string> = {
  personal: "Cá nhân",
  class_session: "Buổi học",
  reminder: "Nhắc nhở",
  assignment_start: "Mở bài tập",
  assignment_due: "Hạn nộp",
  exam: "Kỳ thi",
};

function formatEventType(type: string) {
  return EVENT_TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function CalendarClient({
  role,
  events: initialEvents,
  classes,
}: {
  role: "teacher" | "student";
  events: UnifiedCalendarEvent[];
  classes: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [events, setEvents] = useState<UnifiedCalendarEvent[]>(initialEvents);
  const [view, setView] = useState<ViewMode>("month");
  const [cursorDate, setCursorDate] = useState(() => startOfDay(new Date()));
  const [classFilter, setClassFilter] = useState("all");
  const [selectedEvent, setSelectedEvent] = useState<UnifiedCalendarEvent | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState("personal");
  const [classId, setClassId] = useState("none");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [color, setColor] = useState("#4f46e5");
  const [saving, setSaving] = useState(false);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (classFilter !== "all" && e.classId !== classFilter) return false;
      return true;
    });
  }, [events, classFilter]);

  const monthDays = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const startOffset = first.getDay();
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - startOffset);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + idx);
      return d;
    });
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(cursorDate.getDate() - cursorDate.getDay());
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      return d;
    });
  }, [cursorDate]);

  const shiftPeriod = (delta: number) => {
    const next = new Date(cursorDate);
    if (view === "month") next.setMonth(next.getMonth() + delta);
    else if (view === "week") next.setDate(next.getDate() + delta * 7);
    else next.setDate(next.getDate() + delta);
    setCursorDate(next);
  };

  const eventsOnDay = (day: Date) =>
    filteredEvents.filter((e) => sameDay(new Date(e.startsAt), day));

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startsAt) return;
    setSaving(true);
    try {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          classId: classId === "none" ? null : classId,
          eventType,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
          color,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Không thể tạo sự kiện");
        return;
      }
      const clsName = classes.find((c) => c.id === json.event.class_id)?.name ?? null;
      setEvents((prev) => [
        ...prev,
        {
          id: json.event.id,
          source: "personal",
          title: json.event.title,
          description: json.event.description,
          startsAt: json.event.starts_at,
          endsAt: json.event.ends_at,
          classId: json.event.class_id,
          className: clsName,
          eventType: json.event.event_type,
          color: json.event.color,
          href: null,
          canDelete: true,
        },
      ]);
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      toast.success("Đã thêm sự kiện vào lịch");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    const res = await fetch(`/api/calendar?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Không thể xóa sự kiện");
      return;
    }
    setEvents((prev) => prev.filter((e) => e.id !== id));
    setSelectedEvent(null);
    toast.success("Đã xóa sự kiện");
  };

  const headerLabel =
    view === "month"
      ? cursorDate.toLocaleDateString("vi-VN", { month: "long", year: "numeric" })
      : view === "week"
        ? `Tuần ${weekDays[0].toLocaleDateString("vi-VN", { day: "numeric", month: "short" })}`
        : cursorDate.toLocaleDateString("vi-VN", {
            weekday: "long",
            day: "numeric",
            month: "short",
            year: "numeric",
          });

  const today = startOfDay(new Date());

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {role === "teacher" ? "Lịch giảng dạy" : "Lịch học & Lịch thi"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {role === "teacher"
              ? "Theo dõi lịch mở đề thi, hạn nộp bài tập và nhắc nhở cá nhân."
              : "Xem các kỳ thi sắp tới, hạn nộp bài tập và bài đã hoàn thành."}
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Thêm sự kiện
        </Button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => shiftPeriod(-1)} aria-label="Kỳ trước">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCursorDate(today)}>
            Hôm nay
          </Button>
          <Button variant="outline" size="icon" onClick={() => shiftPeriod(1)} aria-label="Kỳ sau">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="ml-2 text-sm font-semibold">{headerLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Lọc theo lớp" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả lớp học</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="inline-flex rounded-xl border border-border bg-secondary p-0.5">
            {(["month", "week", "day"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setView(m)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  view === m
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {VIEW_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Month View */}
      {view === "month" ? (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-semibold text-muted-foreground">
            {["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((d) => (
              <div key={d} className="py-2.5">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-border">
            {monthDays.map((day) => {
              const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
              const isToday = sameDay(day, today);
              const dayEvents = eventsOnDay(day);
              return (
                <div
                  key={day.toISOString()}
                  className={`min-h-[96px] p-1.5 sm:p-2 ${
                    isCurrentMonth ? "bg-card" : "bg-muted/20 text-muted-foreground"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday ? "bg-primary text-primary-foreground" : ""
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedEvent(ev)}
                        className="block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium text-white cursor-pointer transition-opacity hover:opacity-90"
                        style={{ backgroundColor: ev.color }}
                      >
                        {ev.isCompleted ? "✓ " : ""}
                        {ev.title}
                      </button>
                    ))}
                    {dayEvents.length > 3 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(day);
                          setView("day");
                        }}
                        className="text-[10px] font-medium text-primary hover:underline cursor-pointer"
                      >
                        +{dayEvents.length - 3} sự kiện nữa
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* Week View */}
      {view === "week" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((day) => {
            const isToday = sameDay(day, today);
            const dayEvents = eventsOnDay(day);
            return (
              <Card key={day.toISOString()} className={isToday ? "border-primary" : ""}>
                <CardHeader className="p-3 pb-2">
                  <CardTitle className="text-xs font-semibold">
                    {day.toLocaleDateString("vi-VN", { weekday: "short", day: "numeric" })}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 p-3 pt-0">
                  {dayEvents.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">Không có sự kiện</p>
                  ) : (
                    dayEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedEvent(ev)}
                        className="block w-full rounded-lg p-2 text-left text-xs text-white cursor-pointer"
                        style={{ backgroundColor: ev.color }}
                      >
                        <p className="font-medium line-clamp-2">{ev.title}</p>
                        <p className="mt-0.5 text-[10px] opacity-90">
                          {new Date(ev.startsAt).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </button>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

      {/* Day View */}
      {view === "day" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarIcon className="h-4 w-4" />
              Lịch ngày{" "}
              {cursorDate.toLocaleDateString("vi-VN", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {eventsOnDay(cursorDate).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Không có bài thi, hạn nộp hay sự kiện cá nhân nào trong ngày này.
              </p>
            ) : (
              eventsOnDay(cursorDate).map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => setSelectedEvent(ev)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4 cursor-pointer hover:bg-muted/40"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full"
                      style={{ backgroundColor: ev.color }}
                    />
                    <div>
                      <p className="font-semibold">
                        {ev.isCompleted ? "✓ " : ""}
                        {ev.title}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatDateTime(ev.startsAt)}
                        {ev.className ? ` • ${ev.className}` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline">
                    {formatEventType(ev.eventType)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Event Detail Modal */}
      <Dialog open={Boolean(selectedEvent)} onOpenChange={(o) => !o && setSelectedEvent(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedEvent?.title}</DialogTitle>
            <DialogDescription>
              {selectedEvent ? formatDateTime(selectedEvent.startsAt) : ""}
              {selectedEvent?.className ? ` • ${selectedEvent.className}` : ""}
            </DialogDescription>
          </DialogHeader>
          {selectedEvent ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge>
                  {formatEventType(selectedEvent.eventType)}
                </Badge>
                {selectedEvent.isCompleted ? (
                  <Badge variant="success">Đã hoàn thành</Badge>
                ) : null}
              </div>
              {selectedEvent.description ? (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {selectedEvent.description}
                </p>
              ) : null}
              <DialogFooter>
                {selectedEvent.canDelete ? (
                  <Button
                    variant="destructive"
                    onClick={() => handleDeleteEvent(selectedEvent.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Xóa sự kiện
                  </Button>
                ) : null}
                {selectedEvent.href ? (
                  <Button asChild>
                    <Link href={selectedEvent.href}>
                      Xem chi tiết
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </Button>
                ) : null}
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Create Event Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tạo sự kiện lịch</DialogTitle>
            <DialogDescription>
              Thêm nhắc nhở cá nhân, khung giờ tự học hoặc buổi học trên lớp.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateEvent} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Tiêu đề</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Ôn tập giữa kỳ"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Loại sự kiện</Label>
                <Select value={eventType} onValueChange={setEventType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="personal">Cá nhân</SelectItem>
                    <SelectItem value="class_session">Buổi học</SelectItem>
                    <SelectItem value="reminder">Nhắc nhở</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Lớp học (Tùy chọn)</Label>
                <Select value={classId} onValueChange={setClassId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Cá nhân (Không gắn lớp)</SelectItem>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Thời gian bắt đầu</Label>
                <Input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Thời gian kết thúc (Tùy chọn)</Label>
                <Input
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 items-end">
              <div className="space-y-1.5">
                <Label>Màu sắc</Label>
                <Input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-10 w-20 p-1"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Ghi chú</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Chi tiết bổ sung..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Lưu sự kiện
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
