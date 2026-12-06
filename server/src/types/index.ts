import { Request } from 'express';
import { Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

// Route params are always plain strings in this app; the narrower generic
// avoids Express 5's `string | string[]` spreading into every Prisma call.
export interface AuthenticatedRequest extends Request<Record<string, string>> {
  user?: AuthUser;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
  details?: any;
}
