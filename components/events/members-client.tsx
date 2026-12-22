"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  Loader2,
  Settings2,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  createInvitationAction,
  removeMemberAction,
  reviewJoinRequestAction,
  revokeInvitationAction,
  updateMemberRoleAction,
  updateMyRsvpAction,
} from "@/lib/actions/members";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import {
  MANAGER_ASSIGNABLE_PERMISSIONS,
  type PermissionKey,
} from "@/lib/permission-constants";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { UserAvatar } from "@/components/ui/avatar";
import type { EventRoleType, RsvpStatus } from "@/generated/prisma/client";

export interface MemberItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  bloodGroup: string | null;
  role: EventRoleType;
  permissions: string[];
  rsvpStatus: RsvpStatus;
  nickname: string | null;
  notes: string | null;
  invitedByName: string | null;
  joinedAt: string;
}

export interface InvitationItem {
  id: string;
  token: string;
  email: string | null;
  role: EventRoleType;
  permissions: string[];
  maxUses: number | null;
  usesCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  note: string | null;
  createdByName: string;
  createdAt: string;
}

export interface JoinRequestItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  message: string | null;
  createdAt: string;
}

export function MembersClient({
  eventId,
  currentUserId,
  currentRole,
  canInvite,
  canManageMembers,
  canApproveJoinRequests = false,
  members,
  invitations,
  joinRequests = [],
}: {
  eventId: string;
  currentUserId: string;
  currentRole: EventRoleType;
  canInvite: boolean;
  canManageMembers: boolean;
  canApproveJoinRequests?: boolean;
  members: MemberItem[];
  invitations: InvitationItem[];
  joinRequests?: JoinRequestItem[];
}) {
  const router = useRouter();

  // RSVP State
  const myMember = members.find((m) => m.userId === currentUserId);
  const [rsvp, setRsvp] = React.useState<RsvpStatus>(
    myMember?.rsvpStatus ?? "GOING",
  );
  const [nickname, setNickname] = React.useState(myMember?.nickname ?? "");
  const [notes, setNotes] = React.useState(myMember?.notes ?? "");
  const [savingRsvp, setSavingRsvp] = React.useState(false);

  // Create Invitation Modal State
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [invEmail, setInvEmail] = React.useState("");
  const [invRole, setInvRole] = React.useState<"MEMBER" | "MANAGER" | "ADMIN">(
    "MEMBER",
  );
  const [invPerms, setInvPerms] = React.useState<PermissionKey[]>([]);
  const [invMaxUses, setInvMaxUses] = React.useState("");
  const [invExpiresDays, setInvExpiresDays] = React.useState("14");
  const [invNote, setInvNote] = React.useState("");
  const [creatingInvite, setCreatingInvite] = React.useState(false);

  // Edit Member Role Modal State
  const [editingMember, setEditingMember] = React.useState<MemberItem | null>(
    null,
  );
  const [editRole, setEditRole] = React.useState<
    "MEMBER" | "MANAGER" | "ADMIN"
  >("MEMBER");
  const [editPerms, setEditPerms] = React.useState<PermissionKey[]>([]);
  const [savingRole, setSavingRole] = React.useState(false);
  const [reviewingReqId, setReviewingReqId] = React.useState<string | null>(
    null,
  );
  const [removingMember, setRemovingMember] = React.useState<MemberItem | null>(
    null,
  );
  const [removingBusy, setRemovingBusy] = React.useState(false);
  const [revokingId, setRevokingId] = React.useState<string | null>(null);
  const [revokedInvIds, setRevokedInvIds] = React.useState<
    Record<string, boolean>
  >({});
  const [handledReqIds, setHandledReqIds] = React.useState<
    Record<string, boolean>
  >({});
  const [removedMemberIds, setRemovedMemberIds] = React.useState<
    Record<string, boolean>
  >({});

  const visibleMembers = React.useMemo(
    () => members.filter((m) => !removedMemberIds[m.id]),
    [members, removedMemberIds],
  );
  const visibleJoinRequests = React.useMemo(
    () => joinRequests.filter((r) => !handledReqIds[r.id]),
    [joinRequests, handledReqIds],
  );

  async function handleReviewJoinRequest(
    requestId: string,
    decision: "APPROVED" | "REJECTED",
  ) {
    if (reviewingReqId) return;
    setReviewingReqId(requestId);
    const res = await reviewJoinRequestAction(eventId, {
      requestId,
      decision,
    });
    setReviewingReqId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setHandledReqIds((prev) => ({ ...prev, [requestId]: true }));
    toast.success(
      decision === "APPROVED"
        ? "Member approved & notified via push notification!"
        : "Join request declined",
    );
    router.refresh();
  }

  async function handleSaveRsvp(e: React.FormEvent) {
    e.preventDefault();
    setSavingRsvp(true);
    const payload = { rsvpStatus: rsvp, nickname, notes };
    const res = await runOfflineCapableAction({
      onlineAction: () => updateMyRsvpAction(eventId, payload),
      offline: {
        type: "rsvp.update",
        eventId,
        payload,
        label: "Update RSVP",
      },
    });
    setSavingRsvp(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "RSVP saved offline — will sync automatically."
        : "RSVP & member profile updated",
    );
    if (!res.queuedOffline) router.refresh();
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    const res = await createInvitationAction(eventId, {
      email: invEmail || undefined,
      role: invRole,
      permissions: invRole === "MANAGER" ? invPerms : [],
      maxUses: invMaxUses ? Number(invMaxUses) : null,
      expiresInDays: invExpiresDays ? Number(invExpiresDays) : null,
      note: invNote,
    });
    setCreatingInvite(false);

    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Failed to create invite" : res.error);
      return;
    }

    const url = `${window.location.origin}/invite/${res.data.token}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    toast.success("Invitation link created and copied to clipboard!");
    setInviteOpen(false);
    setInvEmail("");
    setInvNote("");
    setInvPerms([]);
    router.refresh();
  }

  async function copyInviteLink(token: string) {
    const url = `${window.location.origin}/invite/${token}`;
    await navigator.clipboard.writeText(url);
    toast.success("Invitation link copied!");
  }

  async function handleRevoke(invitationId: string) {
    if (revokingId) return;
    setRevokingId(invitationId);
    const res = await revokeInvitationAction(eventId, invitationId);
    setRevokingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setRevokedInvIds((prev) => ({ ...prev, [invitationId]: true }));
    toast.success("Invitation link revoked");
    router.refresh();
  }

  function openEditRole(m: MemberItem) {
    setEditingMember(m);
    setEditRole(
      m.role === "ADMIN" ? "ADMIN" : m.role === "MANAGER" ? "MANAGER" : "MEMBER",
    );
    setEditPerms(m.permissions as PermissionKey[]);
  }

  async function handleSaveRole(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    setSavingRole(true);
    const res = await updateMemberRoleAction(eventId, {
      memberId: editingMember.id,
      role: editRole,
      permissions: editRole === "MANAGER" ? editPerms : [],
    });
    setSavingRole(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Member role & permissions updated");
    setEditingMember(null);
    router.refresh();
  }

  async function handleConfirmRemoveMember() {
    if (!removingMember) return;
    const m = removingMember;
    const isSelf = m.userId === currentUserId;
    setRemovingBusy(true);
    const res = await removeMemberAction(eventId, m.id);
    setRemovingBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setRemovingMember(null);
    setRemovedMemberIds((prev) => ({ ...prev, [m.id]: true }));
    toast.success(
      isSelf ? "You left the event" : `Removed ${m.name} from the event`,
    );
    if (isSelf) {
      router.push("/dashboard");
    } else {
      router.refresh();
    }
  }

  function togglePerm(
    list: PermissionKey[],
    setList: React.Dispatch<React.SetStateAction<PermissionKey[]>>,
    key: PermissionKey,
  ) {
    setList(
      list.includes(key) ? list.filter((k) => k !== key) : [...list, key],
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Members & Invitations
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage attendees, RSVPs, role promotions, module permissions, and
            secure invite links.
          </p>
        </div>
        {canInvite && (
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Create Invite Link
          </Button>
        )}
      </div>

      {/* Pending Public Event Join Requests (Event Creator / Admin Approval) */}
      {canApproveJoinRequests && visibleJoinRequests.length > 0 && (
        <Card className="border-orange-500/40 bg-gradient-to-r from-orange-500/10 via-[#13151b] to-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-orange-400" />
              Pending Join Requests ({visibleJoinRequests.length})
            </CardTitle>
            <CardDescription>
              Approve users to grant workspace access and send them an automatic
              push notification.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {visibleJoinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <UserAvatar
                    name={req.name}
                    email={req.email}
                    image={req.image}
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {req.name}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {req.email}
                      {req.phone && ` • ${req.phone}`} • Requested{" "}
                      {format(new Date(req.createdAt), "MMM d, h:mm a")}
                    </p>
                    {req.message && (
                      <p className="mt-1 text-xs text-zinc-300">
                        &ldquo;{req.message}&rdquo;
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <Button
                    size="sm"
                    disabled={reviewingReqId === req.id}
                    onClick={() =>
                      handleReviewJoinRequest(req.id, "APPROVED")
                    }
                  >
                    {reviewingReqId === req.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-400 hover:bg-red-500/15"
                    disabled={reviewingReqId === req.id}
                    onClick={() =>
                      handleReviewJoinRequest(req.id, "REJECTED")
                    }
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* My RSVP & Profile Card */}
      {myMember && (
        <Card className="bg-[#13151b]">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your Attendance & Notes</CardTitle>
            <CardDescription>
              Let organizers know your RSVP status and dietary/event notes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSaveRsvp}
              className="grid gap-4 sm:grid-cols-4 sm:items-end"
            >
              <div className="space-y-1.5">
                <Label>RSVP Status</Label>
                <select
                  value={rsvp}
                  onChange={(e) => setRsvp(e.target.value as RsvpStatus)}
                  className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
                >
                  <option value="GOING">Going</option>
                  <option value="MAYBE">Maybe</option>
                  <option value="PENDING">Pending</option>
                  <option value="NOT_GOING">Not Going</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Display Nickname</Label>
                <Input
                  placeholder="Optional nickname"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Notes (Dietary, Arrival, etc.)</Label>
                <Input
                  placeholder="e.g., Bringing cooler, vegetarian"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <Button type="submit" variant="secondary" disabled={savingRsvp}>
                {savingRsvp ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Save RSVP
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Active Member Roster */}
      <Card className="bg-[#13151b]">
        <CardHeader>
          <CardTitle>Event Members ({visibleMembers.length})</CardTitle>
          <CardDescription>
            Going: {visibleMembers.filter((m) => m.rsvpStatus === "GOING").length} •
            Maybe: {visibleMembers.filter((m) => m.rsvpStatus === "MAYBE").length} •
            Not Going:{" "}
            {visibleMembers.filter((m) => m.rsvpStatus === "NOT_GOING").length}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {visibleMembers.map((m) => {
            const isSelf = m.userId === currentUserId;
            const canEditThisMember =
              canManageMembers &&
              m.role !== "OWNER" &&
              (currentRole === "OWNER" || m.role !== "ADMIN");

            return (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-[#0f1116] p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3.5">
                  <UserAvatar name={m.name} email={m.email} image={m.image} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {m.name}
                        {m.nickname && (
                          <span className="ml-1 text-xs font-normal text-zinc-400">
                            ({m.nickname})
                          </span>
                        )}
                      </span>
                      <Badge
                        variant={
                          m.role === "OWNER"
                            ? "default"
                            : m.role === "ADMIN" || m.role === "MANAGER"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        {m.role}
                      </Badge>
                      <Badge
                        variant={
                          m.rsvpStatus === "GOING"
                            ? "success"
                            : m.rsvpStatus === "NOT_GOING"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {m.rsvpStatus.replace("_", " ")}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {m.email}
                      {m.phone && (
                        <span className="ml-2 text-zinc-300">• {m.phone}</span>
                      )}
                      {m.bloodGroup && (
                        <span className="ml-2 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                          {m.bloodGroup}
                        </span>
                      )}
                      {m.invitedByName && (
                        <span className="ml-2 text-zinc-500">
                          • Invited by {m.invitedByName}
                        </span>
                      )}
                    </p>
                    {m.notes && (
                      <p className="mt-1 text-xs text-zinc-300">
                        Note: {m.notes}
                      </p>
                    )}
                    {m.role === "MANAGER" && m.permissions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="rounded-md border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 text-[10px] font-medium text-orange-300"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  {canEditThisMember && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditRole(m)}
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Permissions
                    </Button>
                  )}

                  {(canEditThisMember || (isSelf && m.role !== "OWNER")) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-400 hover:bg-red-500/15 hover:text-red-300"
                      onClick={() => setRemovingMember(m)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {isSelf ? "Leave" : "Remove"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Invitations History & Management */}
      {canInvite && (
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-orange-400" />
              Invitation Links ({invitations.length})
            </CardTitle>
            <CardDescription>
              Shareable invitation links with expiration, usage limits, and
              revocation controls.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {invitations.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No invitation links generated yet. Click &ldquo;Create Invite
                Link&rdquo; to invite collaborators.
              </p>
            ) : (
              invitations.map((inv) => {
                const isRevoked = Boolean(
                  inv.revokedAt || revokedInvIds[inv.id],
                );
                const expired =
                  inv.expiresAt && new Date(inv.expiresAt) < new Date();
                const maxed =
                  inv.maxUses !== null && inv.usesCount >= inv.maxUses;
                const inactive = Boolean(isRevoked || expired || maxed);

                return (
                  <div
                    key={inv.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={inactive ? "destructive" : "success"}>
                          {isRevoked
                            ? "Revoked"
                            : expired
                              ? "Expired"
                              : maxed
                                ? "Limit Reached"
                                : "Active"}
                        </Badge>
                        <Badge variant="secondary">Role: {inv.role}</Badge>
                        <span className="text-xs text-zinc-400">
                          Uses: {inv.usesCount}
                          {inv.maxUses ? ` / ${inv.maxUses}` : " (Unlimited)"}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300">
                        {inv.email
                          ? `Restricted to ${inv.email}`
                          : "Open shareable link"}
                        {" • "}Created by {inv.createdByName}
                        {inv.expiresAt &&
                          ` • Expires ${format(new Date(inv.expiresAt), "MMM d, yyyy")}`}
                      </p>
                      {inv.note && (
                        <p className="text-xs text-zinc-500">Note: {inv.note}</p>
                      )}
                    </div>

                    {!inactive && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => copyInviteLink(inv.token)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy Link
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={revokingId === inv.id}
                          className="text-red-400 hover:bg-red-500/15"
                          onClick={() => handleRevoke(inv.id)}
                        >
                          {revokingId === inv.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Ban className="h-3.5 w-3.5" />
                          )}
                          Revoke
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Invitation Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Create Invitation Link"
        description="Generate a unique invite link with optional email lock, role assignment, and usage cap."
      >
        <form onSubmit={handleCreateInvite} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Target Email (Optional)</Label>
            <Input
              type="email"
              placeholder="Leave blank for an open group link"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Assigned Role</Label>
              <select
                value={invRole}
                onChange={(e) =>
                  setInvRole(
                    e.target.value as "MEMBER" | "MANAGER" | "ADMIN",
                  )
                }
                className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
              >
                <option value="MEMBER">Member</option>
                <option value="MANAGER">Manager</option>
                {currentRole === "OWNER" && (
                  <option value="ADMIN">Admin</option>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Max Uses</Label>
              <Input
                type="number"
                min="1"
                placeholder="Unlimited"
                value={invMaxUses}
                onChange={(e) => setInvMaxUses(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Expires (Days)</Label>
              <Input
                type="number"
                min="1"
                max="365"
                placeholder="14"
                value={invExpiresDays}
                onChange={(e) => setInvExpiresDays(e.target.value)}
              />
            </div>
          </div>

          {invRole === "MANAGER" && (
            <div className="space-y-2 rounded-xl border border-border bg-[#0f1116] p-3.5">
              <Label>Assigned Manager Permissions</Label>
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                {MANAGER_ASSIGNABLE_PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/60 p-2 text-xs hover:border-orange-500/40"
                  >
                    <input
                      type="checkbox"
                      checked={invPerms.includes(perm.key)}
                      onChange={() =>
                        togglePerm(invPerms, setInvPerms, perm.key)
                      }
                      className="mt-0.5 accent-orange-500"
                    />
                    <span>
                      <strong className="block text-zinc-200">
                        {perm.label}
                      </strong>
                      <span className="text-[11px] text-zinc-500">
                        {perm.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Welcome Note (Optional)</Label>
            <Input
              placeholder="e.g., Join our summer BBQ planning board!"
              value={invNote}
              onChange={(e) => setInvNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInviteOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creatingInvite}>
              {creatingInvite && <Loader2 className="h-4 w-4 animate-spin" />}
              Generate & Copy Link
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Role & Granular Permissions Modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Manage Role — ${editingMember?.name ?? ""}`}
        description="Promote to Admin/Manager or assign granular module-level permissions."
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Event Role</Label>
            <select
              value={editRole}
              onChange={(e) =>
                setEditRole(e.target.value as "MEMBER" | "MANAGER" | "ADMIN")
              }
              className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
            >
              <option value="MEMBER">Member (Standard Participant)</option>
              <option value="MANAGER">
                Manager (Assigned Module Permissions)
              </option>
              {currentRole === "OWNER" && (
                <option value="ADMIN">Admin (Full Operational Control)</option>
              )}
            </select>
          </div>

          {editRole === "MANAGER" && (
            <div className="space-y-2 rounded-xl border border-border bg-[#0f1116] p-3.5">
              <Label>Module Management Permissions</Label>
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                {MANAGER_ASSIGNABLE_PERMISSIONS.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/60 p-2 text-xs hover:border-orange-500/40"
                  >
                    <input
                      type="checkbox"
                      checked={editPerms.includes(perm.key)}
                      onChange={() =>
                        togglePerm(editPerms, setEditPerms, perm.key)
                      }
                      className="mt-0.5 accent-orange-500"
                    />
                    <span>
                      <strong className="block text-zinc-200">
                        {perm.label}
                      </strong>
                      <span className="text-[11px] text-zinc-500">
                        {perm.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingMember(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingRole}>
              {savingRole && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Permissions
            </Button>
          </div>
        </form>
      </Modal>
      {/* Confirm Member Removal Modal */}
      <Modal
        open={Boolean(removingMember)}
        onClose={() => !removingBusy && setRemovingMember(null)}
        title={
          removingMember?.userId === currentUserId
            ? "Leave Event?"
            : `Remove ${removingMember?.name ?? "Member"}?`
        }
        description={
          removingMember?.userId === currentUserId
            ? "You will lose access to this event workspace unless invited or approved again."
            : "This member will immediately lose access to the event workspace and receive a notification."
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={removingBusy}
            onClick={() => setRemovingMember(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={removingBusy}
            onClick={handleConfirmRemoveMember}
          >
            {removingBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            {removingMember?.userId === currentUserId
              ? "Leave Event"
              : "Remove Member"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
