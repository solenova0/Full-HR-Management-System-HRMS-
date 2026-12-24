"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Mail, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { notificationCategories, sendNotificationSchema, updateNotificationPreferencesSchema } from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function NotificationsPage() {
  const { can } = useSession();

  if (!can("notification:read")) {
    return (
      <>
        <PageHeader title="Notifications" />
        <ErrorState message="You do not have permission to view notifications." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Notifications" description="Your inbox and notification preferences" />
      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">Inbox</TabsTrigger>
          <TabsTrigger value="preferences">Preferences</TabsTrigger>
        </TabsList>
        <TabsContent value="inbox">
          <InboxTab />
        </TabsContent>
        <TabsContent value="preferences">
          <PreferencesTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function InboxTab() {
  const { can } = useSession();
  const canSend = can("notification:manage");
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const params = { page, pageSize: 20, unreadOnly: unreadOnly ? "true" : undefined };
  const query = useQuery({
    queryKey: ["notifications", params],
    queryFn: () => api.list<Record<string, any>>("/notifications", params),
  });

  const sendFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "category",
        label: "Category",
        type: "select",
        required: true,
        options: notificationCategories.map((value) => ({ value, label: value })),
      },
      { name: "title", label: "Title", required: true, full: true },
      { name: "body", label: "Message", type: "textarea", required: true, full: true },
      { name: "link", label: "Link", placeholder: "/employees", full: true },
    ],
    [],
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });

  const markRead = async (id: string) => {
    setBusyId(id);
    try {
      await api.patch(`/notifications/${id}/read`);
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    setBusyId(id);
    try {
      await api.delete(`/notifications/${id}`);
      toast.success("Notification removed");
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    try {
      const result = await api.post<{ data: { updated: number } }>("/notifications/read-all");
      toast.success(`${result.data.updated} notification(s) marked as read`);
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "notification",
      label: "Notification",
      render: (row) => (
        <div className={row.readAt ? "opacity-70" : ""}>
          <p className="font-medium">{row.title}</p>
          <p className="text-xs text-muted-foreground">{row.body}</p>
          {row.link ? <p className="mt-0.5 text-xs text-primary">{row.link}</p> : null}
        </div>
      ),
    },
    { key: "type", label: "Category", render: (row) => <StatusBadge status={row.type} /> },
    { key: "createdAt", label: "Received", render: (row) => formatDateTime(row.createdAt) },
    {
      key: "state",
      label: "Status",
      render: (row) => (row.readAt ? <span className="text-xs text-muted-foreground">Read</span> : <StatusBadge status="UNREAD" />),
    },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          {!row.readAt ? (
            <Button variant="ghost" size="sm" disabled={busyId === row.id} onClick={() => void markRead(row.id)}>
              Mark read
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" disabled={busyId === row.id} onClick={() => void remove(row.id)} title="Delete">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Inbox</CardTitle>
          <CardDescription>In-app notifications for your account</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={unreadOnly}
              onChange={(event) => {
                setUnreadOnly(event.target.checked);
                setPage(1);
              }}
            />
            Unread only
          </label>
          <Button variant="outline" size="sm" onClick={() => void markAllRead()}>
            <CheckCheck className="h-4 w-4" />
            Mark all read
          </Button>
          {canSend ? (
            <Button size="sm" onClick={() => setSendOpen(true)}>
              <Plus className="h-4 w-4" />
              Send notification
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No notifications" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        title="Send notification"
        description="Sends to every active member of the workspace."
        fields={sendFields}
        schema={sendNotificationSchema}
        initialValues={{ category: "SYSTEM" }}
        wide
        submitLabel="Send notification"
        onSubmit={async (values) => {
          const result = await api.post<{ data: { recipients: number; inAppCreated: number; emailQueued: number } }>(
            "/notifications",
            values,
          );
          toast.success(`Sent to ${result.data.recipients} member(s)`);
          await invalidate();
        }}
      />
    </Card>
  );
}

interface PreferenceRow {
  category: string;
  emailEnabled: boolean;
  inAppEnabled: boolean;
}

function PreferencesTab() {
  const queryClient = useQueryClient();
  const [preferences, setPreferences] = React.useState<PreferenceRow[]>([]);
  const [saving, setSaving] = React.useState(false);

  const query = useQuery({
    queryKey: ["notifications", "preferences"],
    queryFn: () => api.one<{ preferences: PreferenceRow[] }>("/notifications/preferences"),
  });

  React.useEffect(() => {
    if (query.data?.preferences) setPreferences(query.data.preferences);
  }, [query.data]);

  const toggle = (category: string, key: "emailEnabled" | "inAppEnabled", value: boolean) => {
    setPreferences((current) =>
      current.map((row) => (row.category === category ? { ...row, [key]: value } : row)),
    );
  };

  const save = async () => {
    const parsed = updateNotificationPreferencesSchema.safeParse({
      preferences: preferences.map((row) => ({
        category: row.category,
        emailEnabled: row.emailEnabled,
        inAppEnabled: row.inAppEnabled,
      })),
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Invalid preferences");
      return;
    }
    setSaving(true);
    try {
      await api.put("/notifications/preferences", parsed.data);
      toast.success("Notification preferences saved");
      await queryClient.invalidateQueries({ queryKey: ["notifications", "preferences"] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Notification preferences</CardTitle>
          <CardDescription>Choose how you receive updates for each category</CardDescription>
        </div>
        <Button size="sm" onClick={() => void save()} disabled={saving || query.isLoading || preferences.length === 0}>
          <Mail className="h-4 w-4" />
          {saving ? "Saving…" : "Save preferences"}
        </Button>
      </CardHeader>
      <CardContent>
        {query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : query.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading preferences…</p>
        ) : (
          <div className="overflow-hidden rounded-md border">
            <div className="hidden grid-cols-[1fr_120px_120px] gap-2 border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
              <span>Category</span>
              <span className="text-center">In-app</span>
              <span className="text-center">Email</span>
            </div>
            {preferences.map((row) => (
              <div
                key={row.category}
                className="grid grid-cols-[1fr_100px_100px] items-center gap-2 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_120px_120px]"
              >
                <span className="text-sm font-medium">{row.category}</span>
                <div className="flex justify-center">
                  <Checkbox
                    checked={row.inAppEnabled}
                    onChange={(event) => toggle(row.category, "inAppEnabled", event.target.checked)}
                    aria-label={`${row.category} in-app`}
                  />
                </div>
                <div className="flex justify-center">
                  <Checkbox
                    checked={row.emailEnabled}
                    onChange={(event) => toggle(row.category, "emailEnabled", event.target.checked)}
                    aria-label={`${row.category} email`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
