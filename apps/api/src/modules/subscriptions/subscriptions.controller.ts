import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import {
  CreatePlanDto,
  CreateSubscriptionInvoiceDto,
  SubscriptionInvoiceListQueryDto,
  UpdateSubscriptionDto,
} from "../../common/dto";
import { SubscriptionsService } from "./subscriptions.service";

@ApiTags("Billing")
@ApiBearerAuth()
@Controller("billing")
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @RequirePermissions("billing:read")
  @Get("plans")
  async listPlans(@CurrentUser() user: AuthUser) {
    return { data: await this.subscriptions.listPlans(user) };
  }

  @RequirePermissions("billing:manage")
  @Post("plans")
  async createPlan(@CurrentUser() user: AuthUser, @Body() body: CreatePlanDto) {
    return { data: await this.subscriptions.createPlan(user, body) };
  }

  @RequirePermissions("billing:read")
  @Get("subscription")
  async getSubscription(@CurrentUser() user: AuthUser) {
    return { data: await this.subscriptions.getSubscription(user) };
  }

  @RequirePermissions("billing:manage")
  @Put("subscription")
  @ApiOperation({ summary: "Change the workspace plan, seats, billing cycle or status" })
  async updateSubscription(@CurrentUser() user: AuthUser, @Body() body: UpdateSubscriptionDto) {
    return { data: await this.subscriptions.updateSubscription(user, body) };
  }

  @RequirePermissions("billing:read")
  @Get("invoices")
  listInvoices(@CurrentUser() user: AuthUser, @Query() query: SubscriptionInvoiceListQueryDto) {
    return this.subscriptions.listInvoices(user, query);
  }

  @RequirePermissions("billing:manage")
  @Post("invoices")
  async generateInvoice(@CurrentUser() user: AuthUser, @Body() body: CreateSubscriptionInvoiceDto) {
    return { data: await this.subscriptions.generateInvoice(user, body) };
  }

  @RequirePermissions("billing:read")
  @Get("invoices/:id")
  async getInvoice(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.subscriptions.getInvoice(user, id) };
  }

  @RequirePermissions("billing:manage")
  @Post("invoices/:id/pay")
  @HttpCode(HttpStatus.OK)
  async payInvoice(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.subscriptions.payInvoice(user, id) };
  }

  @RequirePermissions("billing:manage")
  @Post("invoices/:id/void")
  @HttpCode(HttpStatus.OK)
  async voidInvoice(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.subscriptions.voidInvoice(user, id) };
  }
}
