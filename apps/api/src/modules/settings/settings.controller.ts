import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import { SettingsUpdateDto } from "../../common/dto";
import { SettingsService } from "./settings.service";

@ApiTags("Settings")
@ApiBearerAuth()
@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @RequirePermissions("settings:read")
  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return { data: await this.settings.get(user) };
  }

  @RequirePermissions("settings:manage")
  @Patch()
  @ApiOperation({ summary: "Update workspace profile, localization, features and branding" })
  async update(@CurrentUser() user: AuthUser, @Body() body: SettingsUpdateDto) {
    return { data: await this.settings.update(user, body) };
  }
}
