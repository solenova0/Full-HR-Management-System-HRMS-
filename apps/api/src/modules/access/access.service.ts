import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { rolePermissionMap, roleScopeMap, systemRoleSlugs, type PermissionId } from "@hrms/contracts";
import { AuditService } from "../../common/audit.service";
import { CryptoService } from "../../common/crypto.service";
import type { AuthUser } from "../../common/decorators";
import type { CreateRoleDto, InviteMemberDto, UpdateMemberDto, UpdateRoleDto } from "../../common/dto";
import { badRequest, conflict, forbidden, notFound } from "../../common/errors";
import { OutboxService } from "../../common/outbox.service";
import { PrismaService } from "../../common/prisma/prisma.service";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { sha256Hex } from "../../common/utils";
import { PlanLimitsService } from "../subscriptions/plan-limits.service";

@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
    private readonly planLimits: PlanLimitsService,
  ) {}

  private get isProduction(): boolean {
    return this.config.get<string>("NODE_ENV") === "production";
  }

  async listMembers(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const memberships = await tx.membership.findMany({
        where: { tenantId: user.tenantId },
        orderBy: { createdAt: "asc" },
      });
      const users = await tx.user.findMany({
        where: { id: { in: memberships.map((membership) => membership.userId) } },
        select: { id: true, email: true, firstName: true, lastName: true, phone: true, status: true },
      });
      const userById = new Map(users.map((item) => [item.id, item]));
      const membershipRoles = await tx.membershipRole.findMany({
        where: { tenantId: user.tenantId },
        select: { membershipId: true, roleId: true },
      });
      const roleIds = [...new Set(membershipRoles.map((row) => row.roleId))];
      const roles = roleIds.length
        ? await tx.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, name: true, slug: true, dataScope: true } })
        : [];
      const roleById = new Map(roles.map((role) => [role.id, role]));
      return memberships.map((membership) => ({
        id: membership.id,
        userId: membership.userId,
        status: membership.status,
        employeeId: membership.employeeId,
        createdAt: membership.createdAt,
        user: userById.get(membership.userId) ?? null,
        roles: membershipRoles
          .filter((row) => row.membershipId === membership.id)
          .map((row) => roleById.get(row.roleId))
          .filter(Boolean),
      }));
    });
  }

  async updateMember(user: AuthUser, memberId: string, input: UpdateMemberDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const target = await tx.membership.findUnique({ where: { id: memberId } });
      if (!target || target.tenantId !== user.tenantId) throw notFound("MEMBER_NOT_FOUND", "Member not found");
      if (target.id === user.membershipId && input.status && input.status !== "ACTIVE") {
        throw badRequest("CANNOT_DEACTIVATE_SELF", "You cannot suspend your own membership");
      }
      const ownerRole = await tx.role.findUnique({
        where: { tenantId_slug: { tenantId: user.tenantId, slug: "owner" } },
      });
      const currentRoleRows = await tx.membershipRole.findMany({
        where: { membershipId: target.id },
        select: { roleId: true },
      });
      const currentRoleIds = currentRoleRows.map((row) => row.roleId);
      const nextRoleIds = input.roleIds ? [...new Set(input.roleIds)] : currentRoleIds;
      const nextStatus = input.status ?? target.status;
      if (nextRoleIds.length === 0) throw badRequest("ROLE_REQUIRED", "At least one role is required");
      if (input.roleIds) {
        const roles = await tx.role.findMany({ where: { id: { in: nextRoleIds }, tenantId: user.tenantId }, select: { id: true } });
        if (roles.length !== nextRoleIds.length) throw badRequest("INVALID_ROLE", "One or more roles do not exist");
      }
      if (ownerRole) {
        const currentlyOwner = currentRoleIds.includes(ownerRole.id);
        const willBeOwner = nextRoleIds.includes(ownerRole.id);
        const willBeActive = nextStatus === "ACTIVE";
        if (currentlyOwner && !(willBeOwner && willBeActive)) {
          const otherOwnerRows = await tx.membershipRole.findMany({
            where: { roleId: ownerRole.id, membershipId: { not: target.id } },
            select: { membershipId: true },
          });
          const otherActiveOwners = otherOwnerRows.length
            ? await tx.membership.count({
                where: { id: { in: otherOwnerRows.map((row) => row.membershipId) }, status: "ACTIVE" },
              })
            : 0;
          if (otherActiveOwners === 0) throw badRequest("LAST_OWNER", "The company must retain at least one active owner");
        }
      }
      const before = { status: target.status, roleIds: currentRoleIds };
      const updated = await tx.membership.update({
        where: { id: target.id },
        data: { status: nextStatus },
      });
      if (input.roleIds) {
        await tx.membershipRole.deleteMany({ where: { membershipId: target.id } });
        await tx.membershipRole.createMany({
          data: nextRoleIds.map((roleId) => ({ tenantId: user.tenantId, membershipId: target.id, roleId })),
          skipDuplicates: true,
        });
      }
      if (nextStatus !== "ACTIVE") {
        const now = new Date();
        await tx.session.updateMany({ where: { membershipId: target.id, revokedAt: null }, data: { revokedAt: now } });
        const sessionIds = (
          await tx.session.findMany({ where: { membershipId: target.id }, select: { id: true } })
        ).map((session) => session.id);
        if (sessionIds.length > 0) {
          await tx.refreshToken.updateMany({ where: { sessionId: { in: sessionIds }, revokedAt: null }, data: { revokedAt: now } });
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "member.updated",
        entityType: "Membership",
        entityId: target.id,
        before,
        after: { status: updated.status, roleIds: nextRoleIds },
      });
      return { id: updated.id, status: updated.status, roleIds: nextRoleIds, employeeId: updated.employeeId };
    });
  }

  async listRoles(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const roles = await tx.role.findMany({ where: { tenantId: user.tenantId }, orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
      const rolePermissions = await tx.rolePermission.findMany({ where: { tenantId: user.tenantId } });
      return roles.map((role) => ({
        ...role,
        permissionIds: rolePermissions.filter((row) => row.roleId === role.id).map((row) => row.permissionId),
      }));
    });
  }

  async listPermissions() {
    const permissions = await this.prisma.permission.findMany({ orderBy: [{ module: "asc" }, { key: "asc" }] });
    if (permissions.length > 0) return permissions;
    return Object.entries(rolePermissionMap)
      .flatMap(([slug]) => rolePermissionMap[slug as keyof typeof rolePermissionMap])
      .filter((value, index, self) => self.indexOf(value) === index)
      .map((key) => ({ id: key, key, module: key.split(":")[0] ?? key, action: key.split(":")[1] ?? "", description: "" }));
  }

  async createRole(user: AuthUser, input: CreateRoleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.role.findUnique({ where: { tenantId_slug: { tenantId: user.tenantId, slug: input.slug } } });
      if (existing) throw conflict("ROLE_SLUG_TAKEN", "A role with this slug already exists");
      const permissions = await tx.permission.findMany({ where: { key: { in: input.permissionIds } }, select: { id: true, key: true } });
      if (permissions.length !== new Set(input.permissionIds).size) {
        const found = new Set(permissions.map((permission) => permission.key));
        const missing = input.permissionIds.filter((key) => !found.has(key));
        throw badRequest("INVALID_PERMISSION", `Unknown permissions: ${missing.join(", ")}`);
      }
      const role = await tx.role.create({
        data: {
          tenantId: user.tenantId,
          name: input.name,
          slug: input.slug,
          description: input.description,
          dataScope: input.dataScope,
          isSystem: false,
        },
      });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((permission) => ({ tenantId: user.tenantId, roleId: role.id, permissionId: permission.id })),
        });
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "role.created",
        entityType: "Role",
        entityId: role.id,
        after: { name: role.name, slug: role.slug, dataScope: role.dataScope, permissionIds: input.permissionIds },
      });
      return { ...role, permissionIds: permissions.map((permission) => permission.id) };
    });
  }

  async updateRole(user: AuthUser, roleId: string, input: UpdateRoleDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const role = await tx.role.findUnique({ where: { id: roleId } });
      if (!role || role.tenantId !== user.tenantId) throw notFound("ROLE_NOT_FOUND", "Role not found");
      if (role.isSystem) throw forbidden("SYSTEM_ROLE_IMMUTABLE", "System roles cannot be modified");
      if (input.slug && input.slug !== role.slug) {
        const duplicate = await tx.role.findUnique({ where: { tenantId_slug: { tenantId: user.tenantId, slug: input.slug } } });
        if (duplicate) throw conflict("ROLE_SLUG_TAKEN", "A role with this slug already exists");
      }
      const permissionKeys = input.permissionIds;
      let permissions: { id: string; key: string }[] | null = null;
      if (permissionKeys) {
        permissions = await tx.permission.findMany({ where: { key: { in: permissionKeys } }, select: { id: true, key: true } });
        if (permissions.length !== new Set(permissionKeys).size) {
          const found = new Set(permissions.map((permission) => permission.key));
          const missing = permissionKeys.filter((key) => !found.has(key));
          throw badRequest("INVALID_PERMISSION", `Unknown permissions: ${missing.join(", ")}`);
        }
      }
      const updated = await tx.role.update({
        where: { id: role.id },
        data: {
          name: input.name,
          slug: input.slug,
          description: input.description,
          dataScope: input.dataScope,
        },
      });
      if (permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
        if (permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: permissions.map((permission) => ({ tenantId: user.tenantId, roleId: role.id, permissionId: permission.id })),
          });
        }
      }
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "role.updated",
        entityType: "Role",
        entityId: role.id,
        before: { name: role.name, slug: role.slug, description: role.description, dataScope: role.dataScope },
        after: { name: updated.name, slug: updated.slug, description: updated.description, dataScope: updated.dataScope, permissionIds: input.permissionIds },
      });
      return { ...updated, permissionIds: permissions ? permissions.map((permission) => permission.id) : undefined };
    });
  }

  async deleteRole(user: AuthUser, roleId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const role = await tx.role.findUnique({ where: { id: roleId } });
      if (!role || role.tenantId !== user.tenantId) throw notFound("ROLE_NOT_FOUND", "Role not found");
      if (role.isSystem) throw forbidden("SYSTEM_ROLE_IMMUTABLE", "System roles cannot be deleted");
      const assigned = await tx.membershipRole.count({ where: { roleId: role.id } });
      if (assigned > 0) throw conflict("ROLE_IN_USE", "Role is assigned to one or more members");
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.role.delete({ where: { id: role.id } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "role.deleted",
        entityType: "Role",
        entityId: role.id,
        before: { name: role.name, slug: role.slug },
      });
      return { deleted: true };
    });
  }

  async inviteMember(user: AuthUser, input: InviteMemberDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const role = input.roleId
        ? await tx.role.findUnique({ where: { id: input.roleId } })
        : await tx.role.findUnique({ where: { tenantId_slug: { tenantId: user.tenantId, slug: input.roleSlug ?? "" } } });
      if (!role || role.tenantId !== user.tenantId) throw badRequest("INVALID_ROLE", "Role not found");
      if (role.slug === "owner") throw forbidden("CANNOT_INVITE_OWNER", "Owner role cannot be granted through an invitation");
      const existingUser = await tx.user.findUnique({ where: { email: input.email } });
      if (existingUser) {
        const existingMembership = await tx.membership.findUnique({
          where: { tenantId_userId: { tenantId: user.tenantId, userId: existingUser.id } },
        });
        if (existingMembership && existingMembership.status === "ACTIVE") {
          throw conflict("ALREADY_MEMBER", "This email already belongs to an active member");
        }
      }
      const pending = await tx.invitation.findFirst({ where: { tenantId: user.tenantId, email: input.email, status: "PENDING" } });
      if (pending) throw conflict("INVITATION_PENDING", "A pending invitation already exists for this email");
      await this.planLimits.assertCanAddMember(tx, user.tenantId);
      const token = this.crypto.generateOpaqueToken(user.tenantId);
      const expiresAt = new Date(Date.now() + 7 * 86_400_000);
      const revoked = await tx.invitation.findFirst({ where: { tenantId: user.tenantId, email: input.email, status: "REVOKED" } });
      const invitation = revoked
        ? await tx.invitation.update({
            where: { id: revoked.id },
            data: {
              roleId: role.id,
              invitedByUserId: user.userId,
              tokenHash: sha256Hex(token),
              status: "PENDING",
              expiresAt,
              acceptedAt: null,
              firstName: input.firstName,
              lastName: input.lastName,
            },
          })
        : await tx.invitation.create({
            data: {
              tenantId: user.tenantId,
              email: input.email,
              roleId: role.id,
              invitedByUserId: user.userId,
              tokenHash: sha256Hex(token),
              expiresAt,
              firstName: input.firstName,
              lastName: input.lastName,
            },
          });
      const link = `${this.config.get<string>("APP_URL") ?? "http://localhost:3000"}/accept-invitation?token=${token}`;
      await this.outbox.emit(tx, {
        tenantId: user.tenantId,
        aggregateType: "invitation",
        aggregateId: invitation.id,
        eventType: "EMAIL_SEND",
        payload: {
          to: input.email,
          subject: "You have been invited to join your company HRMS",
          text: `You have been invited to join. Accept the invitation: ${link}`,
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "invitation.created",
        entityType: "Invitation",
        entityId: invitation.id,
        after: { email: invitation.email, roleId: role.id, expiresAt: invitation.expiresAt.toISOString() },
      });
      return {
        id: invitation.id,
        email: invitation.email,
        roleId: invitation.roleId,
        roleName: role.name,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
        ...(this.isProduction ? {} : { invitationToken: token, inviteLink: link }),
      };
    });
  }

  async listInvitations(user: AuthUser) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const invitations = await tx.invitation.findMany({ where: { tenantId: user.tenantId }, orderBy: { createdAt: "desc" } });
      const roles = await tx.role.findMany({ where: { id: { in: invitations.map((invitation) => invitation.roleId) } }, select: { id: true, name: true, slug: true } });
      const roleById = new Map(roles.map((role) => [role.id, role]));
      return invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        firstName: invitation.firstName,
        lastName: invitation.lastName,
        roleId: invitation.roleId,
        role: roleById.get(invitation.roleId) ?? null,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        createdAt: invitation.createdAt,
      }));
    });
  }

  async revokeInvitation(user: AuthUser, invitationId: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const invitation = await tx.invitation.findUnique({ where: { id: invitationId } });
      if (!invitation || invitation.tenantId !== user.tenantId) throw notFound("INVITATION_NOT_FOUND", "Invitation not found");
      if (invitation.status !== "PENDING") throw conflict("INVITATION_NOT_PENDING", "Only pending invitations can be revoked");
      const updated = await tx.invitation.update({ where: { id: invitation.id }, data: { status: "REVOKED" } });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "invitation.revoked",
        entityType: "Invitation",
        entityId: invitation.id,
        before: { status: invitation.status, email: invitation.email },
        after: { status: updated.status },
      });
      return { revoked: true };
    });
  }
}
