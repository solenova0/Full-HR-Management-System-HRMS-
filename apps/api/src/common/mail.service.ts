import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer, { type Transporter } from "nodemailer";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly sent: (EmailMessage & { sentAt: Date })[] = [];
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {
    if (this.config.get<string>("MAIL_TRANSPORT") === "smtp" && this.config.get<string>("SMTP_HOST")) {
      this.transporter = nodemailer.createTransport({
        host: this.config.get<string>("SMTP_HOST"),
        port: Number(this.config.get<string>("SMTP_PORT") ?? 1025),
        secure: false,
        auth: this.config.get<string>("SMTP_USER")
          ? {
              user: this.config.get<string>("SMTP_USER"),
              pass: this.config.get<string>("SMTP_PASS"),
            }
          : undefined,
      });
    }
  }

  async send(message: EmailMessage): Promise<void> {
    this.sent.push({ ...message, sentAt: new Date() });
    if (!this.transporter) {
      this.logger.log(`Email (log transport) to=${message.to} subject="${message.subject}"`);
      return;
    }
    await this.transporter.sendMail({
      from: this.config.get<string>("MAIL_FROM") ?? "HRMS <noreply@hrms.local>",
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }

  getSent(): readonly (EmailMessage & { sentAt: Date })[] {
    return this.sent;
  }
}
