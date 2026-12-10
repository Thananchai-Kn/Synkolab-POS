export interface TenantContext {
  organizationId: string;
  organizationName: string;
  branchId: string;
  branchName: string;
  terminalId: string;
  terminalName: string;
  customerTerminalId: string;
  role: string;
  locale: 'th' | 'en';
}
