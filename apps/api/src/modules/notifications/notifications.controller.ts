import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  NotificationListQueryDto,
  SendNotificationDto,
  UpdateNotificationPreferencesDto,
} from "../../common/dto";
import { NotificationsService } from "./notifications.service";

@ApiTags("Notifications")
@ApiBearerAuth()
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @RequirePermissions("notification:read")
  @Get("unread-count")
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { data: await this.notifications.unreadCount(user) };
  }

  @RequirePermissions("notification:read")
  @Get("preferences")
  async getPreferences(@CurrentUser() user: AuthUser) {
    return { data: await this.notifications.getPreferences(user) };
  }

  @RequirePermissions("notification:read")
  @Put("preferences")
  async updatePreferences(@CurrentUser() user: AuthUser, @Body() body: UpdateNotificationPreferencesDto) {
    return { data: await this.notifications.updatePreferences(user, body) };
  }

  @RequirePermissions("notification:read")
  @Post("read-all")
  @HttpCode(HttpStatus.OK)
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user).then((data) => ({ data }));
  }

  @RequirePermissions("notification:read")
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: NotificationListQueryDto) {
    return this.notifications.list(user, query);
  }

  @RequirePermissions("notification:manage")
  @Post()
  @ApiOperation({ summary: "Send an in-app notification and queue email to workspace members" })
  async send(@CurrentUser() user: AuthUser, @Body() body: SendNotificationDto) {
    return { data: await this.notifications.send(user, body) };
  }

  @RequirePermissions("notification:read")
  @Get(":id")
  async getOne(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.notifications.getOne(user, id) };
  }

  @RequirePermissions("notification:read")
  @Patch(":id/read")
  async markRead(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.notifications.markRead(user, id) };
  }

  @RequirePermissions("notification:read")
  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.notifications.remove(user, id) };
  }
}
