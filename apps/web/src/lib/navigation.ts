import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Target,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permissions?: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navigation: NavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "People",
    items: [
      {
        label: "Employees",
        href: "/employees",
        icon: Users,
        permissions: ["employee:read", "employee:create", "employee:update"],
      },
      {
        label: "Organization",
        href: "/organization",
        icon: Building2,
        permissions: ["organization:read", "organization:manage", "schedule:read", "schedule:manage"],
      },
    ],
  },
  {
    label: "Time",
    items: [
      {
        label: "Attendance",
        href: "/attendance",
        icon: Clock,
        permissions: ["attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage", "attendance:approve"],
      },
      {
        label: "Leave",
        href: "/leave",
        icon: CalendarDays,
        permissions: ["leave:read_self", "leave:read_team", "leave:read_all", "leave:request", "leave:manage", "leave:approve"],
      },
    ],
  },
  {
    label: "Talent",
    items: [
      {
        label: "Recruitment",
        href: "/recruitment",
        icon: Briefcase,
        permissions: ["recruitment:read", "recruitment:manage", "recruitment:hire"],
      },
      {
        label: "Onboarding",
        href: "/onboarding",
        icon: UserPlus,
        permissions: ["onboarding:read", "onboarding:manage"],
      },
      {
        label: "Offboarding",
        href: "/offboarding",
        icon: UserRound,
        permissions: ["onboarding:read", "onboarding:manage"],
      },
      {
        label: "Performance",
        href: "/performance",
        icon: Target,
        permissions: ["performance:read_self", "performance:read_all", "performance:manage"],
      },
      {
        label: "Training",
        href: "/training",
        icon: GraduationCap,
        permissions: ["training:read", "training:manage"],
      },
    ],
  },
  {
    label: "Finance",
    items: [
      {
        label: "Payroll",
        href: "/payroll",
        icon: Wallet,
        permissions: ["payroll:read_self", "payroll:read_all", "payroll:manage", "payroll:approve", "payroll:finalize"],
      },
    ],
  },
  {
    label: "Workspace",
    items: [
      {
        label: "Documents",
        href: "/documents",
        icon: FileText,
        permissions: ["document:read", "document:manage"],
      },
      {
        label: "Reports",
        href: "/reports",
        icon: BarChart3,
        permissions: ["report:read", "report:export"],
      },
      {
        label: "Notifications",
        href: "/notifications",
        icon: Bell,
        permissions: ["notification:read"],
      },
      {
        label: "Settings",
        href: "/settings",
        icon: Settings,
        permissions: ["settings:read", "settings:manage", "user:manage", "role:manage", "billing:read", "billing:manage", "audit:read"],
      },
    ],
  },
];

export const allNavItems: NavItem[] = navigation.flatMap((group) => group.items);

export function findNavItem(pathname: string): NavItem | undefined {
  return allNavItems
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
